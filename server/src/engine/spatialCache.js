const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isTransientError = (err) => {
  const status = err?.response?.status;
  if (status === 429 || (status >= 500 && status < 600)) return true;
  const code = err?.code;
  return code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ECONNABORTED';
};

const getRetryDelayMs = (err, attempt, baseDelayMs) => {
  const retryAfter = Number(err?.response?.headers?.['retry-after']);
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(3500, retryAfter * 1000);
  }
  const base = err?.response?.status === 429 ? Math.max(baseDelayMs, 600) : baseDelayMs;
  const jitter = Math.floor(Math.random() * 120);
  return base * 2 ** attempt + jitter;
};

/**
 * Retry transient network / 429 / 5xx errors with exponential backoff + jitter.
 */
const withRetry = async (fn, { retries = 2, baseDelayMs = 250, onRetry } = {}) => {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === retries || !isTransientError(err)) throw err;
      if (onRetry) onRetry();
      await sleep(getRetryDelayMs(err, attempt, baseDelayMs));
    }
  }
  throw lastErr;
};

/**
 * Snap coordinates to a spatial grid cell (default 0.01 deg ~ 1.1 km).
 */
const toGridKey = (prefix, lat, lng, precision = 2) => {
  const factor = 10 ** precision;
  const gLat = (Math.round(lat * factor) / factor).toFixed(precision);
  const gLng = (Math.round(lng * factor) / factor).toFixed(precision);
  return `${prefix}:${gLat}:${gLng}`;
};

/**
 * Bounded LRU + TTL spatial cache with singleflight in-flight coalescing
 * and stale-if-error resilience.
 */
class SpatialGridCache {
  constructor({
    name = 'cache',
    ttlMs = 15 * 60 * 1000,
    staleIfErrorMs = 60 * 60 * 1000,
    maxEntries = 2000,
    precision = 2,
  } = {}) {
    this.name = name;
    this.ttlMs = ttlMs;
    this.staleIfErrorMs = staleIfErrorMs;
    this.maxEntries = maxEntries;
    this.precision = precision;
    this.store = new Map();
    this.inFlight = new Map();
    this.stats = {
      hits: 0,
      misses: 0,
      coalesced: 0,
      staleFallbacks: 0,
      retries: 0,
      upstreamCalls: 0,
    };
  }

  keyFor(lat, lng) {
    return toGridKey(this.name, lat, lng, this.precision);
  }

  _touch(key, entry) {
    this.store.delete(key);
    this.store.set(key, entry);
  }

  _evictIfNeeded() {
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
  }

  async getOrFetchByKey(key, fetcher) {
    const now = Date.now();
    const existing = this.store.get(key);

    if (existing && now - existing.ts < this.ttlMs) {
      this.stats.hits += 1;
      this._touch(key, existing);
      return existing.value;
    }

    // Singleflight: coalesce concurrent requests for the same grid cell
    if (this.inFlight.has(key)) {
      this.stats.coalesced += 1;
      return this.inFlight.get(key);
    }

    this.stats.misses += 1;
    const promise = (async () => {
      try {
        this.stats.upstreamCalls += 1;
        const value = await withRetry(fetcher, {
          retries: 2,
          onRetry: () => {
            this.stats.retries += 1;
          },
        });
        this._evictIfNeeded();
        this.store.set(key, { value, ts: Date.now() });
        return value;
      } catch (err) {
        if (existing && Date.now() - existing.ts < this.staleIfErrorMs) {
          this.stats.staleFallbacks += 1;
          return existing.value;
        }
        throw err;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  getOrFetch(lat, lng, fetcher) {
    return this.getOrFetchByKey(this.keyFor(lat, lng), fetcher);
  }

  getIfFresh(key) {
    const existing = this.store.get(key);
    if (existing && Date.now() - existing.ts < this.ttlMs) {
      this.stats.hits += 1;
      this._touch(key, existing);
      return existing.value;
    }
    return undefined;
  }

  setByKey(key, value) {
    this._evictIfNeeded();
    this.store.set(key, { value, ts: Date.now() });
  }

  clear() {
    this.store.clear();
    this.inFlight.clear();
  }

  getStats() {
    const totalRequests = this.stats.hits + this.stats.misses + this.stats.coalesced;
    const savedCalls = this.stats.hits + this.stats.coalesced;
    return {
      name: this.name,
      gridPrecisionDeg: Number((10 ** -this.precision).toFixed(this.precision)),
      ttlMinutes: Math.round(this.ttlMs / 60000),
      entries: this.store.size,
      maxEntries: this.maxEntries,
      inFlight: this.inFlight.size,
      ...this.stats,
      savedPct: totalRequests ? +((savedCalls / totalRequests) * 100).toFixed(1) : 0,
    };
  }
}

module.exports = {
  SpatialGridCache,
  toGridKey,
  withRetry,
};
