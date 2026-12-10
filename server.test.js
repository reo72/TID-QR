import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, isTreasureUrl } from './server.mjs';
import { flowers } from './game.js';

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

test('許可したファイルだけ配信する', async () => {
  const s = await start({ staffPin: '1234' });
  try {
    const page = await fetch(`${s.base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal((await fetch(`${s.base}/sw.js`)).status, 200);
    for (const p of ['/server.mjs', '/package.json', '/..%2Fserver.mjs', '/.env']) {
      assert.equal((await fetch(s.base + p)).status, 404, p);
    }
  } finally {
    await s.close();
  }
});

test('QRは祭のコード付きURLだけ作る', async () => {
  const code = flowers[0].code;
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
    assert.equal(ok.headers.get('content-type'), 'image/png');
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
    assert.equal((await post(s.base, '0000')).status, 403);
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
