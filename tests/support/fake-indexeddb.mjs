// A minimal in-memory IndexedDB that covers what src/vault/storage.mjs uses:
// open() with an upgrade, one object store, and get/put/delete inside a transaction.
// Values are structured-cloned, as in a real browser, so tests cannot share objects with the vault.

const databases = new Map();

function later(callback) {
  setTimeout(callback, 0);
}

function request(result) {
  return { result, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
}

class FakeTransaction {
  constructor(stores, names) {
    this.stores = stores;
    this.names = new Set(names);
    this.error = null;
    this.oncomplete = null;
    this.onabort = null;
    later(() => this.oncomplete?.());
  }

  objectStore(name) {
    if (!this.names.has(name)) throw new Error("Store is not part of this transaction: " + name);
    const store = this.stores.get(name);
    return {
      get: (key) => request(structuredClone(store.get(key))),
      put: (value, key) => {
        store.set(key, structuredClone(value));
        return request(key);
      },
      delete: (key) => {
        store.delete(key);
        return request(undefined);
      },
    };
  }
}

class FakeDatabase {
  constructor(stores) {
    this.stores = stores;
    this.onversionchange = null;
  }

  createObjectStore(name) {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
  }

  transaction(names, _mode) {
    return new FakeTransaction(this.stores, [names].flat());
  }

  close() {}
}

export const fakeIndexedDB = {
  open(name, _version) {
    const opening = request(undefined);
    later(() => {
      const existing = databases.has(name);
      if (!existing) databases.set(name, new Map());
      opening.result = new FakeDatabase(databases.get(name));
      if (!existing) opening.onupgradeneeded?.();
      opening.onsuccess?.();
    });
    return opening;
  },
};

/** Empties every store while keeping open connections usable. */
export function clearFakeIndexedDB() {
  for (const stores of databases.values()) {
    for (const store of stores.values()) store.clear();
  }
}
