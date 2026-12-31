import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { captureLayerClipboard, pasteLayerClipboard, removeClipboardLayers } from "./layer-clipboard";
describe("multi-layer clipboard",()=>{
  it("copies and pastes multiple layers with fresh identities",()=>{
    const doc=starterDocument();doc.layers.push(createLayer("Circle","circle"),createLayer("Star","star"));
    const payload=captureLayerClipboard(doc,[doc.layers[0].id,doc.layers[2].id],doc.layers[2].id);
    let n=0;const result=pasteLayerClipboard(doc,payload,()=> "new-"+(++n));
    expect(result.document.layers).toHaveLength(5);expect(result.selectedIds).toEqual(["new-1","new-2"]);
    expect(result.document.layers.slice(-2).map(layer=>layer.name)).toEqual(["Background copy","Star copy"]);
    expect(new Set(result.document.layers.map(layer=>layer.id)).size).toBe(5);
  });
  it("preserves group membership and transforms",()=>{
    const doc=starterDocument(),second=createLayer("Accent","circle"),groupId="group-1";
    doc.layers.push(second);doc.layers[0].group_id=groupId;second.group_id=groupId;
    doc.groups.push({id:groupId,name:"Mark",visible:true,locked:false,opacity:.8,transform:{rotation:12,scale:1.2,offset_x:.1,offset_y:-.1},layer_ids:[doc.layers[0].id,second.id]});
    const payload=captureLayerClipboard(doc,[doc.layers[0].id],doc.layers[0].id);
    expect(payload.layers).toHaveLength(2);
    let n=0;const result=pasteLayerClipboard(doc,payload,()=> "fresh-"+(++n));
    expect(result.document.groups[1].id).toBe("fresh-3");expect(result.document.groups[1].layer_ids).toEqual(["fresh-1","fresh-2"]);
    expect(result.document.layers.slice(-2).every(layer=>layer.group_id==="fresh-3")).toBe(true);
    expect(result.document.groups[1].transform).toEqual(doc.groups[0].transform);
  });
  it("rejects partial group selections",()=>{
    const doc=starterDocument(),second=createLayer("Accent","circle"),third=createLayer("Other","star"),groupId="group-1";
    doc.layers.push(second,third);doc.layers[0].group_id=groupId;second.group_id=groupId;
    doc.groups.push({id:groupId,name:"Mark",visible:true,locked:false,opacity:1,transform:{rotation:0,scale:1,offset_x:0,offset_y:0},layer_ids:[doc.layers[0].id,second.id]});
    expect(()=>captureLayerClipboard(doc,[second.id,third.id],second.id)).toThrow(/every member/);
  });
  it("cuts all selected layers",()=>{
    const doc=starterDocument();doc.layers.push(createLayer("Accent","circle"),createLayer("Top","star"));
    const payload=captureLayerClipboard(doc,[doc.layers[0].id,doc.layers[1].id],doc.layers[1].id);
    const cut=removeClipboardLayers(doc,payload);expect(cut.layers.map(layer=>layer.name)).toEqual(["Top"]);expect(cut.selected).toBe(0);
  });
  it("refuses locked cuts and enforces the layer limit",()=>{
    const doc=starterDocument();doc.layers[0].locked=true;
    const payload=captureLayerClipboard(doc,[doc.layers[0].id],doc.layers[0].id);
    expect(()=>removeClipboardLayers(doc,payload)).toThrow(/Unlock/);
    const full=starterDocument();full.layers=Array.from({length:200},(_,i)=>createLayer("Layer "+i));
    expect(()=>pasteLayerClipboard(full,payload)).toThrow(/at most 200/);
  });
});
