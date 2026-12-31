import type { IconDocument, Layer } from "../contracts";

export type LayerChangeKind="added"|"removed"|"modified";
export interface LayerChange {
  id:string;
  name:string;
  kind:LayerChangeKind;
  current?:Layer;
  previous?:Layer;
}
export interface DocumentDiff {
  added:LayerChange[];
  removed:LayerChange[];
  modified:LayerChange[];
}
const clone=<T,>(value:T):T=>structuredClone(value);

/** Compare stable layer IDs; rendering-only metadata is intentionally not involved. */
export function diffDocumentLayers(current:IconDocument,previous:IconDocument):DocumentDiff {
  const currentById=new Map(current.layers.map(layer=>[layer.id,layer]));
  const previousById=new Map(previous.layers.map(layer=>[layer.id,layer]));
  const added:LayerChange[]=[],removed:LayerChange[]=[],modified:LayerChange[]=[];
  for(const layer of current.layers){
    const before=previousById.get(layer.id);
    if(!before)added.push({id:layer.id,name:layer.name,kind:"added",current:clone(layer)});
    else if(JSON.stringify(layer)!==JSON.stringify(before)){
      modified.push({id:layer.id,name:layer.name,kind:"modified",current:clone(layer),previous:clone(before)});
    }
  }
  for(const layer of previous.layers){
    if(!currentById.has(layer.id))removed.push({id:layer.id,name:layer.name,kind:"removed",previous:clone(layer)});
  }
  return {added,removed,modified};
}
export function countDocumentChanges(diff:DocumentDiff):number {
  return diff.added.length+diff.removed.length+diff.modified.length;
}

/**
 * Restore one layer from a snapshot while preserving other current layers.
 * The operation is stable-ID based and repairs affected group membership.
 * Shared group styling/transforms are kept from the current document; use full
 * snapshot restore when those group-wide properties must also be reverted.
 */
export function restoreLayerFromSnapshot(
  current:IconDocument,previous:IconDocument,layerId:string,
):IconDocument {
  const snapshotIndex=previous.layers.findIndex(layer=>layer.id===layerId);
  const snapshotLayer=snapshotIndex>=0?previous.layers[snapshotIndex]:undefined;
  const currentIndex=current.layers.findIndex(layer=>layer.id===layerId);
  const currentLayer=currentIndex>=0?current.layers[currentIndex]:undefined;
  if(!snapshotLayer&&!currentLayer)throw new Error("This layer does not exist in either version.");

  const next=clone(current);
  const affectedGroups=new Set<string>();
  if(currentLayer?.group_id)affectedGroups.add(currentLayer.group_id);
  if(snapshotLayer?.group_id)affectedGroups.add(snapshotLayer.group_id);

  if(!snapshotLayer){
    // The layer was created after the snapshot: restoring its prior state removes it.
    next.layers.splice(currentIndex,1);
    if(next.selected!==null){
      if(next.selected===currentIndex)next.selected=next.layers.length?Math.min(currentIndex,next.layers.length-1):null;
      else if(next.selected>currentIndex)next.selected-=1;
    }
  }else if(currentLayer){
    next.layers[currentIndex]=clone(snapshotLayer);
    next.selected=currentIndex;
  }else{
    const index=Math.max(0,Math.min(snapshotIndex,next.layers.length));
    next.layers.splice(index,0,clone(snapshotLayer));
    next.selected=index;
  }

  for(const groupId of affectedGroups){
    const members=next.layers.filter(layer=>layer.group_id===groupId).map(layer=>layer.id);
    const existing=next.groups.find(group=>group.id===groupId);
    const snapshotGroup=previous.groups.find(group=>group.id===groupId);
    if(!members.length){
      next.groups=next.groups.filter(group=>group.id!==groupId);
    }else if(existing){
      existing.layer_ids=members;
    }else if(snapshotGroup){
      const restored=clone(snapshotGroup);
      restored.layer_ids=members;
      next.groups.push(restored);
    }else{
      // If a referenced group cannot be found in either version, detach the
      // restored layer rather than leave a broken group reference.
      for(const layer of next.layers)if(layer.group_id===groupId)layer.group_id=null;
    }
  }
  return next;
}
