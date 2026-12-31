import { zipSync, strToU8 } from "fflate";
import type { IconDocument } from "../contracts";
import { allBoards } from "./icon-family";
import { localPreview } from "./preview";
import { svgToPng } from "./browser-files";

export function boardDocument(doc:IconDocument,id:string):IconDocument {
  const board=allBoards(doc).find(b=>b.id===id);
  if(!board) throw new Error("Artboard not found.");
  return {...structuredClone(doc),document:{...doc.document,canvas_size:board.canvas_size,background:board.background},
    active_artboard_id:board.id,active_artboard_name:board.name,layers:structuredClone(board.layers),
    groups:structuredClone(board.groups),selected:board.selected,artboards:[],family:undefined};
}
export class ExportCancelledError extends Error {
  constructor(){super("Export cancelled.");this.name="ExportCancelledError";}
}
function throwIfExportAborted(signal?:AbortSignal):void {
  if(signal?.aborted)throw new ExportCancelledError();
}
export async function exportBrowserBundle(doc:IconDocument,formats:string[],sizes:number[],all:boolean,
  progress:(done:number,total:number)=>void,useArtboardSize=false,baseName?:string,signal?:AbortSignal):Promise<Blob> {
  if(formats.some(f=>f!=="svg" && f!=="png")) throw new Error("ICO and ICNS require the desktop app.");
  throwIfExportAborted(signal);
  const boards=all?allBoards(doc):[allBoards(doc)[0]], files:Record<string,Uint8Array>={};
  const total=boards.length*(Number(formats.includes("svg"))+Number(formats.includes("png"))*(useArtboardSize?1:sizes.length));
  let done=0;
  const stem=(s:string)=>s.replace(/[^a-zA-Z0-9_-]+/g,"_") || "icon";
  for(const [index,board] of boards.entries()) {
    throwIfExportAborted(signal);
    const svg=localPreview(boardDocument(doc,board.id));
    const name=stem(baseName||doc.document.name)+(all?`_${index+1}_${stem(board.name)}`:"");
    if(formats.includes("svg")) {files[`${name}.svg`]=strToU8(svg);progress(++done,total);throwIfExportAborted(signal);}
    if(formats.includes("png")) for(const size of (useArtboardSize?[board.canvas_size]:sizes)){
      throwIfExportAborted(signal);
      const blob=await svgToPng(svg,size);
      throwIfExportAborted(signal);
      files[`${name}_${size}.png`]=new Uint8Array(await blob.arrayBuffer());
      progress(++done,total);
      throwIfExportAborted(signal);
    }
  }
  throwIfExportAborted(signal);
  files["EXPORT_MANIFEST.json"]=strToU8(JSON.stringify({format:"icon-studio-export-manifest",version:1,
    generated_at:new Date().toISOString(),document:doc.document.name,base_name:baseName||doc.document.name,formats,sizes,use_artboard_size:useArtboardSize,all_artboards:all,files:Object.keys(files)},null,2));
  throwIfExportAborted(signal);
  const bytes=zipSync(files,{level:0});
  return new Blob([new Uint8Array(bytes)],{type:"application/zip"});
}
