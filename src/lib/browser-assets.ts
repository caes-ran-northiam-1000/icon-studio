import type { AssetEntry, IconDocument, UserComponent } from "../contracts";
import { bundledImage } from "./bundled-assets";
import { validateSvgSource } from "./svg-import";

type StoredAsset=AssetEntry & {data:string};
const cache=new Map<string,StoredAsset>();
let database:Promise<IDBDatabase>|undefined;
function db():Promise<IDBDatabase> {
  if(!database) database=new Promise((resolve,reject)=>{
    const request=indexedDB.open("icon-studio-assets",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("assets",{keyPath:"path"});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return database;
}
export async function hydrateBrowserAssets():Promise<AssetEntry[]> {
  const connection=await db();
  const items=await new Promise<StoredAsset[]>((resolve,reject)=>{
    const request=connection.transaction("assets","readonly").objectStore("assets").getAll();
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  items.forEach(item=>cache.set(item.path,item));
  return items.map(({data:_,...entry})=>entry);
}
export function browserAssetImage(path:string):string|undefined {return cache.get(path)?.data ?? bundledImage(path);}
async function putAsset(asset:StoredAsset) {
  const connection=await db();
  await new Promise<void>((resolve,reject)=>{
    const tx=connection.transaction("assets","readwrite");
    tx.objectStore("assets").put(asset);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
  cache.set(asset.path,asset);
}
const mime:Record<string,string>={svg:"image/svg+xml",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",bmp:"image/bmp",ico:"image/x-icon"};
function dataUrl(bytes:Uint8Array,type:string) {
  let binary="";
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return `data:${type};base64,${btoa(binary)}`;
}
function toBase64(url:string):string {
  const comma=url.indexOf(",");
  if(comma<0) throw new Error("Invalid image data.");
  if(url.slice(0,comma).includes(";base64")) return url.slice(comma+1);
  const bytes=new TextEncoder().encode(decodeURIComponent(url.slice(comma+1)));
  return dataUrl(bytes,"application/octet-stream").split(",")[1];
}
export async function importBrowserAsset(file:File):Promise<AssetEntry> {
  const extension=file.name.split(".").pop()?.toLowerCase() ?? "";
  if(!mime[extension] || file.size>5*1024*1024) throw new Error("Choose an SVG, PNG, JPEG, BMP or ICO up to 5 MB.");
  const bytes=extension==="svg"?new TextEncoder().encode(validateSvgSource(await file.text()).documentElement.outerHTML):new Uint8Array(await file.arrayBuffer());
  const data=dataUrl(bytes,mime[extension]);
  const duplicate=[...cache.values()].find(item=>item.data===data);
  if(duplicate){const {data:_,...entry}=duplicate;return entry;}
  const path=`browser/${crypto.randomUUID()}.${extension}`;
  const asset={name:file.name,path,kind:extension,size_bytes:file.size,category:"Imported",tags:[],data};
  await putAsset(asset);
  const {data:_,...entry}=asset;
  return entry;
}
const docLayers=(doc:IconDocument)=>[...doc.layers,...doc.artboards.flatMap(b=>b.layers)];
export async function makeBrowserPackage(doc:IconDocument,components:UserComponent[]):Promise<Blob> {
  const ids=new Set(docLayers(doc).map(l=>l.component_id).filter(Boolean));
  const linked=components.filter(c=>ids.has(c.id));
  const assets:Record<string,{extension:string;data:string}>={};
  const fonts=new Set<string>();
  for(const layer of [...docLayers(doc),...linked.flatMap(c=>c.layers)]) {
    if(layer.overlay.kind==="text") fonts.add(layer.overlay.font_family);
    if(layer.overlay.kind!=="file") continue;
    const path=layer.overlay.file_path;
    if(assets[path]) continue;
    const image=browserAssetImage(path);
    if(!image) throw new Error(`Missing linked image: ${path}`);
    const extension=cache.get(path)?.kind ?? "svg";
    assets[path]={extension,data:toBase64(image)};
  }
  return new Blob([JSON.stringify({format:"icon-studio-package",version:1,document:doc,assets,
    components:linked,font_dependencies:[...fonts]})],{type:"application/json"});
}
export async function unpackBrowserPackage(value:{version:number;document:IconDocument;
  assets:Record<string,{extension:string;data:string}>;components?:UserComponent[]}):Promise<IconDocument> {
  if(value.version!==1 || !value.document || !value.assets) throw new Error("Unsupported project package.");
  const doc=structuredClone(value.document),components=structuredClone(value.components ?? []);
  const paths=new Map<string,string>(), pending:StoredAsset[]=[];
  for(const [original,asset] of Object.entries(value.assets)) {
    if(!mime[asset.extension] || typeof asset.data!=="string" || asset.data.length>7*1024*1024) throw new Error("Invalid packaged image.");
    // Keep bundled symbols portable without duplicating their data locally.
    if(bundledImage(original)){paths.set(original,original);continue;}
    const path=`browser/${crypto.randomUUID()}.${asset.extension}`;
    paths.set(original,path);
    pending.push({path,name:original.split(/[\\/]/).pop() || path,kind:asset.extension,
      size_bytes:Math.floor(asset.data.length*.75),data:`data:${mime[asset.extension]};base64,${asset.data}`});
  }
  for(const layer of [...docLayers(doc),...components.flatMap(c=>c.layers)]) {
    if(layer.overlay.kind==="file"){
      const path=paths.get(layer.overlay.file_path);
      if(!path) throw new Error(`Missing packaged image: ${layer.overlay.file_path}`);
      layer.overlay.file_path=path;
    }
  }
  for(const asset of pending) await putAsset(asset);
  const existing=JSON.parse(localStorage.getItem("icon-studio:components") ?? "[]") as UserComponent[];
  for(const component of components) if(!existing.some(c=>c.id===component.id)) existing.push(component);
  localStorage.setItem("icon-studio:components",JSON.stringify(existing));
  return doc;
}

export async function deleteBrowserAsset(path:string):Promise<void> {
  const connection=await db();
  await new Promise<void>((resolve,reject)=>{
    const tx=connection.transaction("assets","readwrite");
    tx.objectStore("assets").delete(path);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
  cache.delete(path);
}

export async function setBrowserAssetMetadata(path:string,category:string,tags:string[]):Promise<void> {
  const asset=cache.get(path);
  if(!asset) throw new Error("Asset not found.");
  await putAsset({...asset,category,tags});
}
