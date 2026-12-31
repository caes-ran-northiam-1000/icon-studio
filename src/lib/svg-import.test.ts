/** @vitest-environment jsdom */
import {describe,expect,it} from "vitest";
import {importSvgDocument,validateSvgSource} from "./svg-import";
describe("editable SVG import",()=>{
  it("converts common geometry and maps the viewBox into the icon canvas",()=>{
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 20 100 50"><rect id="tile" x="10" y="20" width="100" height="50" rx="5" fill="#123456"/><circle cx="60" cy="45" r="8" fill="#ff0000"/></svg>';
    const result=importSvgDocument(svg,"sample.svg");
    expect(result.imported).toBe(2);expect(result.document.layers[0]!.name).toBe("tile");
    expect(result.document.document.canvas_size).toBe(512);expect(result.document.layers[0]!.base.shape).toBe("path");
    expect(result.document.layers[0]!.base.fill.color).toBe("#123456");
  });
  it("imports supported path commands and retains a hidden original asset fallback",()=>{
    const result=importSvgDocument('<svg viewBox="0 0 24 24"><path id="check" d="M 2 12 L 9 19 L 22 2 Z"/></svg>',"mark.svg","browser/mark.svg");
    expect(result.imported).toBe(1);expect(result.document.layers[1]!.visible).toBe(false);
    expect(result.document.layers[1]!.overlay.file_path).toBe("browser/mark.svg");
  });
  it("reports unsupported elements and keeps the source fallback available",()=>{
    const result=importSvgDocument('<svg viewBox="0 0 24 24"><text x="1" y="12">Hello</text><circle cx="12" cy="12" r="8"/></svg>',"text.svg","user/text.svg");
    expect(result.imported).toBe(1);expect(result.unsupported.some(value=>value.includes("text"))).toBe(true);
    expect(result.document.layers.at(-1)?.overlay.file_path).toBe("user/text.svg");
  });
  it("rejects active SVG content, external references and malformed paths",()=>{
    expect(()=>importSvgDocument('<svg><script>alert(1)</script></svg>')).toThrow(/active or unsupported/);
    expect(()=>validateSvgSource('<svg><image href="https://example.com/track.png"/></svg>')).toThrow(/External SVG resource/);
    expect(()=>validateSvgSource('<svg><path onload="alert(1)"/></svg>')).toThrow(/event-handler/);
    const result=importSvgDocument('<svg><path d="M 1 2 Q 3 4 5 6"/></svg>',"curve.svg","user/curve.svg");
    expect(result.imported).toBe(0);expect(result.unsupported.length).toBeGreaterThan(0);
  });
  it("reports unsupported filters and clips rather than silently converting them",()=>{
    const result=importSvgDocument('<svg viewBox="0 0 24 24"><defs><clipPath id="clip"><circle cx="12" cy="12" r="8"/></clipPath><filter id="blur"/></defs><path d="M 1 2 L 3 4 Z" clip-path="url(#clip)" filter="url(#blur)"/></svg>',"shape.svg","user/shape.svg");
    expect(result.unsupported.some(item=>item.toLowerCase().includes("clippath"))).toBe(true);
    expect(result.unsupported.some(item=>item.includes("filter"))).toBe(true);
  });
});
