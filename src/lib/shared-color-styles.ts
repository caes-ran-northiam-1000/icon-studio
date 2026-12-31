import type {IconDocument,Layer,SharedColorStyle} from "../contracts";

export type SharedColorKind="fill"|"stroke";
const HEX=/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const clone=<T,>(value:T):T=>structuredClone(value);
function stacks(document:IconDocument):Layer[][]{
  return [document.layers,...document.artboards.map(board=>board.layers)];
}
function findLayer(document:IconDocument,layerId:string):Layer|undefined{
  for(const stack of stacks(document)){
    const found=stack.find(layer=>layer.id===layerId);
    if(found)return found;
  }
  return undefined;
}
function validateName(name:string):string{
  const value=name.trim();
  if(!value||value.length>60)throw new Error("Shared style names must contain 1–60 characters.");
  return value;
}
function validateColor(color:string):string{
  const value=color.trim().toUpperCase();
  if(!HEX.test(value))throw new Error("Shared colors must use #RGB, #RGBA, #RRGGBB or #RRGGBBAA.");
  return value;
}
export function createSharedColorStyle(document:IconDocument,layerId:string,kind:SharedColorKind,name:string):IconDocument{
  const nameValue=validateName(name);
  const layer=findLayer(document,layerId);
  if(!layer)throw new Error("Select a layer that exists in this project.");
  if(kind==="fill"&&layer.base.fill.gradient)throw new Error("Create a shared fill style from a solid fill, not a gradient.");
  const next=clone(document),target=findLayer(next,layerId)!;
  const style:SharedColorStyle={id:crypto.randomUUID(),name:nameValue,kind,
    color:validateColor(kind==="fill"?target.base.fill.color:target.base.border.color)};
  const styles=next.color_styles??[];
  if(styles.some(item=>item.name.toLocaleLowerCase()===style.name.toLocaleLowerCase()))
    throw new Error("A shared color style with this name already exists.");
  if(styles.length>=128)throw new Error("A project can contain at most 128 shared color styles.");
  next.color_styles=[...styles,style];
  if(kind==="fill")target.fill_style_id=style.id;else target.stroke_style_id=style.id;
  return next;
}
export function applySharedColorStyle(document:IconDocument,styleId:string,layerIds:string[]):IconDocument{
  const style=document.color_styles?.find(item=>item.id===styleId);
  if(!style)throw new Error("Shared color style not found.");
  if(!layerIds.length)throw new Error("Select at least one layer to apply this style.");
  const next=clone(document),unique=[...new Set(layerIds)];
  for(const id of unique){
    const layer=findLayer(next,id);
    if(!layer)continue;
    if(style.kind==="fill"){
      layer.base.fill={color:style.color,gradient:null};layer.fill_style_id=style.id;
    }else{
      layer.base.border.color=style.color;layer.stroke_style_id=style.id;
    }
  }
  if(!unique.some(id=>findLayer(next,id)))throw new Error("None of the selected layers exist in this project.");
  return next;
}
export function updateSharedColorStyle(document:IconDocument,styleId:string,change:{name?:string;color?:string}):IconDocument{
  const next=clone(document),style=next.color_styles?.find(item=>item.id===styleId);
  if(!style)throw new Error("Shared color style not found.");
  if(change.name!==undefined){
    style.name=validateName(change.name);
    if(next.color_styles!.some(item=>item.id!==style.id&&item.name.toLocaleLowerCase()===style.name.toLocaleLowerCase()))
      throw new Error("A shared color style with this name already exists.");
  }
  if(change.color!==undefined)style.color=validateColor(change.color);
  for(const stack of stacks(next)){
    for(const layer of stack){
      if(style.kind==="fill"&&layer.fill_style_id===style.id)layer.base.fill={color:style.color,gradient:null};
      if(style.kind==="stroke"&&layer.stroke_style_id===style.id)layer.base.border.color=style.color;
    }
  }
  return next;
}
export function unlinkSharedColorStyle(document:IconDocument,layerIds:string[],kind:SharedColorKind):IconDocument{
  const next=clone(document),unique=new Set(layerIds);
  for(const stack of stacks(next)){
    for(const layer of stack)if(unique.has(layer.id)){
      if(kind==="fill")layer.fill_style_id=null;else layer.stroke_style_id=null;
    }
  }
  return next;
}
export function deleteSharedColorStyle(document:IconDocument,styleId:string):IconDocument{
  const next=clone(document),style=next.color_styles?.find(item=>item.id===styleId);
  if(!style)return next;
  next.color_styles=next.color_styles!.filter(item=>item.id!==styleId);
  for(const stack of stacks(next))for(const layer of stack){
    if(layer.fill_style_id===styleId)layer.fill_style_id=null;
    if(layer.stroke_style_id===styleId)layer.stroke_style_id=null;
  }
  return next;
}

/** Detach only the style whose linked value was directly edited. */
export function detachChangedColorStyleLinks(previous:Layer,edited:Layer):void {
  if(JSON.stringify(previous.base.fill)!==JSON.stringify(edited.base.fill))edited.fill_style_id=null;
  if(previous.base.border.color!==edited.base.border.color)edited.stroke_style_id=null;
}
