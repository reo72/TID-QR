import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { GameStore, normalizeName, normalizeBirthday } from './store.mjs';
import { flowers } from './public/game.js';

function makeStore() {
  let now = Date.UTC(2026, 11, 10, 9, 0);
  const db = new DatabaseSync(':memory:');
  const store = new GameStore((q, ...p) => db.prepare(q).all(...p), { now: () => now });
  return { store, tick: (ms) => (now += ms) };
}
const answer = (store, token, f) => store.collect(token, f.code, f.correct);

test('名前と誕生日の入力チェック', () => {
  assert.deepEqual(normalizeName('  ＡＢＣ  '), { display: 'ABC', key: 'abc' });
  assert.equal(normalizeName(''), null);
  assert.equal(normalizeName('1234567890123'), null);
  assert.equal(normalizeName('<b>'), null);
  assert.equal(normalizeName('�e�'), null); // 文字化けした名前
  assert.equal(normalizeBirthday('2015-04-01', Date.UTC(2026, 0, 1)), '2015-04-01');
  assert.equal(normalizeBirthday('2015-02-29', Date.UTC(2026, 0, 1)), null);
  assert.equal(normalizeBirthday('2030-01-01', Date.UTC(2026, 0, 1)), null);
  assert.equal(normalizeBirthday('1899-12-31', Date.UTC(2026, 0, 1)), null);
});

test('ランキングは数が多い順、同じ数なら最後の花までの時間が短い順', async () => {
  const { store, tick } = makeStore();
  const a = await store.register('あ', '2015-01-01');
  const b = await store.register('い', '2015-01-01');
  const c = await store.register('う', '2015-01-01');
  const [f1, f2, f3] = flowers;
  tick(60_000);
  await answer(store, a.token, f1);
  await answer(store, b.token, f1);
  tick(60_000);
  await answer(store, b.token, f2); // い: 2個, 2分
  tick(60_000);
  await answer(store, a.token, f2); // あ: 2個, 3分
  await answer(store, c.token, flowers[6]); // う: 幻の星花だけ → 0個
  const { rows, total } = store.ranking();
  assert.equal(total, 3);
  assert.deepEqual(
    rows.map((r) => [r.name, r.count, r.timeMs, r.legend]),
    [
      ['い', 2, 120_000, false],
      ['あ', 2, 180_000, false],
      ['う', 0, null, true],
    ],
  );
  // 幻の星花をあとから見つけても時間は延びない
  tick(60_000);
  await answer(store, b.token, flowers[6]);
  assert.equal(store.ranking().rows[0].timeMs, 120_000);
  // 同じ花をもう一度集めても時刻は変わらない
  tick(60_000);
  await answer(store, b.token, f2);
  assert.equal(store.ranking().rows[0].timeMs, 120_000);
  assert.equal(f3.id, 'forest');
});

test('続きから遊ぶと時間はリセットされず、別の端末でも同じ記録', async () => {
  const { store, tick } = makeStore();
  const a = await store.register('はな', '2014-05-05');
  tick(30_000);
  await answer(store, a.token, flowers[0]);
  const b = await store.register('はな', '2014-05-05');
  assert.equal(b.resumed, true);
  assert.notEqual(b.token, a.token);
  assert.deepEqual((await store.me(b.token)).player.collected, ['fire']);
  assert.equal((await store.me(a.token)).player.timeMs, 30_000);
});
