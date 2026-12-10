import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, collect, complete, restore, flowers } from './game.js';
test('通常6種でクリアし幻の花は必須でない', () => {
  let s = fresh();
  for (const f of flowers.slice(0, 5)) s = collect(s, f.id);
  assert.equal(complete(s), false);
  s = collect(s, 'legend');
  assert.equal(complete(s), false);
  s = collect(s, 'rainbow');
  assert.equal(complete(s), true);
});
test('二重取得と未知のIDを除外する', () => {
  let s = collect(fresh(), 'fire');
  s = collect(s, 'fire');
  s = collect(s, 'unknown');
  assert.deepEqual(s.collected, ['fire']);
});
test('破損した保存から復旧し保存済みIDを検証する', () => {
  assert.deepEqual(restore('bad'), fresh());
  assert.deepEqual(restore(null), fresh());
  assert.deepEqual(restore('{"collected":["fire","fire","bogus"],"started":true}'), {
    started: true,
    collected: ['fire'],
    exchanged: false,
  });
});
