import { describe,expect,it } from "vitest";
import { unzipSync,strFromU8 } from "fflate";
import { starterDocument } from "../contracts";
import { ExportCancelledError, exportBrowserBundle } from "./studio-export";

describe("browser export recipe naming",()=>{
  it("uses the configured base filename and records it in the manifest",async()=>{
    const blob=await exportBrowserBundle(starterDocument(),["svg"],[],false,()=>undefined,false,"product-launch");
    const files=unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files)).toContain("product-launch.svg");
    const manifest=JSON.parse(strFromU8(files["EXPORT_MANIFEST.json"]!));
    expect(manifest.base_name).toBe("product-launch");
    expect(manifest.document).toBe("New Icon");
  });
  it("keeps the document name as the default filename when no override is supplied",async()=>{
    const blob=await exportBrowserBundle(starterDocument(),["svg"],[],false,()=>undefined,false);
    const files=unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files)).toContain("New_Icon.svg");
  });
  it("stops before creating a ZIP when cancellation is already requested",async()=>{
    const controller=new AbortController();controller.abort();
    await expect(exportBrowserBundle(starterDocument(),["svg"],[],false,()=>undefined,false,undefined,controller.signal))
      .rejects.toBeInstanceOf(ExportCancelledError);
  });
  it("stops between artboards when a progress callback requests cancellation",async()=>{
    const document=starterDocument();
    document.artboards.push({id:"board-2",name:"Second",canvas_size:512,background:null,selected:0,
      layers:structuredClone(document.layers),groups:[]});
    const controller=new AbortController();
    await expect(exportBrowserBundle(document,["svg"],[],true,()=>controller.abort(),false,"multi-board",controller.signal))
      .rejects.toBeInstanceOf(ExportCancelledError);
  });
});
