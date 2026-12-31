import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { deleteExportHistory,fingerprintDocument,listExportHistory,recordExportHistory } from "./export-history";
class MemoryStorage {
  private values=new Map<string,string>();
  getItem(key:string){return this.values.get(key)??null;}
  setItem(key:string,value:string){this.values.set(key,String(value));}
  removeItem(key:string){this.values.delete(key);}
  clear(){this.values.clear();}
}
const entry=(projectId="project-a")=>({
  projectId,documentName:"Launch icon",documentFingerprint:"sha256:012345",status:"completed" as const,
  recipeName:"Web launch",profileId:"web",baseName:"launch-icon",formats:["svg","png"] as Array<"svg"|"png">,
  sizes:[128,192,512],allArtboards:true,useArtboardSize:false,conflict:"rename" as const,
  outputLocation:"Downloads",outputs:["launch-icons.zip"],skipped:[],failures:[],
});
describe("export history",()=>{
  beforeEach(()=>vi.stubGlobal("localStorage",new MemoryStorage()));
  afterEach(()=>vi.unstubAllGlobals());
  it("persists settings, output results and document fingerprint per project",()=>{
    recordExportHistory(entry());
    recordExportHistory(entry("project-b"));
    const rows=listExportHistory("project-a");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.outputs).toEqual(["launch-icons.zip"]);
    expect(rows[0]?.documentFingerprint).toBe("sha256:012345");
    expect(rows[0]?.snapshotAvailable).toBe(false);
  });
  it("deletes one entry without disturbing other projects",()=>{
    const rows=recordExportHistory(entry());
    recordExportHistory(entry("project-b"));
    expect(deleteExportHistory(rows[0]!.id)).toHaveLength(1);
    expect(listExportHistory("project-a")).toEqual([]);
    expect(listExportHistory("project-b")).toHaveLength(1);
  });
  it("bounds history to the newest one hundred entries",()=>{
    for(let i=0;i<105;i++)recordExportHistory({...entry(),baseName:"icon-"+i});
    expect(listExportHistory()).toHaveLength(100);
    expect(listExportHistory()[0]?.baseName).toBe("icon-104");
  });
  it("creates a stable content fingerprint and changes it when document content changes",async()=>{
    const first={name:"Icon",layers:[{id:"layer-1",visible:true}]};
    const reordered={layers:[{visible:true,id:"layer-1"}],name:"Icon"};
    expect(await fingerprintDocument(first)).toBe(await fingerprintDocument(reordered));
    expect(await fingerprintDocument(first)).not.toBe(await fingerprintDocument({...first,name:"Different"}));
  });
});
