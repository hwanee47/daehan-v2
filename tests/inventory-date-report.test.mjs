import test from 'node:test';
import assert from 'node:assert/strict';
import { dateReport } from '../src/app/(app)/inventory/date-report.mjs';

test('날짜별 내역은 모든 부품에서 기간에 맞는 내역만 모아 정렬하고 합계를 계산한다', () => {
  const parts = [{ id: 'a', model: 'B', code: '2' }, { id: 'b', model: 'A', code: '1' }];
  const txns = [{ id: '1', part_id: 'a', transaction_date: '2026-01-02', type: 'in', qty: 5 }, { id: '2', part_id: 'b', transaction_date: '2026-01-02', type: 'out', qty: 3 }, { id: '3', part_id: 'a', transaction_date: '2026-01-03', type: 'out', qty: 9 }, { id: '4', part_id: 'missing', transaction_date: '2026-01-02', type: 'in', qty: 1 }];
  const result = dateReport(parts, txns, '2026-01-02', '2026-01-02');
  assert.deepEqual(result.rows.map((row) => row.transaction.id), ['2', '1']);
  assert.deepEqual(result.summary, { inCount: 1, inQty: 5, outCount: 1, outQty: 3 });
});
