/** @template {{id: string}} T @param {(from: number, to: number) => Promise<T[]>} fetchPage @param {number} [pageSize] @param {number} [concurrency] */
export async function readInventoryPages(fetchPage, pageSize = 1000, concurrency = 4) {
  /** @type {T[]} */ const rows = [];
  const seen = new Set();
  for (let start = 0; ; start += pageSize * concurrency) {
    const pages = await Promise.all(Array.from({ length: concurrency }, (_, index) => {
      const from = start + index * pageSize;
      return fetchPage(from, from + pageSize - 1);
    }));
    let ended = false;
    for (const page of pages) {
      if (ended && page.length) throw new Error('재고 데이터 조회 중 내역이 변경됐어요. 다시 조회해 주세요.');
      for (const row of page) {
        if (seen.has(row.id)) throw new Error('재고 데이터 조회 중 내역이 변경됐어요. 다시 조회해 주세요.');
        seen.add(row.id); rows.push(row);
      }
      if (page.length < pageSize) ended = true;
    }
    if (ended) return rows;
  }
}
