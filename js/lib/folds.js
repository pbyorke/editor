// Which headings are closed, remembered in this browser under one key.
export function foldMemory(storage, key) {
  function load() {
    try {
      const ids = JSON.parse(storage.get(key));
      return new Set(Array.isArray(ids) ? ids : []);
    } catch {
      return new Set();
    }
  }
  function set(id, closed) {
    const ids = load();
    if (closed) ids.add(id);
    else ids.delete(id);
    storage.set(key, JSON.stringify([...ids]));
  }
  return { load, set };
}
