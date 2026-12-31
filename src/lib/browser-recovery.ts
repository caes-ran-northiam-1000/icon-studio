import type { IconDocument } from "../contracts";

export interface BrowserRecoverySnapshot {
  version:1;
  savedAt:string;
  document:IconDocument;
}
const DATABASE="northpole-icon-studio";
const STORE="recovery";
const RECORD_KEY="latest";
const FALLBACK_KEY="northpole:browser-recovery";
function validSnapshot(value:unknown):value is BrowserRecoverySnapshot {
  if(!value||typeof value!=="object")return false;
  const item=value as Record<string,unknown>;
  if(item.version!==1||typeof item.savedAt!=="string"||!item.document||typeof item.document!=="object")return false;
  const document=item.document as Record<string,unknown>;
  return document.format==="icon-studio"&&typeof document.version==="number"&&Boolean(document.document);
}
function openDatabase():Promise<IDBDatabase> {
  if(typeof indexedDB==="undefined")return Promise.reject(new Error("IndexedDB is unavailable"));
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DATABASE,1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE);
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error??new Error("Could not open the browser recovery store"));
    request.onblocked=()=>reject(new Error("The browser recovery store is blocked by another tab"));
  });
}
async function writeIndexedDB(snapshot:BrowserRecoverySnapshot):Promise<void> {
  const db=await openDatabase();
  try {
    await new Promise<void>((resolve,reject)=>{
      const transaction=db.transaction(STORE,"readwrite");
      transaction.objectStore(STORE).put(snapshot,RECORD_KEY);
      transaction.oncomplete=()=>resolve();
      transaction.onerror=()=>reject(transaction.error??new Error("Could not write recovery data"));
      transaction.onabort=()=>reject(transaction.error??new Error("Recovery write was aborted"));
    });
  } finally { db.close(); }
}
async function readIndexedDB():Promise<unknown> {
  const db=await openDatabase();
  try {
    return await new Promise((resolve,reject)=>{
      const transaction=db.transaction(STORE,"readonly");
      const request=transaction.objectStore(STORE).get(RECORD_KEY);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error??new Error("Could not read recovery data"));
      transaction.onabort=()=>reject(transaction.error??new Error("Recovery read was aborted"));
    });
  } finally { db.close(); }
}
async function deleteIndexedDB():Promise<void> {
  const db=await openDatabase();
  try {
    await new Promise<void>((resolve,reject)=>{
      const transaction=db.transaction(STORE,"readwrite");
      transaction.objectStore(STORE).delete(RECORD_KEY);
      transaction.oncomplete=()=>resolve();
      transaction.onerror=()=>reject(transaction.error??new Error("Could not clear recovery data"));
      transaction.onabort=()=>reject(transaction.error??new Error("Recovery delete was aborted"));
    });
  } finally { db.close(); }
}
function readFallback():BrowserRecoverySnapshot|null {
  try {
    const raw=localStorage.getItem(FALLBACK_KEY);
    if(!raw)return null;
    const parsed=JSON.parse(raw) as unknown;
    return validSnapshot(parsed)?parsed:null;
  } catch { return null; }
}

/** Persist a versioned browser recovery snapshot; prefer IndexedDB and fall back to localStorage. */
export async function saveBrowserRecovery(
  document:IconDocument,
  now:Date= new Date(),
):Promise<void> {
  const snapshot:BrowserRecoverySnapshot={version:1,savedAt:now.toISOString(),document:structuredClone(document)};
  try {
    await writeIndexedDB(snapshot);
    try { localStorage.removeItem(FALLBACK_KEY); } catch { /* IndexedDB is already durable. */ }
  } catch(indexedError) {
    try { localStorage.setItem(FALLBACK_KEY,JSON.stringify(snapshot)); }
    catch(storageError) {
      const message=storageError instanceof Error?storageError.message:String(storageError);
      throw new Error("Browser recovery storage is unavailable: "+message);
    }
  }
}

/** Read the latest recoverable browser document, retaining legacy fallback compatibility. */
export async function loadBrowserRecovery():Promise<BrowserRecoverySnapshot|null> {
  try {
    const value=await readIndexedDB();
    if(validSnapshot(value))return value;
  } catch { /* Use the fallback record when IndexedDB is unavailable or blocked. */ }
  return readFallback();
}
export async function clearBrowserRecovery():Promise<void> {
  try { await deleteIndexedDB(); } catch { /* The fallback can still be cleared. */ }
  try { localStorage.removeItem(FALLBACK_KEY); } catch { /* Storage may be unavailable. */ }
}
