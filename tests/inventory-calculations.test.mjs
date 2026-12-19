import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryDelta, inventoryTimeline, inventoryUsage } from '../src/app/(app)/inventory/calculations.mjs';

test('입고와 출고에 불량, 부족, 과다 수량을 반영한다', () => {
  assert.equal(inventoryDelta({type:'in',qty:100,defect:2,shortage:3,surplus:1}), 96);
  assert.equal(inventoryDelta({type:'out',qty:20,defect:2,shortage:1,surplus:3}), -20);
});

test('날짜순으로 잔여 재고를 계산하고 입력 배열은 바꾸지 않는다', () => {
  const source=[{id:'2',type:'out',qty:3,transaction_date:'2025-01-02',created_at:'2025-01-02T00:00:00Z'}, {id:'1',type:'in',qty:10,transaction_date:'2025-01-01',created_at:'2025-01-01T00:00:00Z'}];
  const result=inventoryTimeline(source);
  assert.deepEqual(result.map((x)=>x.balance),[10,7]);
  assert.equal(source[0].id,'2');
});

test('출고 사용량과 관측 기간을 계산한다', () => {
  const result=inventoryUsage([{type:'out',qty:30,defect:2,shortage:1,surplus:3,transaction_date:'2025-01-01'},{type:'out',qty:30,transaction_date:'2025-01-11'}]);
  assert.equal(result.total,60);
  assert.equal(result.days,10);
  assert.equal(result.daily,6);
  assert.equal(result.monthly,180);
  assert.equal(inventoryUsage([]),null);
  assert.equal(inventoryUsage([{type:'out',qty:1,transaction_date:'2021-04-31'}]),null);
});
