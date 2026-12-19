import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectInventory } from '../scripts/inventory/inspect.mjs';

test('입출고와 불량, 부족, 과다를 합산하고 원본 건수를 보존한다', () => {
  const result = inspectInventory({parts:[{id:'p1'}],partners:[{id:'v1',name:'거래처'}],txns:[
    {id:'t1',partId:'p1',type:'in',qty:100,defect:3,shortage:2,surplus:1},
    {id:'t2',partId:'p1',type:'out',qty:20,defect:1},
  ]});
  assert.equal(result.stocks.p1, 75);
  assert.deepEqual(result.counts, {parts:1, partners:1, txns:2});
  assert.deepEqual(result.errors, []);
});

test('중복 ID, 끊어진 부품 참조, 잘못된 수량을 알린다', () => {
  const result = inspectInventory({parts:[{id:'p'},{id:'p'}], partners:[], txns:[{id:'t',partId:'missing',type:'in',qty:-1}]});
  assert.ok(result.errors.some((e) => e.includes('중복')));
  assert.ok(result.errors.some((e) => e.includes('부품')));
  assert.ok(result.errors.some((e) => e.includes('수량')));
});

test('누락된 배열은 빈 배열로 취급하지 않는다', () => {
  assert.throws(() => inspectInventory({parts:[],txns:[]}), /partners/);
});
