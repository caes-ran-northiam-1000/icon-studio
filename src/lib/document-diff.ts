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
