import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { localPreview } from "./preview";

function fixtureDocument(){
  const doc=starterDocument();
  doc.layers[0]!.base.fill.gradient={
    kind:"radial",angle:0,center_x:.4,center_y:.3,radius:.7,
    stops:[{position:0,color:"#FFFFFF"},{position:1,color:"#243B80"}],
  };
  return doc;
}

describe("cross-renderer visual regression fixtures",()=>{
  it("keeps transparent starter surfaces transparent",()=>{
    const doc=fixtureDocument();doc.layers[0]!.visible=false;doc.document.background=null;
    const svg=localPreview(doc);
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).not.toContain("<rect");
  });
  it("retains gradient definitions, stop positions and transformed content",()=>{
    const doc=fixtureDocument();
    doc.layers[0]!.effects.transform.rotation=17;
    const svg=localPreview(doc);
    expect(svg).toContain("<radialGradient");
    expect(svg).toContain('offset="0%"');
    expect(svg).toContain('offset="100%"');
    expect(svg).toContain("rotate(17");
  });
  it("retains compound closed subpaths in the preview output",()=>{
    const doc=starterDocument(),layer=createLayer("Compound","path");
    layer.base.padding.amount=0;
    layer.base.custom_path="M 20 20 L 220 20 L 220 220 L 20 220 Z M 80 80 L 160 80 L 160 160 L 80 160 Z";
    doc.layers=[layer];
    const svg=localPreview(doc);
    expect(svg.match(/<path/g)?.length??0).toBeGreaterThan(0);
    expect(svg).toContain("M 20 20");
    expect(svg).toContain("M 80 80");
  });
  it("keeps text escaping stable across deterministic renders",()=>{
    const doc=starterDocument(),layer=createLayer("Label","none");
    layer.overlay.kind="text";layer.overlay.text="<proof>& text";
    doc.layers=[layer];
    const first=localPreview(doc),second=localPreview(doc);
    expect(first).toBe(second);
    expect(first).toContain("&lt;proof&gt;&amp; text");
    expect(first).not.toContain("<proof>");
  });
});
