import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLayer } from "../contracts";
import { deleteComponent, listComponents, saveComponent } from "./studio-storage";

class MemoryStorage {
  private values=new Map<string,string>();
  getItem(key:string){return this.values.get(key)??null;}
  setItem(key:string,value:string){this.values.set(key,String(value));}
  removeItem(key:string){this.values.delete(key);}
  clear(){this.values.clear();}
}

describe("browser reusable-component storage",()=>{
  beforeEach(()=>{vi.stubGlobal("localStorage",new MemoryStorage());});
  afterEach(()=>{vi.unstubAllGlobals();});
  it("saves, lists and deletes a component without desktop commands",async()=>{
    const saved=await saveComponent("Saved",[createLayer("Saved")],null);
    expect(await listComponents()).toHaveLength(1);
    expect(await deleteComponent(saved.id)).toBe(true);
    expect(await listComponents()).toEqual([]);
  });
  it("returns false when the component does not exist",async()=>{
    expect(await deleteComponent("missing")).toBe(false);
  });
});