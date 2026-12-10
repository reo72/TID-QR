import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, collect, complete, restore, flowers, findByCode, findByQrText } from './public/game.js';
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
test('QRのコードは推測しにくく重複しない', () => {
  const codes = flowers.map((f) => f.code);
  assert.equal(new Set(codes).size, flowers.length);
  for (const f of flowers) {
    assert.ok(f.code.length >= 8 && f.code !== f.id);
    assert.equal(findByCode(f.code), f);
  }
  assert.equal(findByCode('fire'), undefined);
  assert.equal(findByCode(null), undefined);
});
test('カメラで読んだQRの中身から花を探す', () => {
  const f = flowers[1];
  assert.equal(findByQrText(`https://tid-qr.example.dev/?treasure=${f.code}`), f);
  assert.equal(findByQrText(`  http://192.168.0.2:5173/?treasure=${f.code}\n`), f);
  assert.equal(findByQrText('https://tid-qr.example.dev/?treasure=water'), undefined);
  assert.equal(findByQrText(f.code), undefined);
  assert.equal(findByQrText(`javascript:alert(1)//?treasure=${f.code}`), undefined);
  assert.equal(findByQrText(''), undefined);
});
