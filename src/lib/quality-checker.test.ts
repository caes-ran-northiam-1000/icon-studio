import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { checkIconQuality, contrastRatio, normalizeQualityOptions, DEFAULT_QUALITY_OPTIONS } from "./quality-checker";

describe("quality checker",()=>{
  it("calculates contrast ratios from hex colors",()=>{
    expect(contrastRatio("#000000","#FFFFFF")).toBeCloseTo(21,4);
    expect(contrastRatio("#777777","#FFFFFF")).toBeCloseTo(4.48,1);
    expect(contrastRatio("bad","white")).toBeNull();
  });
  it("reports off-canvas art and tiny vector details without modifying the input",()=>{
    const doc=starterDocument();
    const off=createLayer("Off canvas","path");
    off.base.padding.amount=0;
    off.base.custom_path="M 500 500 L 520 500 L 520 520 L 500 520 Z";
    const tiny=createLayer("Tiny","path");
    tiny.base.padding.amount=0;
    tiny.base.custom_path="M 20 20 L 25 20 L 25 22 L 20 22 Z";
    doc.layers=[off,tiny];
    const before=structuredClone(doc);
    const results=checkIconQuality(doc);
    expect(results.some(item=>item.code==="outside-canvas"&&item.layerId===off.id)).toBe(true);
    expect(results.some(item=>item.code==="tiny-detail"&&item.layerId===tiny.id)).toBe(true);
    expect(doc).toEqual(before);
  });
  it("reports low-contrast fills and unusual stroke weights",()=>{
    const doc=starterDocument();
    const first=createLayer("Soft","circle"),second=createLayer("Bold","square");
    first.base.fill.color="#EEEEEE";first.base.border.width=.01;
    second.base.fill.color="#111111";second.base.border.width=.1;
    doc.layers=[first,second];
    const results=checkIconQuality(doc);
    expect(results.some(item=>item.code==="low-contrast"&&item.layerId===first.id)).toBe(true);
    expect(results.some(item=>item.code==="stroke-outlier"&&item.layerId===first.id)).toBe(true);
  });
  it("skips invisible layers and honors group visibility",()=>{
    const doc=starterDocument(),layer=createLayer("Hidden","path");
    layer.base.padding.amount=0;layer.base.custom_path="M 500 500 L 520 500 L 520 520 Z";
    layer.group_id="g";doc.layers=[layer];
    doc.groups=[{id:"g",name:"Hidden group",visible:false,locked:false,opacity:1,
      transform:{rotation:0,scale:1,offset_x:0,offset_y:0},layer_ids:[layer.id]}];
    expect(checkIconQuality(doc)).toEqual([{id:"empty-layer",code:"empty-layer",severity:"info",title:"No visible artwork",description:"Add or reveal a layer to inspect this icon."}]);
  });
});

describe("quality-check options",()=>{
  it("fills defaults and clamps persisted values to safe supported ranges",()=>{
    expect(normalizeQualityOptions(null)).toEqual(DEFAULT_QUALITY_OPTIONS);
    expect(normalizeQualityOptions({minimumFeatureRatio:99,contrastThreshold:0,boundsTolerance:-3,strokeOutlierRatio:99}))
      .toEqual({minimumFeatureRatio:.2,contrastThreshold:1,boundsTolerance:0,strokeOutlierRatio:5});
  });
  it("ignores non-finite persisted values",()=>{
    expect(normalizeQualityOptions({contrastThreshold:Number.NaN}).contrastThreshold).toBe(DEFAULT_QUALITY_OPTIONS.contrastThreshold);
  });
});
