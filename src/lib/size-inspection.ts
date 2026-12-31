import type { IconDocument } from "../contracts";
import { localPreview } from "./preview";

const ALLOWED_SIZES=new Set([16,20,24,29,32,40,48,58,60,64,72,76,80,87,96,120,128,144,152,167,180,192,256,512,1024]);
/** Render the unchanged vector scene at a real target pixel size without mutating document dimensions. */
export function renderPreviewAtSize(document:IconDocument,size:number):string {
  if(!ALLOWED_SIZES.has(size))throw new Error("Choose a supported optical inspection size.");
  const source=localPreview(document);
  return source.replace(/(<svg\b[^>]*\bwidth=")\d+(" height=")\d+(")/,(_,start,middle,end)=>start+size+middle+size+end);
}
export const OPTICAL_INSPECTION_SIZES=[16,20,24,32,48,64,128,256] as const;
