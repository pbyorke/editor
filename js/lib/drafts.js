// An unsaved comment survives a reload on the same device.
export const draftKey = (bookId, chId) => `editor.draft.${bookId}.${chId}`;

export const saveDraft = (storage, key, draft) => storage.set(key, JSON.stringify(draft));

export const clearDraft = (storage, key) => storage.remove(key);

export function loadDraft(storage, key) {
  try {
    const draft = JSON.parse(storage.get(key));
    return typeof draft?.body === 'string' && draft.body && typeof draft.id === 'string' ? draft : null;
  } catch {
    return null;
  }
}
