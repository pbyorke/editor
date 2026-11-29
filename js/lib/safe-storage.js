// Browser storage that never throws. Private windows and some mail apps block it,
// so everything is also kept in memory for the current visit.
export function safeStorage(storage = defaultStorage()) {
  const memory = new Map();
  return {
    get(key) {
      if (memory.has(key)) return memory.get(key);
      try { return storage?.getItem(key) ?? null; } catch { return null; }
    },
    set(key, value) {
      memory.set(key, String(value));
      try { storage?.setItem(key, String(value)); } catch { /* memory only */ }
    },
    remove(key) {
      memory.set(key, null);
      try { storage?.removeItem(key); } catch { /* memory only */ }
    },
  };
}

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
