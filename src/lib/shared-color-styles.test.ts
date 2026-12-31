import {describe,expect,it} from "vitest";
import {createLayer,starterDocument} from "../contracts";
import {applySharedColorStyle,createSharedColorStyle,deleteSharedColorStyle,detachChangedColorStyleLinks,unlinkSharedColorStyle,updateSharedColorStyle} from "./shared-color-styles";
describe("project shared color styles",()=>{
  it("creates a style from the selected solid color and links its source layer",()=>{
    const document=starterDocument(),layer=document.layers[0]!;
    layer.base.fill.gradient=null;layer.base.fill.color="#123456";
    const result=createSharedColorStyle(document,layer.id,"fill","Brand primary");
    expect(result.color_styles?.[0]?.color).toBe("#123456");
    expect(result.layers[0]?.fill_style_id).toBe(result.color_styles?.[0]?.id);
    expect(document.layers[0]?.fill_style_id).toBeUndefined();
  });
  it("rejects invalid names, colors, duplicate names and gradient fill styles",()=>{
    const document=starterDocument(),layer=document.layers[0]!;
    layer.base.fill.gradient=null;
    expect(()=>createSharedColorStyle(document,layer.id,"fill"," ")).toThrow(/1–60/);
    expect(()=>createSharedColorStyle(document,layer.id,"fill","A")).not.toThrow();
    const existing=createSharedColorStyle(document,layer.id,"fill","Primary");
    expect(()=>createSharedColorStyle(existing,layer.id,"fill","primary")).toThrow(/already exists/);
    const gradient=structuredClone(document);gradient.layers[0]!.base.fill.gradient={kind:"linear",angle:0,center_x:.5,center_y:.5,radius:.5,stops:[{position:0,color:"#000000"},{position:1,color:"#FFFFFF"}]};
    expect(()=>createSharedColorStyle(gradient,layer.id,"fill","Gradient")).toThrow(/solid fill/);
    expect(()=>updateSharedColorStyle(existing,existing.color_styles![0]!.id,{color:"red"})).toThrow(/#RGB/);
  });
  it("propagates style updates to linked layers on every artboard",()=>{
    const document=starterDocument(),source=document.layers[0]!,other=createLayer("Other");
    source.base.fill.gradient=null;document.layers.push(other);
    const boardLayer=createLayer("Variant");document.artboards.push({id:"board-a",name:"Variant",canvas_size:128,background:null,selected:0,layers:[boardLayer],groups:[]});
    const styled=createSharedColorStyle(document,source.id,"fill","Primary"),styleId=styled.color_styles![0]!.id;
    const linked=applySharedColorStyle(styled,styleId,[other.id,boardLayer.id]);
    const updated=updateSharedColorStyle(linked,styleId,{color:"#AABBCC"});
    expect(updated.layers[0]!.base.fill.color).toBe("#AABBCC");
    expect(updated.layers[1]!.base.fill.color).toBe("#AABBCC");
    expect(updated.artboards[0]!.layers[0]!.base.fill.color).toBe("#AABBCC");
  });
  it("unlinks without changing colors and deletes definitions without losing appearance",()=>{
    const document=starterDocument(),layer=document.layers[0]!;
    const styled=createSharedColorStyle(document,layer.id,"stroke","Outline");
    const id=styled.color_styles![0]!.id;
    const linked=applySharedColorStyle(styled,id,[layer.id]);
    const unlinked=unlinkSharedColorStyle(linked,[layer.id],"stroke");
    expect(unlinked.layers[0]!.base.border.color).toBe(linked.layers[0]!.base.border.color);
    expect(unlinked.layers[0]!.stroke_style_id).toBeNull();
    const deleted=deleteSharedColorStyle(linked,id);
    expect(deleted.color_styles).toEqual([]);
    expect(deleted.layers[0]!.base.border.color).toBe(linked.layers[0]!.base.border.color);
    expect(deleted.layers[0]!.stroke_style_id).toBeNull();
  });
  it("detaches only the directly edited fill or stroke style link",()=>{
    const layer=createLayer("Linked");
    layer.fill_style_id="fill-style";layer.stroke_style_id="stroke-style";
    const previous=structuredClone(layer),edited=structuredClone(layer);
    edited.base.fill.color="#ABCDEF";
    detachChangedColorStyleLinks(previous,edited);
    expect(edited.fill_style_id).toBeNull();
    expect(edited.stroke_style_id).toBe("stroke-style");
    const strokeEdit=structuredClone(layer);
    strokeEdit.base.border.color="#123456";
    detachChangedColorStyleLinks(layer,strokeEdit);
    expect(strokeEdit.fill_style_id).toBe("fill-style");
    expect(strokeEdit.stroke_style_id).toBeNull();
  });

});
