export type Triple = [number, number, number];
export interface ModelPlacement {
  id: string; filename: string; position: Triple; rotation: Triple; scale: Triple;
}
export interface StoredModel extends ModelPlacement { blob?: Blob; source?: string; pivot?: 'bottom-center'|'source'; layoutRevision?:string;placementRevision?:string }

async function database(name:string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('models', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function readModels(name='cabin-model-placements'): Promise<StoredModel[]> {
  const db = await database(name);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('models', 'readonly');
      const request = transaction.objectStore('models').getAll();
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
export async function saveModels(models: StoredModel[],name='cabin-model-placements') {
  const db = await database(name);
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('models', 'readwrite'), store = transaction.objectStore('models');
      store.clear(); models.forEach(model => store.put(model));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
