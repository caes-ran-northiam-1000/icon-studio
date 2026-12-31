import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { deleteExportRecipe,listExportRecipes,normalizeExportRecipe,normalizeExportRecipes,saveExportRecipe } from "./export-recipes";
class MemoryStorage {
  private values=new Map<string,string>();
  getItem(key:string){return this.values.get(key)??null;}
  setItem(key:string,value:string){this.values.set(key,String(value));}
  removeItem(key:string){this.values.delete(key);}
  clear(){this.values.clear();}
}
const recipe=(name="Web bundle")=>({
  name,profileId:"web",baseName:"Brand-icon",formats:["svg","png"] as Array<"svg"|"png">,
  sizes:[128,192,512],allArtboards:true,useArtboardSize:false,conflict:"rename" as const,
});
describe("saved export recipes",()=>{
  beforeEach(()=>vi.stubGlobal("localStorage",new MemoryStorage()));
  afterEach(()=>vi.unstubAllGlobals());
  it("saves, lists, updates by name and deletes recipes",()=>{
    let items=saveExportRecipe(recipe());
    expect(items).toHaveLength(1);
    const id=items[0]!.id;
    items=saveExportRecipe({...recipe(),baseName:"New-name"});
    expect(items).toHaveLength(1);expect(items[0]!.id).toBe(id);expect(items[0]!.baseName).toBe("New-name");
    expect(listExportRecipes()).toHaveLength(1);
    expect(deleteExportRecipe(id)).toEqual([]);
  });
  it("normalizes unsupported values and rejects invalid recipes",()=>{
    expect(normalizeExportRecipe({...recipe(),version:7})).toBeNull();
    const value=normalizeExportRecipe({...recipe(),version:1,profileId:"unknown",formats:["svg","exe"],sizes:[16,17,4096]});
    expect(value?.profileId).toBe("custom");
    expect(value?.formats).toEqual(["svg"]);
    expect(value?.sizes).toEqual([16]);
  });
  it("deduplicates IDs and enforces a bounded stored list",()=>{
    expect(normalizeExportRecipes([{...recipe(),id:"same",version:1},{...recipe("Updated"),id:"same",version:1}])).toHaveLength(1);
    const tooMany=Array.from({length:60},(_,i)=>({...recipe("R"+i),id:"r"+i,version:1,createdAt:"now",updatedAt:"now"}));
    expect(normalizeExportRecipes(tooMany)).toHaveLength(50);
  });
});
