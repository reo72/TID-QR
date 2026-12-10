import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from './server.mjs';
import { isTreasureUrl, securityHeaders } from './api.mjs';
import { DatabaseSync } from 'node:sqlite';
import worker, { Store } from './worker.js';
import { flowers } from './public/game.js';

const code = flowers[0].code;

async function start(options) {
  const server = createServer({ dbPath: ':memory:', ...options });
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
  // Durable Object の代わりに、node:sqlite を使った Store をそのまま呼ぶ
  const db = new DatabaseSync(':memory:');
  const sql = { exec: (q, ...p) => ({ toArray: () => db.prepare(q).all(...p) }) };
  const env = { STAFF_PIN: '1234', ASSETS: { fetch: () => new Response('asset') } };
  const durable = new Store({ storage: { sql } }, env);
  env.STORE = { idFromName: (n) => n, get: () => ({ fetch: (req) => durable.fetch(req) }) };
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
  const reg = await worker.fetch(
    new Request('https://tid.example/api/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'ほし', birthday: '2015-04-01' }),
    }),
    env,
  );
  assert.equal(reg.status, 200);
  const ranking = await (await worker.fetch(new Request('https://tid.example/api/ranking'), env)).json();
  assert.equal(ranking.rows[0].name, 'ほし');
});

test('アカウントを作り、花を集め、ランキングに載る', async () => {
  const s = await start({ staffPin: '1234' });
  const call = (path, body, token) =>
    fetch(s.base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  try {
    assert.equal((await call('/api/register', { name: '', birthday: '2015-04-01' })).status, 400);
    assert.equal((await call('/api/register', { name: 'ほし', birthday: '2015-02-30' })).status, 400);
    const a = await (await call('/api/register', { name: 'ほし', birthday: '2015-04-01' })).json();
    assert.ok(a.token);
    assert.equal(a.player.name, 'ほし');
    assert.equal(JSON.stringify(a).includes('2015'), false, '誕生日は返さない');
    // 同じ名前でも誕生日が違えば使えない。同じ誕生日なら続きから
    assert.equal((await call('/api/register', { name: 'ほし', birthday: '2016-04-01' })).status, 409);
    const again = await (await call('/api/register', { name: 'ＨＯＳＨＩ', birthday: '2015-04-01' })).json();
    assert.equal(again.error, undefined);
    assert.equal((await call('/api/register', { name: 'hoshi', birthday: '2015-04-01' })).status, 200);
    // 不正解は記録されない。正解は記録される。ログインなしは401
    const f = flowers[0];
    assert.equal((await call('/api/collect', { code: f.code, answer: f.correct })).status, 401);
    const wrong = await (await call('/api/collect', { code: f.code, answer: f.correct + 1 }, a.token)).json();
    assert.equal(wrong.correct, false);
    const right = await (await call('/api/collect', { code: f.code, answer: f.correct }, a.token)).json();
    assert.equal(right.correct, true);
    assert.deepEqual(right.player.collected, [f.id]);
    assert.equal((await call('/api/collect', { code: 'fire', answer: 0 }, a.token)).status, 404);
    const me = await (await call('/api/me', null, a.token)).json();
    assert.equal(me.player.count, 1);
    assert.equal((await call('/api/me', null, 'bad-token')).status, 401);
    // 6つそろう前は景品交換できない。PINが違えば403
    assert.equal((await call('/api/exchange', { pin: '1234' }, a.token)).status, 409);
    for (const g of flowers.slice(1, 6))
      await call('/api/collect', { code: g.code, answer: g.correct }, a.token);
    assert.equal((await call('/api/exchange', { pin: '0000' }, a.token)).status, 403);
    const ex = await (await call('/api/exchange', { pin: '1234' }, a.token)).json();
    assert.equal(ex.player.exchanged, true);
    // ランキング: 6個の人が1位。消すとランキングから消える
    const ranking = await (await call('/api/ranking')).json();
    assert.equal(ranking.total, 2);
    assert.equal(ranking.rows[0].name, 'ほし');
    assert.equal(ranking.rows[0].count, 6);
    assert.equal(typeof ranking.rows[0].timeMs, 'number');
    assert.equal(ranking.rows[1].timeMs, null);
    assert.equal((await call('/api/ranking/hide', { pin: '0000', id: ranking.rows[0].id })).status, 403);
    assert.equal((await call('/api/ranking/hide', { pin: '1234', id: ranking.rows[0].id })).status, 200);
    const after = await (await call('/api/ranking')).json();
    assert.equal(after.rows.length, 1);
    assert.equal(after.rows[0].name, 'HOSHI'); // 先に登録した表記が使われる
  } finally {
    await s.close();
  }
});

test('誕生日の総当たりは一時的に止める', async () => {
  const s = await start({ staffPin: '1234' });
  const reg = (birthday) =>
    fetch(`${s.base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ねらわれる', birthday }),
    });
  try {
    assert.equal((await reg('2014-01-01')).status, 200);
    for (let i = 1; i <= 10; i++)
      assert.equal((await reg(`2013-01-${String(i).padStart(2, '0')}`)).status, 409);
    assert.equal((await reg('2014-01-01')).status, 429);
  } finally {
    await s.close();
  }
});

test('Cloudflare 用の _headers と Node のヘッダーが同じ', async () => {
  // Windows で改行が CRLF になっていても比べられるようにする。
  const text = (await readFile(new URL('./public/_headers', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  for (const [k, v] of Object.entries(securityHeaders)) assert.ok(text.includes(`  ${k}: ${v}\n`), k);
});
