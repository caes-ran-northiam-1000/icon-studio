import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { countDocumentChanges, diffDocumentLayers, restoreLayerFromSnapshot } from "./document-diff";

const group=(id:string,layerIds:string[])=>({
  id,name:"Group",visible:true,locked:false,opacity:.8,
  transform:{rotation:15,scale:1.2,offset_x:.1,offset_y:-.1},layer_ids:layerIds,
});

describe("stable-ID document comparison",()=>{
  it("separates added, removed and modified layers",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    current.layers[0]!.name="Updated background";
    current.layers.push(createLayer("Added","circle"));
    previous.layers.push(createLayer("Removed","star"));
    const diff=diffDocumentLayers(current,previous);
    expect(diff.modified.map(item=>item.name)).toEqual(["Updated background"]);
    expect(diff.added.map(item=>item.name)).toEqual(["Added"]);
    expect(diff.removed.map(item=>item.name)).toEqual(["Removed"]);
    expect(countDocumentChanges(diff)).toBe(3);
  });
  it("treats an unchanged stable ID as unchanged and does not mutate either version",()=>{
    const current=starterDocument(),previous=structuredClone(current);
    const currentBefore=structuredClone(current),previousBefore=structuredClone(previous);
    expect(countDocumentChanges(diffDocumentLayers(current,previous))).toBe(0);
    expect(current).toEqual(currentBefore);expect(previous).toEqual(previousBefore);
  });
});

describe("selective layer snapshot restoration",()=>{
  it("restores a modified layer without overwriting unrelated current layers",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    previous.layers[0]!.name="Original";
    current.layers[0]!.name="Changed";
    const extra=createLayer("Unrelated","star");current.layers.push(extra);
    const restored=restoreLayerFromSnapshot(current,previous,current.layers[0]!.id);
    expect(restored.layers[0]!.name).toBe("Original");
    expect(restored.layers[1]).toEqual(extra);
    expect(restored.selected).toBe(0);
  });
  it("removes a layer added after the snapshot and preserves remaining selection",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    const extra=createLayer("Temporary","circle");current.layers.push(extra);current.selected=1;
    const restored=restoreLayerFromSnapshot(current,previous,extra.id);
    expect(restored.layers.map(layer=>layer.id)).toEqual(previous.layers.map(layer=>layer.id));
    expect(restored.selected).toBe(0);
  });
  it("reintroduces a removed snapshot layer in its old order and group",()=>{
    const previous=starterDocument(),first=createLayer("First","circle"),second=createLayer("Second","star");
    first.group_id="group-a";second.group_id="group-a";
    previous.layers.push(first,second);previous.groups.push(group("group-a",[first.id,second.id]));
    const current=structuredClone(previous);
    current.layers=current.layers.filter(layer=>layer.id!==first.id);
    current.groups[0]!.layer_ids=[second.id];
    const restored=restoreLayerFromSnapshot(current,previous,first.id);
    expect(restored.layers.map(layer=>layer.id)).toEqual(previous.layers.map(layer=>layer.id));
    expect(restored.groups[0]!.layer_ids).toEqual([first.id,second.id]);
    expect(restored.groups[0]!.transform).toEqual(current.groups[0]!.transform);
  });
  it("moves a layer back to its snapshot group without dropping unrelated members",()=>{
    const previous=starterDocument(),a=createLayer("A","circle"),b=createLayer("B","star");
    a.group_id="old";b.group_id="new";
    previous.layers.push(a,b);
    previous.groups.push(group("old",[a.id]),group("new",[b.id]));
    const current=structuredClone(previous);
    current.layers.find(layer=>layer.id===a.id)!.group_id="new";
    current.groups.find(item=>item.id==="old")!.layer_ids=[];
    current.groups=current.groups.filter(item=>item.id!=="old");
    current.groups.find(item=>item.id==="new")!.layer_ids=[a.id,b.id];
    const restored=restoreLayerFromSnapshot(current,previous,a.id);
    expect(restored.layers.find(layer=>layer.id===a.id)!.group_id).toBe("old");
    expect(restored.groups.find(item=>item.id==="old")!.layer_ids).toEqual([a.id]);
    expect(restored.groups.find(item=>item.id==="new")!.layer_ids).toEqual([b.id]);
  });
});
