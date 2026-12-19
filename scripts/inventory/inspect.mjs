/** Read-only inspection of a legacy JSON backup. Never prints source records. */
export function inspectInventory(data) {
  for (const key of ['parts', 'partners', 'txns']) {
    if (!Array.isArray(data?.[key])) throw new Error(`${key} 배열이 필요합니다.`);
  }
  const errors = [];
  const ids = {};
  for (const key of ['parts', 'partners', 'txns']) {
    const set = new Set();
    data[key].forEach((row, index) => {
      if (!row || typeof row.id !== 'string' || !row.id) errors.push(`${key}[${index}] ID 누락`);
      else if (set.has(row.id)) errors.push(`${key}[${index}] ID 중복`);
      else set.add(row.id);
    });
    ids[key] = set;
  }
  const stocks = Object.create(null);
  for (const id of ids.parts) stocks[id] = 0;
  data.txns.forEach((txn, index) => {
    if (!txn) { errors.push(`txns[${index}] 내역 누락`); return; }
    const validPart = ids.parts.has(txn.partId);
    const validType = txn.type === 'in' || txn.type === 'out';
    if (!validPart) errors.push(`txns[${index}] 부품 참조 오류`);
    if (!validType) errors.push(`txns[${index}] 입출고 구분 오류`);
    const values = [txn.qty, txn.defect ?? 0, txn.shortage ?? 0, txn.surplus ?? 0];
    if (values.some((n) => !Number.isSafeInteger(n) || n < 0)) { errors.push(`txns[${index}] 수량 오류`); return; }
    if (!validPart || !validType) return;
    const [qty, defect, shortage, surplus] = values;
    stocks[txn.partId] += (txn.type === 'in' ? qty : -qty) - defect - shortage + surplus;
  });
  return { counts: {parts: data.parts.length, partners: data.partners.length, txns: data.txns.length}, stocks, errors };
}
