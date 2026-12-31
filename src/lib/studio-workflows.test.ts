import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { combineGeometry, geometryPath, layerBounds, layerGeometry } from "./vector-geometry";
import { createFamily, syncFamily } from "./icon-family";
import { refreshLinkedComponents } from "./studio-storage";
import { exportBrowserBundle } from "./studio-export";
import { unzipSync, strFromU8 } from "fflate";
import { localPreview } from "./preview";

describe("studio vector workflow",()=>{
  it("combines shapes and preserves holes in the resulting path",()=>{
    const outer=createLayer("Outer","square"),inner=createLayer("Inner","square");
    outer.base.padding.amount=0;inner.base.padding.amount=.25;
    const result=combineGeometry("difference",[layerGeometry(outer,512),layerGeometry(inner,512)]);
    expect(result[0]).toHaveLength(2);
    const doc=starterDocument();doc.layers[0].base.shape="path";doc.layers[0].base.custom_path=geometryPath(result);
    expect(localPreview(doc)).toContain('<path d="M');
    expect(localPreview(doc)).toContain('fill-rule="evenodd"');
  });
  it("accounts for layer transforms",()=>{
    const layer=createLayer("Square","square");layer.base.padding.amount=0;
    layer.effects.transform.offset_x=.5;
    expect(geometryPath(layerGeometry(layer,100))).toContain("150");
  });
});
describe("group-aware canvas bounds",()=>{
  it("includes both layer and group offsets in the resulting bounds",()=>{
    const doc=starterDocument(),layer=createLayer("Rect","path");
    layer.base.padding.amount=0;
    layer.base.custom_path="M 0 0 L 20 0 L 20 40 L 0 40 Z";
    layer.effects.transform.offset_x=.1;layer.group_id="g";
    doc.groups=[{id:"g",name:"Group",visible:true,locked:false,opacity:1,
      transform:{rotation:0,scale:1,offset_x:.5,offset_y:.2},layer_ids:[layer.id]}];
    expect(layerBounds(layer,doc.groups,100)).toEqual({left:60,right:80,top:20,bottom:60});
  });
  it("accounts for group rotation around the canvas center",()=>{
    const layer=createLayer("Rect","path");
    layer.base.padding.amount=0;
    layer.base.custom_path="M 0 0 L 20 0 L 20 40 L 0 40 Z";
    layer.group_id="g";
    const groups=[{id:"g",name:"Group",visible:true,locked:false,opacity:1,
      transform:{rotation:90,scale:1,offset_x:0,offset_y:0},layer_ids:[layer.id]}];
    const bounds=layerBounds(layer,groups,100)!;
    expect(bounds.left).toBeCloseTo(60);
    expect(bounds.right).toBeCloseTo(100);
    expect(bounds.top).toBeCloseTo(0);
    expect(bounds.bottom).toBeCloseTo(20);
  });
});

describe("family workflow",()=>{
  it("syncs master edits while preserving marked layer overrides",()=>{
    const doc=createFamily(starterDocument(),[24,48],["original"]);
    expect(doc.artboards).toHaveLength(2);
    const variant=doc.family!.variants[0];
    doc.artboards[0].layers[0].base.fill.color="#123456";
    variant.overrides=[doc.artboards[0].layers[0].id];
    doc.layers[0].name="Master changed";
    const synced=syncFamily(doc);
    expect(synced.artboards[0].layers[0].base.fill.color).toBe("#123456");
    expect(synced.artboards[1].layers[0].name).toBe("Master changed");
    expect(synced.artboards[1].canvas_size).toBe(48);
  });
  it("rejects oversized families",()=>{
    expect(()=>createFamily(starterDocument(),Array.from({length:25},(_,i)=>i+16),["original"])).toThrow();
  });
});
describe("linked components",()=>{
  it("updates appearance while keeping instance placement",()=>{
    const doc=starterDocument(), source=createLayer("Source","circle");
    doc.layers[0].component_id="component";doc.layers[0].component_layer_id=source.id;
    doc.layers[0].effects.transform.offset_x=.4;
    const updated=refreshLinkedComponents(doc,[{id:"component",name:"Circle",layers:[source],group:null,created_at:"",modified_at:""}]);
    expect(updated.layers[0].base.shape).toBe("circle");
    expect(updated.layers[0].effects.transform.offset_x).toBe(.4);
    expect(updated.layers[0].id).toBe(doc.layers[0].id);
  });
});
describe("delivery workflow",()=>{
  it("exports SVGs and a manifest for each artboard",async()=>{
    const doc=createFamily(starterDocument(),[24],["original"]);
    const progress:number[]=[];
    const blob=await exportBrowserBundle(doc,["svg"],[24],true,done=>progress.push(done));
    const files=unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files).filter(f=>f.endsWith(".svg"))).toHaveLength(2);
    expect(JSON.parse(strFromU8(files["EXPORT_MANIFEST.json"])).all_artboards).toBe(true);
    expect(progress).toEqual([1,2]);
  });
});
