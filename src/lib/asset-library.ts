import type { AssetEntry } from "../contracts";
export type AssetSort="name-asc"|"name-desc"|"size-asc"|"size-desc"|"kind";
export interface AssetLibraryFilter { query?:string; category?:string; kind?:string; sort?:AssetSort }
export function filterAndSortAssets(assets:AssetEntry[],filter:AssetLibraryFilter={}):AssetEntry[] {
  const query=(filter.query??"").trim().toLocaleLowerCase();
  const result=assets.filter(asset=>{
    if(filter.category&&filter.category!=="all"&&(asset.category??"Imported")!==filter.category)return false;
    if(filter.kind&&filter.kind!=="all"&&asset.kind.toLocaleLowerCase()!==filter.kind.toLocaleLowerCase())return false;
    if(!query)return true;
    return [asset.name,asset.path,asset.kind,asset.category??"",...(asset.tags??[])].join(" ").toLocaleLowerCase().includes(query);
  });
  const sort=filter.sort??"name-asc";
  return result.sort((a,b)=>{
    if(sort==="size-asc")return a.size_bytes-b.size_bytes||a.name.localeCompare(b.name);
    if(sort==="size-desc")return b.size_bytes-a.size_bytes||a.name.localeCompare(b.name);
    if(sort==="name-desc")return b.name.localeCompare(a.name);
    if(sort==="kind")return a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });
}
