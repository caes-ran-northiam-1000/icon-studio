import type { Artboard,Group,IconDocument,Layer,SharedColorStyle } from "../contracts";

export type LayerChangeKind="added"|"removed"|"modified";
export interface FieldChange { path:string; before:unknown; after:unknown }
export interface LayerChange {
  id:string;name:string;kind:LayerChangeKind;current?:Layer;previous?:Layer;fields?:FieldChange[];
}
export interface EntityChange<T> {
  id:string;name:string;kind:LayerChangeKind;current?:T;previous?:T;fields?:FieldChange[];
}
export interface EntityDiff<T> { added:EntityChange<T>[];removed:EntityChange<T>[];modified:EntityChange<T>[] }
export interface DocumentDiff {
  added:LayerChange[];removed:LayerChange[];modified:LayerChange[];
  groups:EntityDiff<Group>;
  artboards:EntityDiff<Artboard>;
  colorStyles:EntityDiff<SharedColorStyle>;
  documentFields:FieldChange[];
}
const clone=<T,>(value:T):T=>structuredClone(value);
function canonical(value:unknown):string {
  if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
  if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
  const record=value as Record<string,unknown>;
  return "{"+Object.keys(record).sort().map(key=>JSON.stringify(key)+":"+canonical(record[key])).join(",")+"}";
}
function equal(a:unknown,b:unknown):boolean{return canonical(a)===canonical(b);}
export function diffFields(current:unknown,previous:unknown,prefix=""):FieldChange[]{
  if(equal(current,previous))return [];
  if(!current||!previous||typeof current!=="object"||typeof previous!=="object"||Array.isArray(current)||Array.isArray(previous))
    return [{path:prefix||"value",before:clone(previous),after:clone(current)}];
  const left=current as Record<string,unknown>,right=previous as Record<string,unknown>;
  const keys=[...new Set([...Object.keys(left),...Object.keys(right)])].sort();
  return keys.flatMap(key=>diffFields(left[key],right[key],prefix?prefix+"."+key:key));
}
function diffEntities<T extends {id:string;name?:string}>(current:T[],previous:T[]):EntityDiff<T>{
  const currentById=new Map(current.map(item=>[item.id,item])),previousById=new Map(previous.map(item=>[item.id,item]));
  const added:EntityChange<T>[]=[],removed:EntityChange<T>[]=[],modified:EntityChange<T>[]=[];
  for(const item of current){
    const before=previousById.get(item.id);
    if(!before)added.push({id:item.id,name:item.name??item.id,kind:"added",current:clone(item)});
    else{
      const fields=diffFields(item,before);
      if(fields.length)modified.push({id:item.id,name:item.name??item.id,kind:"modified",current:clone(item),previous:clone(before),fields});
    }
  }
  for(const item of previous)if(!currentById.has(item.id))
    removed.push({id:item.id,name:item.name??item.id,kind:"removed",previous:clone(item)});
  return {added,removed,modified};
}
/** Stable-ID comparison across layers, groups, artboards and document metadata. */
export function diffDocumentLayers(current:IconDocument,previous:IconDocument):DocumentDiff{
  const layers=diffEntities(current.layers,previous.layers);
  return {
    ...layers,
    groups:diffEntities(current.groups,previous.groups),
    artboards:diffEntities(current.artboards,previous.artboards),
    colorStyles:diffEntities(current.color_styles??[],previous.color_styles??[]),
    documentFields:diffFields(current.document,previous.document,"document"),
  };
}
export function countDocumentChanges(diff:DocumentDiff):number {
  return diff.added.length+diff.removed.length+diff.modified.length+
    diff.groups.added.length+diff.groups.removed.length+diff.groups.modified.length+
    diff.artboards.added.length+diff.artboards.removed.length+diff.artboards.modified.length+
    diff.colorStyles.added.length+diff.colorStyles.removed.length+diff.colorStyles.modified.length+
    diff.documentFields.length;
}

/**
 * Restore one layer from a snapshot while preserving other current layers.
 * The operation is stable-ID based and repairs affected group membership.
 * Shared group styling/transforms are kept from the current document; restore a
 * group separately when its shared styling should also revert.
 */
function reconcileGroupStack(layers:Layer[],groups:Group[]):{layers:Layer[];groups:Group[]}{
  const nextLayers=clone(layers),nextGroups:Group[]=[];
  const known=new Set(groups.map(group=>group.id));
  for(const layer of nextLayers)if(layer.group_id&&!known.has(layer.group_id))layer.group_id=null;
  for(const group of groups){
    const indexes=nextLayers.map((layer,index)=>layer.group_id===group.id?index:-1).filter(index=>index>=0);
    const adjacent=indexes.length>=2&&indexes.every((value,index)=>index===0||value===indexes[index-1]!+1);
    if(!adjacent){for(const layer of nextLayers)if(layer.group_id===group.id)layer.group_id=null;continue;}
    nextGroups.push({...clone(group),layer_ids:indexes.map(index=>nextLayers[index]!.id)});
  }
  return {layers:nextLayers,groups:nextGroups};
}
export function restoreLayerFromSnapshot(current:IconDocument,previous:IconDocument,layerId:string):IconDocument{
  const snapshotIndex=previous.layers.findIndex(layer=>layer.id===layerId);
  const snapshotLayer=snapshotIndex>=0?previous.layers[snapshotIndex]:undefined;
  const currentIndex=current.layers.findIndex(layer=>layer.id===layerId);
  const currentLayer=currentIndex>=0?current.layers[currentIndex]:undefined;
  if(!snapshotLayer&&!currentLayer)throw new Error("This layer does not exist in either version.");
  const next=clone(current),affectedGroups=new Set<string>();
  if(currentLayer?.group_id)affectedGroups.add(currentLayer.group_id);
  if(snapshotLayer?.group_id)affectedGroups.add(snapshotLayer.group_id);
  if(!snapshotLayer){
    next.layers.splice(currentIndex,1);
    if(next.selected!==null){
      if(next.selected===currentIndex)next.selected=next.layers.length?Math.min(currentIndex,next.layers.length-1):null;
      else if(next.selected>currentIndex)next.selected-=1;
    }
  }else if(currentLayer){next.layers[currentIndex]=clone(snapshotLayer);next.selected=currentIndex;}
  else{const index=Math.max(0,Math.min(snapshotIndex,next.layers.length));next.layers.splice(index,0,clone(snapshotLayer));next.selected=index;}
  for(const groupId of affectedGroups){
    const members=next.layers.filter(layer=>layer.group_id===groupId).map(layer=>layer.id);
    const existing=next.groups.find(group=>group.id===groupId),snapshotGroup=previous.groups.find(group=>group.id===groupId);
    if(!members.length)next.groups=next.groups.filter(group=>group.id!==groupId);
    else if(existing)existing.layer_ids=members;
    else if(snapshotGroup){const restored=clone(snapshotGroup);restored.layer_ids=members;next.groups.push(restored);}
    else for(const layer of next.layers)if(layer.group_id===groupId)layer.group_id=null;
  }
  const reconciled=reconcileGroupStack(next.layers,next.groups);
  next.layers=reconciled.layers;next.groups=reconciled.groups;
  return next;
}
export function restoreGroupFromSnapshot(current:IconDocument,previous:IconDocument,groupId:string):IconDocument{
  const snapshotIndex=previous.groups.findIndex(group=>group.id===groupId);
  const snapshotGroup=snapshotIndex>=0?previous.groups[snapshotIndex]:undefined;
  const currentIndex=current.groups.findIndex(group=>group.id===groupId);
  const currentGroup=currentIndex>=0?current.groups[currentIndex]:undefined;
  if(!snapshotGroup&&!currentGroup)throw new Error("This group does not exist in either version.");
  const next=clone(current);
  if(!snapshotGroup){
    next.groups.splice(currentIndex,1);
    for(const layer of next.layers)if(layer.group_id===groupId)layer.group_id=null;
  }else{
    const members=new Set(snapshotGroup.layer_ids.filter(id=>next.layers.some(layer=>layer.id===id)));
    for(const layer of next.layers)if(layer.group_id===groupId&&!members.has(layer.id))layer.group_id=null;
    for(const layer of next.layers)if(members.has(layer.id))layer.group_id=groupId;
    const restored=clone(snapshotGroup);restored.layer_ids=next.layers.filter(layer=>layer.group_id===groupId).map(layer=>layer.id);
    if(currentIndex>=0)next.groups[currentIndex]=restored;
    else next.groups.splice(Math.max(0,Math.min(snapshotIndex,next.groups.length)),0,restored);
  }
  const reconciled=reconcileGroupStack(next.layers,next.groups);
  next.layers=reconciled.layers;next.groups=reconciled.groups;
  return next;
}
export function restoreSharedColorStylesFromSnapshot(current:IconDocument,previous:IconDocument):IconDocument {
  const next=clone(current);
  const styles=clone(previous.color_styles??[]),kinds=new Map(styles.map(style=>[style.id,style.kind]));
  const reconcile=(layers:Layer[])=>layers.map(layer=>{
    if(layer.fill_style_id&&kinds.get(layer.fill_style_id)!=="fill")layer.fill_style_id=null;
    if(layer.stroke_style_id&&kinds.get(layer.stroke_style_id)!=="stroke")layer.stroke_style_id=null;
    return layer;
  });
  next.color_styles=styles;
  next.layers=reconcile(next.layers);
  for(const board of next.artboards)board.layers=reconcile(board.layers);
  return next;
}
export function restoreArtboardFromSnapshot(current:IconDocument,previous:IconDocument,artboardId:string):IconDocument{
  const snapshotIndex=previous.artboards.findIndex(board=>board.id===artboardId);
  const snapshotBoard=snapshotIndex>=0?previous.artboards[snapshotIndex]:undefined;
  const currentIndex=current.artboards.findIndex(board=>board.id===artboardId);
  const currentBoard=currentIndex>=0?current.artboards[currentIndex]:undefined;
  if(!snapshotBoard&&!currentBoard)throw new Error("This artboard does not exist in either version.");
  const next=clone(current);
  if(!snapshotBoard){
    next.artboards.splice(currentIndex,1);
    if(next.active_artboard_id===artboardId){next.active_artboard_id="main";next.active_artboard_name="Artboard 1";}
  }else if(currentBoard)next.artboards[currentIndex]=clone(snapshotBoard);
  else next.artboards.splice(Math.max(0,Math.min(snapshotIndex,next.artboards.length)),0,clone(snapshotBoard));
  if(next.family){
    const validIds=new Set(["main",next.active_artboard_id,...next.artboards.map(board=>board.id)]);
    const variants=next.family.variants.filter(variant=>validIds.has(variant.board_id));
    if(!validIds.has(next.family.master_id)&&variants.length===0)delete next.family;
    else next.family={...next.family,master_id:validIds.has(next.family.master_id)?next.family.master_id:variants[0]!.board_id,variants};
  }
  return next;
}
function assignPath(target:Record<string,unknown>,path:string,value:unknown):void{
  const parts=path.split(".").filter(Boolean);if(!parts.length)return;
  let cursor:Record<string,unknown>=target;
  for(const part of parts.slice(0,-1)){
    const current=cursor[part];
    if(!current||typeof current!=="object"||Array.isArray(current))cursor[part]={};
    cursor=cursor[part] as Record<string,unknown>;
  }
  cursor[parts[parts.length-1]!]=clone(value);
}
export function restoreDocumentFields(current:IconDocument,previous:IconDocument,paths:string[]):IconDocument{
  const next=clone(current),target=next.document as unknown as Record<string,unknown>;
  const source=previous.document as unknown as Record<string,unknown>;
  for(const path of paths){
    const key=path.replace(/^document\.?/,"");
    if(key==="id"||key==="created_at"||key==="modified_at"||!key)continue;
    const value=key.split(".").reduce<unknown>((value,part)=>value&&typeof value==="object"?(value as Record<string,unknown>)[part]:undefined,source);
    assignPath(target,key,value);
  }
  next.document.modified_at=new Date().toISOString();
  return next;
}
