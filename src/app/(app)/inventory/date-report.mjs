/** @typedef {import('./types').InventoryPart} Part */
/** @typedef {import('./types').InventoryTransaction} Transaction */

/** @param {Part[]} parts @param {Transaction[]} transactions @param {string} from @param {string} to */
export function dateReport(parts, transactions, from, to) {
  const byId = new Map(parts.map((part) => [part.id, part]));
  /** @type {{part: Part, transaction: Transaction}[]} */
  const rows = [];
  if (from && to) for (const transaction of transactions) {
    const part = byId.get(transaction.part_id);
    if (part && transaction.transaction_date >= from && transaction.transaction_date <= to) rows.push({ part, transaction });
  }
  rows.sort((a, b) => a.transaction.transaction_date.localeCompare(b.transaction.transaction_date) || a.part.model.localeCompare(b.part.model) || a.part.code.localeCompare(b.part.code) || (a.transaction.type === b.transaction.type ? 0 : a.transaction.type === 'in' ? -1 : 1));
  const summary = { inCount: 0, inQty: 0, outCount: 0, outQty: 0 };
  for (const { transaction } of rows) {
    if (transaction.type === 'in') { summary.inCount++; summary.inQty += transaction.qty; }
    else { summary.outCount++; summary.outQty += transaction.qty; }
  }
  return { rows, summary };
}
