import test from 'node:test';
import assert from 'node:assert/strict';
import { readInventoryPages } from '../src/app/(app)/inventory/pagination.mjs';

test('페이지를 제한된 동시성으로 조회하고 순서대로 합친다', async () => {
  const values = Array.from({ length: 23 }, (_, id) => ({ id: String(id).padStart(2, '0') }));
  let active = 0, max = 0;
  const result = await readInventoryPages(async (from, to) => { active++; max = Math.max(max, active); await new Promise((resolve) => setTimeout(resolve, 2)); active--; return values.slice(from, to + 1); }, 5, 3);
  assert.deepEqual(result, values);
  assert.equal(max, 3);
});

test('조회 중 페이지에 중복이 있으면 불완전한 결과를 반환하지 않는다', async () => {
  await assert.rejects(() => readInventoryPages(async (from) => from === 0 ? [{ id: 'a' }, { id: 'b' }] : from === 2 ? [{ id: 'b' }] : [], 2, 2), /재고 데이터/);
});
