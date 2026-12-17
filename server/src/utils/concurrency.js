/**
 * Execute an async mapper over `items` with a bounded worker pool of size `concurrency`.
 * Isolates per-item failures and returns settled-style results in input order:
 * [{ status: 'fulfilled', value } | { status: 'rejected', reason }]
 */
const mapWithConcurrency = async (items, concurrency, mapper) => {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];

  const limit = Math.max(1, Math.min(Number(concurrency) || 1, list.length));
  const results = new Array(list.length);
  let cursor = 0;

  const worker = async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= list.length) break;
      try {
        const value = await mapper(list[idx], idx);
        results[idx] = { status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
};

module.exports = { mapWithConcurrency };
