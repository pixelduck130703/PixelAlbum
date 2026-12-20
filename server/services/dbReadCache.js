'use strict';

// Cache only successful, authoritative database reads. A separate short error
// cooldown prevents repeated failed connection attempts; errors are never OK data.
function createDbReadCache({
  ttlMs = 12 * 60 * 60 * 1000,
  errorTtlMs = 60 * 1000,
  maxEntries = 128,
  now = Date.now,
} = {}) {
  const entries = new Map();

  function trim() {
    if (entries.size <= maxEntries) return;
    for (const [key, entry] of entries) {
      // Keep in-flight reads deduplicated, even during a burst of different keys.
      if (entry.status !== 'pending') entries.delete(key);
      if (entries.size <= maxEntries) break;
    }
  }

  function read(key, load) {
    const previous = entries.get(key);
    if (previous?.status === 'pending') return previous.promise;
    if (previous && previous.expiresAt > now()) {
      // LRU order does not extend TTL.
      entries.delete(key);
      entries.set(key, previous);
      return previous.status === 'fulfilled'
        ? Promise.resolve(previous.value)
        : Promise.reject(previous.error);
    }
    const entry = { status: 'pending' };
    entries.delete(key);
    entries.set(key, entry);
    entry.promise = Promise.resolve().then(load).then(
      (value) => {
        // An overlapping committed save may already have invalidated this read.
        // Never repopulate an invalidated key with its old result.
        if (entries.get(key) === entry) {
          entry.status = 'fulfilled';
          entry.value = value;
          entry.expiresAt = now() + ttlMs;
          delete entry.promise;
          trim();
        }
        return value;
      },
      (error) => {
        if (entries.get(key) === entry) {
          entry.status = 'rejected';
          entry.error = error;
          entry.expiresAt = now() + errorTtlMs;
          delete entry.promise;
          trim();
        }
        throw error;
      },
    );
    trim();
    return entry.promise;
  }

  return {
    read,
    // Only invalidate after a confirmed write; a failing write stays a failure.
    invalidate: (key) => entries.delete(key),
  };
}

module.exports = { createDbReadCache };
