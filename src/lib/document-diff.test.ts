import { describe, expect, it } from "vitest";
import { createLayer,starterDocument } from "../contracts";
import { countDocumentChanges,diffDocumentLayers,restoreArtboardFromSnapshot,restoreDocumentFields,restoreGroupFromSnapshot,restoreLayerFromSnapshot } from "./document-diff";
const group=(id:string,layerIds:string[])=>({id,name:"Group",visible:true,locked:false,opacity:.8,
  transform:{rotation:15,scale:1.2,offset_x:.1,offset_y:-.1},layer_ids:layerIds});
describe("document-level stable-ID comparison",()=>{
  it("finds layer metadata, group, artboard and document field differences",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    current.layers[0]!.name="Updated background";
    current.document.author="New author";
    const layer=createLayer("Added");current.layers.push(layer);
    previous.layers.push(createLayer("Removed"));
    const board={id:"board-a",name:"Store icon",canvas_size:128,background:null,selected:null,layers:[],groups:[]};
    current.artboards.push(board);
    current.groups.push(group("group-a",[current.layers[0]!.id]));
    const diff=diffDocumentLayers(current,previous);
    expect(diff.modified[0]?.fields?.map(field=>field.path)).toContain("name");
    expect(diff.documentFields.some(field=>field.path==="document.author")).toBe(true);
    expect(diff.groups.added).toHaveLength(1);expect(diff.artboards.added).toHaveLength(1);
    expect(countDocumentChanges(diff)).toBe(6);
  });
  it("detects stable-ID modifications independent of object key order",()=>{
    const current=starterDocument(),previous=structuredClone(current);
    current.layers[0]=Object.fromEntries(Object.entries(current.layers[0]!).reverse()) as typeof current.layers[number];
    expect(countDocumentChanges(diffDocumentLayers(current,previous))).toBe(0);
  });
});
describe("selective snapshot restoration",()=>{
  it("restores one modified layer without overwriting unrelated layers",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    previous.layers[0]!.name="Original";current.layers[0]!.name="Changed";
    const extra=createLayer("Unrelated","star");current.layers.push(extra);
    const restored=restoreLayerFromSnapshot(current,previous,current.layers[0]!.id);
    expect(restored.layers[0]!.name).toBe("Original");expect(restored.layers[1]).toEqual(extra);expect(restored.selected).toBe(0);
  });
  it("removes layers added after a snapshot",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    const extra=createLayer("Temporary","circle");current.layers.push(extra);current.selected=1;
    const restored=restoreLayerFromSnapshot(current,previous,extra.id);
    expect(restored.layers.map(layer=>layer.id)).toEqual(previous.layers.map(layer=>layer.id));expect(restored.selected).toBe(0);
  });
  it("restores a removed layer in its old order and repairs group membership",()=>{
    const previous=starterDocument(),first=createLayer("First","circle"),second=createLayer("Second","star");
    first.group_id="group-a";second.group_id="group-a";previous.layers.push(first,second);previous.groups.push(group("group-a",[first.id,second.id]));
    const current=structuredClone(previous);current.layers=current.layers.filter(layer=>layer.id!==first.id);current.groups[0]!.layer_ids=[second.id];
    const restored=restoreLayerFromSnapshot(current,previous,first.id);
    expect(restored.layers.map(layer=>layer.id)).toEqual(previous.layers.map(layer=>layer.id));
    expect(restored.groups[0]!.layer_ids).toEqual([first.id,second.id]);
  });
  it("restores group transforms and memberships without replacing other groups",()=>{
    const previous=starterDocument(),first=createLayer("member A"),second=createLayer("member B");
    first.group_id="g";second.group_id="g";previous.layers.push(first,second);
    previous.groups.push(group("g",[first.id,second.id]));
    const current=structuredClone(previous);current.groups[0]!.transform.rotation=90;
    const restored=restoreGroupFromSnapshot(current,previous,"g");
    expect(restored.groups[0]!.transform.rotation).toBe(15);
    expect(restored.groups[0]!.layer_ids).toEqual([first.id,second.id]);
  });
  it("restores artboards by stable ID",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    previous.artboards.push({id:"a",name:"A",canvas_size:128,background:null,selected:null,layers:[],groups:[]});
    const restored=restoreArtboardFromSnapshot(current,previous,"a");
    expect(restored.artboards[0]!.id).toBe("a");
  });
  it("restores selected document fields while keeping identity and timestamp current",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    previous.document.author="Old";previous.document.name="Old name";current.document.author="New";current.document.name="New name";
    const restored=restoreDocumentFields(current,previous,["document.author","document.name"]);
    expect(restored.document.author).toBe("Old");expect(restored.document.name).toBe("Old name");
    expect(restored.document.id).toBe(current.document.id);
  });
  it("detaches a singleton group when restoring a layer moves a member away",()=>{
    const previous=starterDocument(),one=createLayer("One"),two=createLayer("Two"),other=createLayer("Other");
    one.group_id="group-a";two.group_id="group-a";previous.layers.push(one,two,other);
    previous.groups.push(group("group-a",[one.id,two.id]));
    const current=structuredClone(previous);
    current.layers.find(layer=>layer.id===one.id)!.group_id=null;
    current.layers.find(layer=>layer.id===two.id)!.group_id=null;
    current.groups=[];
    const restored=restoreLayerFromSnapshot(current,previous,one.id);
    expect(restored.groups).toHaveLength(0);
    expect(restored.layers.find(layer=>layer.id===one.id)!.group_id).toBeNull();
    expect(restored.layers.find(layer=>layer.id===two.id)!.group_id).toBeNull();
  });

  it("removes broken family references when an artboard is removed",()=>{
    const current=starterDocument();
    current.artboards.push({id:"family-master",name:"Master",canvas_size:512,background:null,selected:null,layers:[],groups:[]});
    current.family={master_id:"family-master",variants:[{board_id:"family-master",size:128,style:"original",overrides:[]}]};
    const previous=structuredClone(current);previous.artboards=[];
    const restored=restoreArtboardFromSnapshot(current,previous,"family-master");
    expect(restored.family).toBeUndefined();
  });

  it("compares shared color styles by stable ID and fields",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    previous.color_styles=[{id:"style-primary",name:"Primary",kind:"fill",color:"#112233"}];
    current.color_styles=[{id:"style-primary",name:"Brand primary",kind:"fill",color:"#112233"}];
    const diff=diffDocumentLayers(current,previous);
    expect(diff.colorStyles.modified).toHaveLength(1);
    expect(diff.colorStyles.modified[0]?.fields?.map(field=>field.path)).toContain("name");
  });

});
