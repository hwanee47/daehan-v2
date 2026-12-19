import test from 'node:test';
import assert from 'node:assert/strict';
import { createImportSql } from '../scripts/inventory/import-sql.mjs';

test('원본을 안전하게 인코딩하고 트랜잭션 및 중복 방지 절차를 포함한다', () => {
  const data = {parts:[{id:'p1',model:"a'b"}],partners:[],txns:[{id:'t1',partId:'p1',type:'in',qty:3,date:'2026-01-01'}]};
  const sql = createImportSql(data);
  assert.match(sql, /begin;/i);
  assert.match(sql, /commit;/i);
  assert.match(sql, /legacy_id/i);
  assert.doesNotMatch(sql, /a'b/);
});

test('끊어진 참조가 있는 원본은 가져오지 않는다', () => {
  assert.throws(() => createImportSql({parts:[],partners:[],txns:[{id:'t',partId:'x',type:'in',qty:1}]}), /검증/);
});
