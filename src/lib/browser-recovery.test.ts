import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { starterDocument } from "../contracts";
import { clearBrowserRecovery,loadBrowserRecovery,saveBrowserRecovery } from "./browser-recovery";

class MemoryStorage {
  private values=new Map<string,string>();
  getItem(key:string){return this.values.get(key)??null;}
  setItem(key:string,value:string){this.values.set(key,String(value));}
  removeItem(key:string){this.values.delete(key);}
  clear(){this.values.clear();}
}
describe("browser recovery fallback",()=>{
  beforeEach(()=>{
    vi.stubGlobal("indexedDB",undefined);
    vi.stubGlobal("localStorage",new MemoryStorage());
  });
  afterEach(()=>vi.unstubAllGlobals());
  it("saves a versioned snapshot and returns an isolated document",async()=>{
    const document=starterDocument();
    await saveBrowserRecovery(document,new Date("2026-12-31T00:00:00.000Z"));
    const snapshot=await loadBrowserRecovery();
    expect(snapshot?.version).toBe(1);
    expect(snapshot?.savedAt).toBe("2026-12-31T00:00:00.000Z");
    expect(snapshot?.document).toEqual(document);
    snapshot!.document.document.name="Changed copy";
    expect(document.document.name).toBe("New Icon");
  });
  it("clears the recovery record explicitly",async()=>{
    await saveBrowserRecovery(starterDocument());
    expect(await loadBrowserRecovery()).not.toBeNull();
    await clearBrowserRecovery();
    expect(await loadBrowserRecovery()).toBeNull();
  });
  it("ignores malformed local recovery data",async()=>{
    localStorage.setItem("northpole:browser-recovery","{broken");
    expect(await loadBrowserRecovery()).toBeNull();
  });
});
