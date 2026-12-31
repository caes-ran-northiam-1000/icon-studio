import {describe,expect,it} from "vitest";
import {simulateColorVision,simulateSvgColorVision} from "./color-accessibility";
describe("color vision review simulations",()=>{
  it("leaves source colors untouched in normal mode",()=>{
    expect(simulateColorVision("#E23A21","normal")).toBe("#E23A21");
    expect(simulateSvgColorVision('<path fill="#E23A21"/>',"normal")).toBe('<path fill="#E23A21"/>');
  });
  it("produces distinct red/green/blue deficiency previews",()=>{
    const values=["protanopia","deuteranopia","tritanopia"].map(mode=>simulateColorVision("#E23A21",mode as "protanopia"|"deuteranopia"|"tritanopia"));
    expect(new Set(values).size).toBe(3);expect(values.every(value=>/^#[0-9a-f]{6}$/i.test(value))).toBe(true);
  });
  it("preserves alpha and desaturates for monochromacy",()=>{
    expect(simulateColorVision("#FF000080","achromatopsia")).toMatch(/^#[0-9a-f]{6}80$/i);
    const gray=simulateColorVision("#123456","achromatopsia");
    expect(gray.slice(1,3)).toBe(gray.slice(3,5));expect(gray.slice(3,5)).toBe(gray.slice(5,7));
  });
  it("recolors SVG fill, stroke and gradient colors without touching IDs",()=>{
    const svg='<svg><defs><linearGradient id="grad-a"><stop stop-color="#ff0000"/></linearGradient></defs><path id="layer-a" fill="#00ff00" stroke="#0000ff"/></svg>';
    const changed=simulateSvgColorVision(svg,"deuteranopia");
    expect(changed).not.toContain('stop-color="#ff0000"');expect(changed).not.toContain('fill="#00ff00"');
    expect(changed).not.toContain('stroke="#0000ff"');expect(changed).toContain('id="grad-a"');expect(changed).toContain('id="layer-a"');
  });
});
