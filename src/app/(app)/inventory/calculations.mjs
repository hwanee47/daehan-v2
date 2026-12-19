/** @typedef {{id?: string, type: string, qty: number, defect?: number, shortage?: number, surplus?: number, transaction_date: string, created_at?: string, legacy_created_at?: number | null}} Transaction */

/** @param {Pick<Transaction, 'type'|'qty'|'defect'|'shortage'|'surplus'>} t */
export function inventoryDelta(t) {
  return (t.type === 'in' ? t.qty : -t.qty) - (t.defect ?? 0) - (t.shortage ?? 0) + (t.surplus ?? 0);
}

/** @template {Transaction & {part_id: string, partner: string, adjustment?: string | null}} T @param {T[]} txns */
export function inventoryIndex(txns) {
  /** @type {Map<string, number>} */ const stock = new Map();
  /** @type {Map<string, number>} */ const adjustments = new Map();
  /** @type {Map<string, Set<string>>} */ const byPartner = new Map();
  /** @type {Map<string, T[]>} */ const byPart = new Map();
  for (const t of txns) {
    stock.set(t.part_id, (stock.get(t.part_id) ?? 0) + inventoryDelta(t));
    if (t.adjustment) adjustments.set(t.part_id, (adjustments.get(t.part_id) ?? 0) + 1);
    if (!byPartner.has(t.partner)) byPartner.set(t.partner, new Set());
    byPartner.get(t.partner).add(t.part_id);
    if (!byPart.has(t.part_id)) byPart.set(t.part_id, []);
    byPart.get(t.part_id).push(t);
  }
  return { stock, adjustments, byPartner, byPart };
}

/** @template {Transaction} T @param {T[]} txns @returns {(T & {balance: number})[]} */
export function inventoryTimeline(txns) {
  let balance = 0;
  return [...txns].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date) || (a.legacy_created_at ?? (Date.parse(a.created_at ?? '') || 0)) - (b.legacy_created_at ?? (Date.parse(b.created_at ?? '') || 0)) || (a.id ?? '').localeCompare(b.id ?? '')).map((t) => ({...t, balance: balance += inventoryDelta(t)}));
}

/** @param {Transaction[]} txns */
export function inventoryUsage(txns) {
  const outs = txns.filter((t) => {
    const date = new Date(`${t.transaction_date}T00:00:00.000Z`);
    return t.type === 'out' && /^\d{4}-\d{2}-\d{2}$/.test(t.transaction_date) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === t.transaction_date;
  }).sort((a,b)=>a.transaction_date.localeCompare(b.transaction_date));
  if (!outs.length) return null;
  const first=outs[0].transaction_date, last=outs[outs.length-1].transaction_date;
  const days=Math.max(1, Math.round((Date.parse(last)-Date.parse(first))/86400000));
  const total=outs.reduce((sum,t)=>sum-inventoryDelta(t),0);
  return {first,last,days,total,daily:total/days,monthly:total/days*30};
}
