const DB_NAME = "pab-video-editor";
const DB_VERSION = 1;
const PROJECTS = "projects";
const ASSETS = "assets";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(ASSETS)) db.createObjectStore(ASSETS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open local project storage."));
  });
}

async function transaction(storeName, mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    try { result = action(store); } catch (error) { reject(error); return; }
    tx.oncomplete = () => { db.close(); resolve(result?.result); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error("Storage transaction failed.")); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error("Storage transaction was cancelled.")); };
  });
}

export const ProjectStore = {
  saveProject(project) {
    project.updatedAt = Date.now();
    return transaction(PROJECTS, "readwrite", store => store.put(project));
  },
  getProject(id) {
    return transaction(PROJECTS, "readonly", store => store.get(id));
  },
  listProjects() {
    return transaction(PROJECTS, "readonly", store => store.getAll()).then(items => (items || []).sort((a, b) => b.updatedAt - a.updatedAt));
  },
  deleteProject(id) {
    return transaction(PROJECTS, "readwrite", store => store.delete(id));
  },
  saveAsset(asset) {
    return transaction(ASSETS, "readwrite", store => store.put(asset));
  },
  getAsset(id) {
    return transaction(ASSETS, "readonly", store => store.get(id));
  },
  async deleteProjectAssets(assetIds) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ASSETS, "readwrite");
      const store = tx.objectStore(ASSETS);
      assetIds.forEach(id => store.delete(id));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
};