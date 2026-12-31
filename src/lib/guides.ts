import type { CanvasGuide, IconDocument } from "../contracts";

export interface GuideBounds { left:number;right:number;top:number;bottom:number }
export interface GuideSnapResult {
  deltaX:number;
  deltaY:number;
  snappedX:boolean;
  snappedY:boolean;
  guideX?:string;
  guideY?:string;
}
export function addCanvasGuide(document:IconDocument,axis:CanvasGuide["axis"],position=.5,makeId:()=>string=()=>crypto.randomUUID()):IconDocument {
  const next=structuredClone(document);
  const guides=next.guides??(next.guides=[]);
  if(guides.length>=100)throw new Error("A document can contain at most 100 guides.");
  const safe=Math.max(0,Math.min(1,Number.isFinite(position)?position:.5));
  guides.push({id:makeId(),axis,position:safe,locked:false});
  return next;
}
export function moveCanvasGuide(document:IconDocument,id:string,position:number):IconDocument {
  if(!Number.isFinite(position))throw new Error("Guide position must be a finite number.");
  const next=structuredClone(document),guide=next.guides?.find(item=>item.id===id);
  if(!guide)throw new Error("Guide no longer exists.");
  if(guide.locked)throw new Error("Unlock this guide before moving it.");
  guide.position=Math.max(0,Math.min(1,position));
  return next;
}
export function setCanvasGuideLocked(document:IconDocument,id:string,locked:boolean):IconDocument {
  const next=structuredClone(document),guide=next.guides?.find(item=>item.id===id);
  if(!guide)throw new Error("Guide no longer exists.");
  guide.locked=locked;
  return next;
}
export function removeCanvasGuide(document:IconDocument,id:string):IconDocument {
  const next=structuredClone(document);
  next.guides=(next.guides??[]).filter(guide=>guide.id!==id);
  return next;
}
/** Snap the translated object bounds to the closest guide edge or center. */
export function snapBoundsToGuides(
  bounds:GuideBounds,guides:CanvasGuide[],deltaX:number,deltaY:number,size:number,thresholdPx:number,
):GuideSnapResult {
  let result:GuideSnapResult={deltaX,deltaY,snappedX:false,snappedY:false};
  const candidatesX=[
    {point:(bounds.left+bounds.right)/2,label:"center"},
    {point:bounds.left,label:"left"},
    {point:bounds.right,label:"right"},
  ];
  const candidatesY=[
    {point:(bounds.top+bounds.bottom)/2,label:"center"},
    {point:bounds.top,label:"top"},
    {point:bounds.bottom,label:"bottom"},
  ];
  let bestX=Math.max(0,thresholdPx),bestY=Math.max(0,thresholdPx);
  for(const guide of guides){
    if(guide.locked||!Number.isFinite(guide.position))continue;
    if(guide.axis==="vertical"){
      const target=guide.position*size;
      for(const item of candidatesX){
        const distance=Math.abs(item.point+deltaX*size-target);
        if(distance<=bestX){bestX=distance;result.deltaX=(target-item.point)/size;result.snappedX=true;result.guideX=guide.id;}
      }
    }else{
      const target=guide.position*size;
      for(const item of candidatesY){
        const distance=Math.abs(item.point+deltaY*size-target);
        if(distance<=bestY){bestY=distance;result.deltaY=(target-item.point)/size;result.snappedY=true;result.guideY=guide.id;}
      }
    }
  }
  return result;
}
