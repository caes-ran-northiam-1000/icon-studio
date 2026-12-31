import {describe,expect,it} from "vitest";
import {createLayer,starterDocument} from "../contracts";
import {mergeDocuments} from "./document-merge";
describe("stable-ID three-way document merge",()=>{
  it("combines independent edits from the local and incoming revisions",()=>{
    const base=starterDocument(),local=structuredClone(base),incoming=structuredClone(base);
    local.layers[0]!.name="Local name";incoming.layers[0]!.base.fill.color="#00FF00";
    local.document.author="Local author";incoming.document.name="Incoming title";
    const merged=mergeDocuments(base,local,incoming);
    expect(merged.unresolved).toBe(0);
    expect(merged.document.layers[0]!.name).toBe("Local name");
    expect(merged.document.layers[0]!.base.fill.color).toBe("#00FF00");
    expect(merged.document.document.author).toBe("Local author");
    expect(merged.document.document.name).toBe("Incoming title");
  });
  it("reports same-field edits and requires an explicit incoming/local resolution",()=>{
    const base=starterDocument(),local=structuredClone(base),incoming=structuredClone(base);
    local.layers[0]!.name="Local";incoming.layers[0]!.name="Incoming";
    const unresolved=mergeDocuments(base,local,incoming);
    expect(unresolved.unresolved).toBe(1);
    const conflict=unresolved.conflicts[0]!;
    const resolved=mergeDocuments(base,local,incoming,{[conflict.id]:"incoming"});
    expect(resolved.unresolved).toBe(0);expect(resolved.document.layers[0]!.name).toBe("Incoming");
  });
  it("surfaces delete-versus-modify conflicts instead of silently deleting work",()=>{
    const base=starterDocument(),local=structuredClone(base),incoming=structuredClone(base);
    local.layers=[];local.selected=null;incoming.layers[0]!.name="Changed";
    const result=mergeDocuments(base,local,incoming);
    expect(result.unresolved).toBe(1);expect(result.conflicts[0]?.entity).toBe("layer");
  });
  it("keeps additions from both sides and repairs invalid group membership",()=>{
    const base=starterDocument(),local=structuredClone(base),incoming=structuredClone(base);
    const a=createLayer("Local addition"),b=createLayer("Incoming addition");
    local.layers.push(a);incoming.layers.push(b);
    const result=mergeDocuments(base,local,incoming);
    expect(result.document.layers.some(layer=>layer.id===a.id)).toBe(true);
    expect(result.document.layers.some(layer=>layer.id===b.id)).toBe(true);
    expect(result.document.groups).toHaveLength(0);
  });
  it("merges independent edits inside the same artboard stack",()=>{
    const base=starterDocument();
    base.artboards.push({id:"board-a",name:"Board A",canvas_size:128,background:null,selected:0,layers:[createLayer("Board layer")],groups:[]});
    const local=structuredClone(base),incoming=structuredClone(base);
    local.artboards[0]!.layers[0]!.name="Local layer";
    incoming.artboards[0]!.layers[0]!.base.fill.color="#FF00FF";
    const result=mergeDocuments(base,local,incoming);
    expect(result.unresolved).toBe(0);
    expect(result.document.artboards[0]!.layers[0]!.name).toBe("Local layer");
    expect(result.document.artboards[0]!.layers[0]!.base.fill.color).toBe("#FF00FF");
  });
  it("surfaces deletion of an artboard against edits to that artboard",()=>{
    const base=starterDocument();
    base.artboards.push({id:"board-a",name:"Board A",canvas_size:128,background:null,selected:null,layers:[],groups:[]});
    const local=structuredClone(base),incoming=structuredClone(base);
    local.artboards=[];incoming.artboards[0]!.name="Edited board";
    const result=mergeDocuments(base,local,incoming);
    expect(result.unresolved).toBe(1);
    expect(result.conflicts[0]?.entity).toBe("artboard");
    const conflict=result.conflicts[0]!;
    const resolved=mergeDocuments(base,local,incoming,{[conflict.id]:"incoming"});
    expect(resolved.document.artboards[0]!.name).toBe("Edited board");
  });
  it("preserves a one-sided artboard deletion when the other side is unchanged",()=>{
    const base=starterDocument();
    base.artboards.push({id:"board-a",name:"Board A",canvas_size:128,background:null,selected:null,layers:[],groups:[]});
    const local=structuredClone(base),incoming=structuredClone(base);local.artboards=[];
    const result=mergeDocuments(base,local,incoming);
    expect(result.unresolved).toBe(0);expect(result.document.artboards).toHaveLength(0);
  });

  it("merges independent shared style edits and detaches links to deleted styles",()=>{
    const base=starterDocument(),layer=base.layers[0]!;
    base.color_styles=[{id:"style-a",name:"Primary",kind:"fill",color:"#123456"}];
    layer.fill_style_id="style-a";
    const local=structuredClone(base),incoming=structuredClone(base);
    local.color_styles![0]!.name="Brand primary";
    incoming.color_styles![0]!.color="#ABCDEF";
    const merged=mergeDocuments(base,local,incoming);
    expect(merged.unresolved).toBe(0);
    expect(merged.document.color_styles![0]!.name).toBe("Brand primary");
    expect(merged.document.color_styles![0]!.color).toBe("#ABCDEF");
    const deletion=structuredClone(base);deletion.color_styles=[];
    const deleted=mergeDocuments(base,deletion,base);
    expect(deleted.document.color_styles).toEqual([]);
    expect(deleted.document.layers[0]!.fill_style_id).toBeNull();
  });

});
