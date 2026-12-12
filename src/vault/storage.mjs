let database;

function connect() {
  if (!database)
    database = new Promise((resolve, reject) => {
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

async function access(mode, operation) {
  const connection = await connect();
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction("vault", mode);
    const request = operation(transaction.objectStore("vault"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? new Error("The local database operation failed."));
  });
}

export const readVault = () => access("readonly", (store) => store.get("active"));
export const writeVault = (record) => access("readwrite", (store) => store.put(record, "active"));
export const deleteVault = () => access("readwrite", (store) => store.delete("active"));
