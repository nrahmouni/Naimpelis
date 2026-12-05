export class LruTtlCache<K = string, V = any> {

  cache = /* @__PURE__ */ new Map();
  maxSize;
  defaultTtlMs;
  hits = 0;
  misses = 0;
  constructor(maxSize = 250, defaultTtlMs = 5 * 60 * 1e3) {
    this.maxSize = Math.max(1, maxSize);
    this.defaultTtlMs = Math.max(1e3, defaultTtlMs);
  }
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) {
      this.misses += 1;
      return void 0;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.misses += 1;
      return void 0;
    }
    this.hits += 1;
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }
  set(key, value, ttlMs) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      const pruned = this.pruneExpired();
      if (pruned === 0) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey !== void 0) {
          this.cache.delete(oldestKey);
        }
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs)
    });
  }
  pruneExpired(now = Date.now()) {
    let removed = 0;
    for (const [k, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(k);
        removed += 1;
      }
    }
    return removed;
  }
  has(key) {
    return this.get(key) !== void 0;
  }
  delete(key) {
    return this.cache.delete(key);
  }
  clear() {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
  }
  *entries() {
    const now = Date.now();
    for (const [k, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(k);
        continue;
      }
      yield [k, entry.value];
    }
  }
  getStats() {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? Number((this.hits / total).toFixed(3)) : 0
    };
  }
  get size() {
    return this.cache.size;
  }
}
