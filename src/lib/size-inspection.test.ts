import { describe, expect, it } from "vitest";
import { starterDocument } from "../contracts";
import { OPTICAL_INSPECTION_SIZES, renderPreviewAtSize } from "./size-inspection";
describe("size-specific optical inspection",()=>{
  it("renders each preview at its requested intrinsic dimensions",()=>{
    const doc=starterDocument();
    for(const size of OPTICAL_INSPECTION_SIZES){
      const svg=renderPreviewAtSize(doc,size);
      expect(svg).toContain('width="'+size+'" height="'+size+'"');
      expect(svg).toContain('viewBox="0 0 512 512"');
    }
  });
  it("does not change the source document",()=>{
    const doc=starterDocument(),before=structuredClone(doc);
    renderPreviewAtSize(doc,32);
    expect(doc).toEqual(before);
  });
  it("rejects unsupported dimensions",()=>{
    expect(()=>renderPreviewAtSize(starterDocument(),17)).toThrow(/supported/);
  });
});
