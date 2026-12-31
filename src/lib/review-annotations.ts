import type { IconDocument, ReviewAnnotation } from "../contracts";
import { layerBounds } from "./vector-geometry";

export function annotationTargetExists(document:IconDocument,annotation:ReviewAnnotation):boolean {
  const stack=annotation.target_artboard_id===document.active_artboard_id
    ? {layers:document.layers,groups:document.groups,size:document.document.canvas_size}
    : (()=>{const board=document.artboards.find(item=>item.id===annotation.target_artboard_id);
      return board?{layers:board.layers,groups:board.groups,size:board.canvas_size}:null;})();
  if(!stack)return false;
  if(!annotation.target_layer_id)return true;
  return stack.layers.some(layer=>layer.id===annotation.target_layer_id);
}
export function orphanedReviewAnnotations(document:IconDocument):ReviewAnnotation[] {
  return (document.annotations??[]).filter(annotation=>!annotationTargetExists(document,annotation));
}

/** Create an artboard or layer anchored comment, with stable IDs and normalized canvas coordinates. */
export function addReviewAnnotation(
  document:IconDocument,
  body:string,
  targetLayerId:string|null=null,
  targetArtboardId:string=document.active_artboard_id,
  now:Date=new Date(),
  makeId:()=>string=()=>crypto.randomUUID(),
):IconDocument {
  const text=body.trim();
  if(!text)throw new Error("Write a comment before adding it.");
  if(text.length>1000)throw new Error("A review comment can contain at most 1000 characters.");
  let x=.5,y=.5;
  const stack=targetArtboardId===document.active_artboard_id
    ? {layers:document.layers,groups:document.groups,size:document.document.canvas_size}
    : (()=>{const board=document.artboards.find(item=>item.id===targetArtboardId);
      return board?{layers:board.layers,groups:board.groups,size:board.canvas_size}:null;})();
  if(!stack)throw new Error("The annotation artboard no longer exists.");
  if(targetLayerId){
    const layer=stack.layers.find(item=>item.id===targetLayerId);
    if(!layer)throw new Error("The selected layer is not on this artboard.");
    const bounds=layerBounds(layer,stack.groups,stack.size);
    if(bounds){
      x=Math.max(0,Math.min(1,(bounds.left+bounds.right)/(2*stack.size)));
      y=Math.max(0,Math.min(1,(bounds.top+bounds.bottom)/(2*stack.size)));
    }
  }
  const next=structuredClone(document);
  const existing=next.annotations??[];
  if(existing.length>=2000)throw new Error("A document can contain at most 2000 review annotations.");
  const id=makeId();
  if(existing.some(annotation=>annotation.id===id))throw new Error("Review annotation IDs must be unique.");
  const created=now.toISOString();
  const annotation:ReviewAnnotation={
    id,body:text,target_artboard_id:targetArtboardId,target_layer_id:targetLayerId,
    x,y,created_at:created,updated_at:created,resolved:false,
  };
  next.annotations=[...(next.annotations??[]),annotation];
  return next;
}
export function setReviewAnnotationResolved(
  document:IconDocument,id:string,resolved:boolean,now:Date=new Date(),
):IconDocument {
  const next=structuredClone(document);
  const annotation=next.annotations?.find(item=>item.id===id);
  if(!annotation)throw new Error("The review comment no longer exists.");
  annotation.resolved=resolved;
  annotation.updated_at=now.toISOString();
  return next;
}
export function reattachReviewAnnotation(
  document:IconDocument,
  id:string,
  targetLayerId:string|null,
  now:Date=new Date(),
  targetArtboardId?:string,
):IconDocument {
  const next=structuredClone(document);
  const annotation=next.annotations?.find(item=>item.id===id);
  if(!annotation)throw new Error("The review comment no longer exists.");
  const artboardId=targetArtboardId??annotation.target_artboard_id;
  const stack=artboardId===next.active_artboard_id
    ? {layers:next.layers,groups:next.groups,size:next.document.canvas_size}
    : (()=>{const board=next.artboards.find(item=>item.id===artboardId);
      return board?{layers:board.layers,groups:board.groups,size:board.canvas_size}:null;})();
  if(!stack)throw new Error("Choose an existing artboard for this comment.");
  annotation.target_artboard_id=artboardId;
  if(targetLayerId){
    const layer=stack.layers.find(item=>item.id===targetLayerId);
    if(!layer)throw new Error("Choose a layer from the annotation artboard.");
    const bounds=layerBounds(layer,stack.groups,stack.size);
    if(bounds){
      annotation.x=Math.max(0,Math.min(1,(bounds.left+bounds.right)/(2*stack.size)));
      annotation.y=Math.max(0,Math.min(1,(bounds.top+bounds.bottom)/(2*stack.size)));
    }
  }else{
    annotation.x=.5;annotation.y=.5;
  }
  annotation.target_layer_id=targetLayerId;
  annotation.updated_at=now.toISOString();
  return next;
}
export function deleteReviewAnnotation(document:IconDocument,id:string):IconDocument {
  const next=structuredClone(document);
  next.annotations=(next.annotations??[]).filter(item=>item.id!==id);
  return next;
}
