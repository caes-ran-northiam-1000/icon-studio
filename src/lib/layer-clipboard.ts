import type { Group, IconDocument, Layer } from "../contracts";
export interface LayerClipboard { layers:Layer[]; groups:Group[] }
const clone=<T,>(value:T):T=>structuredClone(value);
export function captureLayerClipboard(document:IconDocument,selectedIds:string[],activeId:string|null):LayerClipboard {
  const available=new Set(document.layers.map(layer=>layer.id));
  const ids=new Set(selectedIds.filter(id=>available.has(id)));
  if(!ids.size&&activeId&&available.has(activeId))ids.add(activeId);
  if(!ids.size)throw new Error("Select at least one layer to copy.");
  if(ids.size===1){
    const active=document.layers.find(layer=>ids.has(layer.id));
    const group=active?.group_id?document.groups.find(item=>item.id===active.group_id):undefined;
    group?.layer_ids.forEach(id=>ids.add(id));
  }
  const groups=document.groups.filter(group=>group.layer_ids.some(id=>ids.has(id)));
  for(const group of groups){
    if(group.layer_ids.some(id=>!ids.has(id)))throw new Error("Select every member of “"+group.name+"” before copying or cutting a grouped selection.");
    if(group.layer_ids.some(id=>!available.has(id)))throw new Error("The group “"+group.name+"” has a missing layer and cannot be copied safely.");
  }
  const layers=document.layers.filter(layer=>ids.has(layer.id));
  if(!layers.length)throw new Error("The selected layers are no longer available.");
  return {layers:clone(layers),groups:clone(groups)};
}
export function pasteLayerClipboard(document:IconDocument,clipboard:LayerClipboard,makeId:()=>string=()=>crypto.randomUUID()):{document:IconDocument;selectedIds:string[]} {
  if(!clipboard.layers.length)throw new Error("The clipboard is empty.");
  if(document.layers.length+clipboard.layers.length>200)throw new Error("A document can contain at most 200 layers.");
  const next=clone(document);
  const layerIds=new Map(clipboard.layers.map(layer=>[layer.id,makeId()]));
  const groupIds=new Map(clipboard.groups.map(group=>[group.id,makeId()]));
  const inserted=clipboard.layers.map(layer=>{
    const copy=clone(layer);copy.id=layerIds.get(layer.id)!;copy.name=layer.name+" copy";
    copy.group_id=layer.group_id?groupIds.get(layer.group_id)??null:null;return copy;
  });
  const groups=clipboard.groups.map(group=>{
    const copy=clone(group);copy.id=groupIds.get(group.id)!;copy.name=group.name+" copy";
    copy.layer_ids=group.layer_ids.map(id=>layerIds.get(id)).filter((id):id is string=>Boolean(id));return copy;
  });
  next.layers.push(...inserted);next.groups.push(...groups);next.selected=next.layers.length-inserted.length;
  return {document:next,selectedIds:inserted.map(layer=>layer.id)};
}
export function removeClipboardLayers(document:IconDocument,clipboard:LayerClipboard):IconDocument {
  const ids=new Set(clipboard.layers.map(layer=>layer.id));
  const selected=document.layers.filter(layer=>ids.has(layer.id));
  if(!selected.length||selected.length!==ids.size)throw new Error("The selected layers changed before they could be cut.");
  if(selected.some(layer=>layer.locked))throw new Error("Unlock every selected layer before cutting.");
  if(clipboard.groups.some(group=>group.locked))throw new Error("Unlock every selected group before cutting.");
  const next=clone(document),first=next.layers.findIndex(layer=>ids.has(layer.id));
  next.layers=next.layers.filter(layer=>!ids.has(layer.id));
  const removedGroupIds=new Set(clipboard.groups.map(group=>group.id));
  next.groups=next.groups.filter(group=>!removedGroupIds.has(group.id));
  next.selected=next.layers.length?Math.min(Math.max(first,0),next.layers.length-1):null;
  return next;
}
