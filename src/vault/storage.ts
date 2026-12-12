import type { ProtectedEnvelope, SealedData } from "./crypto.ts";

/** The single record of the local database: the encrypted data and the data key wrapped twice. */
export type VaultRecord = {
  payload: SealedData;
  /** The data key, encrypted with the password. */
  passwordKey: ProtectedEnvelope;
  /** The data key, encrypted with the recovery code. */
  recoveryKey: ProtectedEnvelope;
  /** Incremented on each change, so a backup preview can tell when the data moved on. */
  revision: number;
};

let database: Promise<IDBDatabase> | undefined;

function connect(): Promise<IDBDatabase> {
  if (!database)
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("applytrack-local", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("vault");
      request.onsuccess = () => {
        const connection = request.result;
        connection.onversionchange = () => {
          connection.close();
          database = undefined;
        };
        resolve(connection);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  return database;
}

async function access<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const connection = await connect();
  return new Promise<T>((resolve, reject) => {
    const transaction = connection.transaction("vault", mode);
    const request = operation(transaction.objectStore("vault"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? new Error("The local database operation failed."));
  });
}

export const readVault = () => access<VaultRecord | undefined>("readonly", (store) => store.get("active"));
export const writeVault = (record: VaultRecord) => access("readwrite", (store) => store.put(record, "active"));
export const deleteVault = () => access("readwrite", (store) => store.delete("active"));
