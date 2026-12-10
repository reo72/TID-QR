import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from './server.mjs';
import { isTreasureUrl, securityHeaders } from './api.mjs';
import worker from './worker.js';
import { flowers } from './public/game.js';

const code = flowers[0].code;

async function start(options) {
  const server = createServer(options);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}
const post = (base, pin) =>
  fetch(`${base}/api/staff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });

test('public/ の中だけ配信する', async () => {
  const s = await start({ staffPin: '1234' });
  try {
    const page = await fetch(`${s.base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
    for (const p of ['/sw.js', '/app.js', '/game.js', '/style.css', '/assets/aster.png']) {
      assert.equal((await fetch(s.base + p)).status, 200, p);
    }
    for (const p of [
      '/server.mjs',
      '/package.json',
      '/api.mjs',
      '/_headers',
      '/..%2Fserver.mjs',
      '/..%2F.env',
      '/%E0%A4%A',
    ]) {
      assert.equal((await fetch(s.base + p)).status, 404, p);
    }
  } finally {
    await s.close();
  }
});

test('QRは祭のコード付きURLだけ作る', async () => {
  assert.equal(isTreasureUrl(`https://example.com/?treasure=${code}`), true);
  assert.equal(isTreasureUrl('https://example.com/?treasure=fire'), false);
  assert.equal(isTreasureUrl(`https://example.com/other?treasure=${code}`), false);
  assert.equal(isTreasureUrl(`https://example.com/?treasure=${code}&x=1`), false);
  assert.equal(isTreasureUrl(`javascript:alert(1)//?treasure=${code}`), false);
  assert.equal(isTreasureUrl('https://evil.example/phish'), false);
  const s = await start({ staffPin: '1234' });
  try {
    const ok = await fetch(
      `${s.base}/api/qr?url=${encodeURIComponent(`http://192.168.0.2:5173/?treasure=${code}`)}`,
    );
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-type'), /^image\/svg\+xml/);
    assert.match(await ok.text(), /^<svg/);
    assert.equal((await fetch(`${s.base}/api/qr?url=https%3A%2F%2Fevil.example%2F`)).status, 400);
  } finally {
    await s.close();
  }
});

test('スタッフPINを確かめ、失敗が続くと一時的に止める', async () => {
  const s = await start({ staffPin: '1234', maxTries: 3 });
  try {
    assert.equal((await post(s.base, '1234')).status, 204);
    assert.equal((await post(s.base, '0000')).status, 403);
    assert.equal((await post(s.base, '12345')).status, 403);
    assert.equal((await post(s.base, '0000')).status, 403);
    assert.equal((await post(s.base, '1234')).status, 429);
    assert.equal((await fetch(`${s.base}/api/staff`)).status, 405);
  } finally {
    await s.close();
  }
});

test('PIN未設定ならスタッフ機能は使えない', async () => {
  const s = await start({ staffPin: '' });
  try {
    assert.equal((await post(s.base, '')).status, 503);
  } finally {
    await s.close();
  }
});

test('Cloudflare Worker は /api/* を処理し、それ以外は静的ファイルに渡す', async () => {
  const env = { STAFF_PIN: '1234', ASSETS: { fetch: () => new Response('asset') } };
  const staff = await worker.fetch(
    new Request('https://tid.example/api/staff', { method: 'POST', body: JSON.stringify({ pin: '1234' }) }),
    env,
  );
  assert.equal(staff.status, 204);
  const qr = await worker.fetch(
    new Request(
      `https://tid.example/api/qr?url=${encodeURIComponent(`https://tid.example/?treasure=${code}`)}`,
    ),
    env,
  );
  assert.equal(qr.status, 200);
  assert.equal((await worker.fetch(new Request('https://tid.example/api/nothing'), env)).status, 404);
  assert.equal(await (await worker.fetch(new Request('https://tid.example/app.js'), env)).text(), 'asset');
});

test('Cloudflare 用の _headers と Node のヘッダーが同じ', async () => {
  // Windows で改行が CRLF になっていても比べられるようにする。
  const text = (await readFile(new URL('./public/_headers', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  for (const [k, v] of Object.entries(securityHeaders)) assert.ok(text.includes(`  ${k}: ${v}\n`), k);
});
