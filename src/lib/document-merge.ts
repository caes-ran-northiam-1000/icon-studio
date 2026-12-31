import type {Artboard,CanvasGuide,Group,IconDocument,Layer,ReviewAnnotation,SharedColorStyle} from "../contracts";
export type MergeChoice="local"|"incoming";
export type MergeEntity="document"|"layer"|"group"|"artboard"|"guide"|"annotation"|"family"|"color-style";
export interface MergeConflict{
  id:string;entity:MergeEntity;entityId:string;field:string;
  base:unknown;local:unknown;incoming:unknown;
  resolvedAs:MergeChoice|null;
}
export interface DocumentMergeResult{
  document:IconDocument;conflicts:MergeConflict[];applied:number;unresolved:number;
}
type Resolutions=Record<string,MergeChoice>;
const clone=<T,>(value:T):T=>structuredClone(value);
const isRecord=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==="object"&&!Array.isArray(value);
function canonical(value:unknown):string{
  if(value===undefined)return "undefined";
  if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
  if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
  const record=value as Record<string,unknown>;
  return "{"+Object.keys(record).sort().map(key=>JSON.stringify(key)+":"+canonical(record[key])).join(",")+"}";
}
const equal=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
function conflictValue(
  base:unknown,local:unknown,incoming:unknown,entity:MergeEntity,entityId:string,field:string,
  conflicts:MergeConflict[],resolutions:Resolutions,
):unknown{
  const id=[entity,entityId,field||"$"].join(":");
  const choice=resolutions[id]??null;
  conflicts.push({id,entity,entityId,field:field||"$",base:clone(base),local:clone(local),incoming:clone(incoming),resolvedAs:choice});
  return clone(choice==="incoming"?incoming:local);
}
function mergeValue(
  base:unknown,local:unknown,incoming:unknown,entity:MergeEntity,entityId:string,field:string,
  conflicts:MergeConflict[],resolutions:Resolutions,
):unknown{
  if(equal(local,base))return clone(incoming);
  if(equal(incoming,base)||equal(local,incoming))return clone(local);
  if(isRecord(base)&&isRecord(local)&&isRecord(incoming)){
    const merged:Record<string,unknown>={};
    const keys=new Set([...Object.keys(base),...Object.keys(local),...Object.keys(incoming)]);
    for(const key of keys){
      const value=mergeValue(base[key],local[key],incoming[key],entity,entityId,field?field+"."+key:key,conflicts,resolutions);
      if(value!==undefined)merged[key]=value;
    }
    return merged;
  }
  return conflictValue(base,local,incoming,entity,entityId,field,conflicts,resolutions);
}
function mergeById<T extends {id:string;name?:string}>(
  base:T[],local:T[],incoming:T[],entity:MergeEntity,conflicts:MergeConflict[],resolutions:Resolutions,
):T[]{
  const baseById=new Map(base.map(item=>[item.id,item]));
  const localById=new Map(local.map(item=>[item.id,item]));
  const incomingById=new Map(incoming.map(item=>[item.id,item]));
  const order=[...local.map(item=>item.id),...incoming.map(item=>item.id).filter(id=>!localById.has(id))];
  const result:T[]=[];
  for(const id of new Set(order)){
    const merged=mergeValue(baseById.get(id),localById.get(id),incomingById.get(id),entity,id,"",conflicts,resolutions);
    if(merged!==undefined)result.push(merged as T);
  }
  return result;
}
function normalizeGroups(layers:Layer[],groups:Group[]):{layers:Layer[];groups:Group[]}{
  const nextLayers=clone(layers),kept:Group[]=[];
  for(const layer of nextLayers)if(layer.group_id&&!groups.some(group=>group.id===layer.group_id))layer.group_id=null;
  for(const group of groups){
    const indexes=nextLayers.map((layer,index)=>layer.group_id===group.id?index:-1).filter(index=>index>=0);
    const contiguous=indexes.length>=2&&indexes[indexes.length-1]!-indexes[0]!+1===indexes.length;
    if(!contiguous){for(const layer of nextLayers)if(layer.group_id===group.id)layer.group_id=null;continue;}
    kept.push({...clone(group),layer_ids:indexes.map(index=>nextLayers[index]!.id)});
  }
  return {layers:nextLayers,groups:kept};
}
function mergeStack(baseLayers:Layer[],baseGroups:Group[],localLayers:Layer[],localGroups:Group[],
  incomingLayers:Layer[],incomingGroups:Group[],conflicts:MergeConflict[],resolutions:Resolutions){
  const layers=mergeById(baseLayers,localLayers,incomingLayers,"layer",conflicts,resolutions);
  const groups=mergeById(baseGroups,localGroups,incomingGroups,"group",conflicts,resolutions);
  return normalizeGroups(layers,groups);
}
function stripArtboardStack(board:Artboard):Artboard {
  return {...clone(board),layers:[],groups:[]};
}
function mergeArtboards(
  base:Artboard[],local:Artboard[],incoming:Artboard[],conflicts:MergeConflict[],resolutions:Resolutions,
):Artboard[]{
  const baseById=new Map(base.map(board=>[board.id,board]));
  const localById=new Map(local.map(board=>[board.id,board]));
  const incomingById=new Map(incoming.map(board=>[board.id,board]));
  const order=[...local.map(board=>board.id),...incoming.map(board=>board.id).filter(id=>!localById.has(id))];
  const result:Artboard[]=[];
  for(const id of new Set(order)){
    const before=baseById.get(id),ours=localById.get(id),theirs=incomingById.get(id);
    if(!before){
      if(ours&&theirs){
        const meta=mergeValue(undefined,stripArtboardStack(ours),stripArtboardStack(theirs),"artboard",id,"",conflicts,resolutions) as Artboard;
        // Concurrent additions with the same identity are rare; merge their stacks
        // as additions to an empty base so independent shape additions survive.
        const stack=mergeStack([],[],ours.layers,ours.groups,theirs.layers,theirs.groups,conflicts,resolutions);
        const selectedId=ours.layers[ours.selected??-1]?.id??theirs.layers[theirs.selected??-1]?.id;
        const selected=selectedId?stack.layers.findIndex(layer=>layer.id===selectedId):-1;
        result.push({...meta,layers:stack.layers,groups:stack.groups,
          selected:selected>=0?selected:(stack.layers.length?0:null)});
      }else{
        const candidate=ours??theirs;
        if(candidate){
          const normalized=normalizeGroups(candidate.layers,candidate.groups);
          result.push({...clone(candidate),layers:normalized.layers,groups:normalized.groups});
        }
      }
      continue;
    }
    if(!ours||!theirs){
      const survivor=ours??theirs;
      const survivorChanged=survivor&&(
        !equal(stripArtboardStack(survivor),stripArtboardStack(before))||
        !equal(survivor.layers,before.layers)||!equal(survivor.groups,before.groups)
      );
      let chosen:Artboard|undefined;
      if(survivorChanged){
        chosen=conflictValue(before,ours,theirs,"artboard",id,"$delete-versus-modify",conflicts,resolutions) as Artboard|undefined;
      }else{
        // A deletion wins when the surviving revision did not change the artboard.
        chosen=undefined;
      }
      if(chosen){
        const normalized=normalizeGroups(chosen.layers,chosen.groups);
        result.push({...clone(chosen),layers:normalized.layers,groups:normalized.groups,
          selected:chosen.selected!==null&&chosen.selected>=0&&chosen.selected<normalized.layers.length
            ?chosen.selected:(normalized.layers.length?0:null)});
      }
      continue;
    }
    const meta=mergeValue(stripArtboardStack(before),stripArtboardStack(ours),stripArtboardStack(theirs),
      "artboard",id,"",conflicts,resolutions) as Artboard;
    const stack=mergeStack(before.layers,before.groups,ours.layers,ours.groups,theirs.layers,theirs.groups,conflicts,resolutions);
    const selectedId=ours.layers[ours.selected??-1]?.id??theirs.layers[theirs.selected??-1]?.id;
    const selected=selectedId?stack.layers.findIndex(layer=>layer.id===selectedId):-1;
    result.push({...meta,layers:stack.layers,groups:stack.groups,
      selected:selected>=0?selected:(stack.layers.length?0:null)});
  }
  return result;
}
export function mergeDocuments(base:IconDocument,local:IconDocument,incoming:IconDocument,resolutions:Resolutions={}):DocumentMergeResult{
  const baseId=base.document.id??"",localId=local.document.id??"",incomingId=incoming.document.id??"";
  if(baseId||localId||incomingId){
    if(!baseId||!localId||!incomingId||baseId!==localId||baseId!==incomingId)
      throw new Error("Three-way merge requires revisions of the same document ID.");
  }else if(base.document.name!==local.document.name||base.document.name!==incoming.document.name){
    throw new Error("Legacy documents without IDs must share the same document name to be merged.");
  }
  if(base.format!=="icon-studio"||local.format!=="icon-studio"||incoming.format!=="icon-studio")
    throw new Error("Only Icon Studio documents can be merged.");
  const conflicts:MergeConflict[]=[];
  const baseMeta=clone(base.document) as unknown as Record<string,unknown>;
  const localMeta=clone(local.document) as unknown as Record<string,unknown>;
  const incomingMeta=clone(incoming.document) as unknown as Record<string,unknown>;
  delete baseMeta.modified_at;delete localMeta.modified_at;delete incomingMeta.modified_at;
  const documentMeta=mergeValue(baseMeta,localMeta,incomingMeta,"document",localId||"document","",conflicts,resolutions) as IconDocument["document"];
  documentMeta.modified_at=new Date().toISOString();
  const stack=mergeStack(base.layers,base.groups,local.layers,local.groups,incoming.layers,incoming.groups,conflicts,resolutions);
  const artboards=mergeArtboards(base.artboards,local.artboards,incoming.artboards,conflicts,resolutions);
  let family=mergeValue(base.family,local.family,incoming.family,"family",localId||"document","family",conflicts,resolutions) as IconDocument["family"];
  if(family){
    const validBoardIds=new Set(["main",local.active_artboard_id,incoming.active_artboard_id,...artboards.map(board=>board.id)]);
    const variants=family.variants.filter(variant=>validBoardIds.has(variant.board_id));
    if(!validBoardIds.has(family.master_id)&&variants.length===0)family=undefined;
    else family={...family,master_id:validBoardIds.has(family.master_id)?family.master_id:variants[0]!.board_id,variants};
  }
  const guides=mergeById(base.guides??[],local.guides??[],incoming.guides??[],"guide",conflicts,resolutions) as CanvasGuide[];
  const annotations=mergeById(base.annotations??[],local.annotations??[],incoming.annotations??[],"annotation",conflicts,resolutions) as ReviewAnnotation[];
  const colorStyles=mergeById(base.color_styles??[],local.color_styles??[],incoming.color_styles??[],"color-style",conflicts,resolutions) as SharedColorStyle[];
  const styleKinds=new Map(colorStyles.map(style=>[style.id,style.kind]));
  const detachMissingStyles=(layers:Layer[])=>layers.map(layer=>{
    if(layer.fill_style_id&&styleKinds.get(layer.fill_style_id)!=="fill")layer.fill_style_id=null;
    if(layer.stroke_style_id&&styleKinds.get(layer.stroke_style_id)!=="stroke")layer.stroke_style_id=null;
    return layer;
  });
  const mergedRootLayers=detachMissingStyles(stack.layers);
  const normalizedArtboards=artboards.map(board=>({...board,layers:detachMissingStyles(board.layers)}));
  const activeIdValue=mergeValue(base.active_artboard_id,local.active_artboard_id,incoming.active_artboard_id,
    "document",localId||"document","active_artboard_id",conflicts,resolutions);
  const activeId=String(activeIdValue??local.active_artboard_id);
  const activeBoard=artboards.find(board=>board.id===activeId);
  const selectedId=local.layers[local.selected??-1]?.id;
  const selected=selectedId?stack.layers.findIndex(layer=>layer.id===selectedId):local.selected;
  const document:IconDocument={
    ...clone(local),family:family??undefined,document:documentMeta,layers:mergedRootLayers,groups:stack.groups,
    artboards:normalizedArtboards,guides,annotations,color_styles:colorStyles,active_artboard_id:activeBoard?activeId:"main",
    active_artboard_name:activeBoard?.name??"Artboard 1",
    selected:selected!==undefined&&selected!==null&&selected>=0?selected:(stack.layers.length?0:null),
  };
  return {document,conflicts,applied:countMergeChanges(base,document),unresolved:conflicts.filter(conflict=>!conflict.resolvedAs).length};
}
function countEntityChanges<T extends {id:string}>(before:T[],after:T[]):number{
  const left=new Map(before.map(item=>[item.id,item])),right=new Map(after.map(item=>[item.id,item]));
  let count=0;
  for(const id of new Set([...left.keys(),...right.keys()]))if(!equal(left.get(id),right.get(id)))count++;
  return count;
}
function countMergeChanges(base:IconDocument,merged:IconDocument):number{
  return Number(!equal(base.document,merged.document))+
    countEntityChanges(base.layers,merged.layers)+countEntityChanges(base.groups,merged.groups)+
    countEntityChanges(base.artboards,merged.artboards)+countEntityChanges(base.guides??[],merged.guides??[])+
    countEntityChanges(base.annotations??[],merged.annotations??[])+countEntityChanges(base.color_styles??[],merged.color_styles??[])+
    Number(!equal(base.family,merged.family))+
    Number(base.active_artboard_id!==merged.active_artboard_id);
}
