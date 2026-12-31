import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { localPreview } from "./preview";

describe("localPreview", () => {
  it("renders an SVG preview for the v2 starter document", () => {
    const document = starterDocument();
    const svg = localPreview(document);
    expect(document.version).toBe(2);
    expect(svg).toContain("<svg");
    expect(svg).toContain("linearGradient");
  });

  it("does not render hidden layers", () => {
    const document = starterDocument();
    document.layers[0].visible = false;
    const svg = localPreview(document);
    expect(svg).not.toContain("<polygon");
    expect(svg).not.toContain("<rect");
  });

  it("renders editable custom path data", () => {
    const document = starterDocument();
    document.layers[0].base.shape = "path";
    document.layers[0].base.custom_path = "M 20 20 L 480 20 L 256 480 Z";
    expect(localPreview(document)).toContain("M 20 20 L 480 20 L 256 480 Z");
  });

  it("rejects custom path attribute injection in the preview renderer", () => {
    const document = starterDocument();
    document.layers[0].base.shape = "path";
    document.layers[0].base.custom_path = 'M 20 20" onload="alert(1)';
    const svg = localPreview(document);
    expect(svg).not.toContain("onload");
    expect(svg).not.toContain("alert(1)");
  });

  it("rejects invalid color values before SVG attribute interpolation", () => {
    const document = starterDocument();
    document.layers[0].base.fill.color = '#fff" onload="alert(1)';
    const svg = localPreview(document);
    expect(svg).not.toContain("onload");
    expect(svg).not.toContain("alert(1)");
  });

  it("matches the native renderer's centered linear-gradient geometry", () => {
    const document = starterDocument();
    document.layers[0].base.fill.gradient = {
      kind: "linear", angle: 0, center_x: 0.5, center_y: 0.5, radius: 0.5,
      stops: [{ position: 0, color: "#000000" }, { position: 1, color: "#FFFFFF" }],
    };
    const svg = localPreview(document);
    expect(svg).toContain('x1="0.00%" y1="50.00%" x2="100.00%" y2="50.00%"');
    expect(svg).not.toContain("gradientTransform");
  });

  it("supports radial gradients", () => {
    const document = starterDocument();
    document.layers[0].base.fill.gradient = {
      kind: "radial", angle: 0, center_x: 0.4, center_y: 0.35, radius: 0.7,
      stops: [{ position: 0, color: "#FFFFFF" }, { position: 1, color: "#233B80" }],
    };
    expect(localPreview(document)).toContain("<radialGradient");
  });

  it("escapes text overlay content", () => {
    const document = starterDocument();
    document.layers[0].base.shape = "none";
    document.layers[0].overlay.kind = "text";
    document.layers[0].overlay.text = "<script>alert(1)</script>";
    const svg = localPreview(document);
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toContain("<script>");
  });

  it("renders configured shadow color, opacity and offset", () => {
    const document = starterDocument();
    const shadow = document.layers[0].effects.shadow;
    shadow.enabled = true;
    shadow.color = "#FF0000";
    shadow.opacity = 0.75;
    shadow.offset_x = 0.1;
    shadow.offset_y = -0.05;
    shadow.blur = 0.2;
    const svg = localPreview(document);
    expect(svg).toContain('flood-color="#FF0000"');
    expect(svg).toContain('flood-opacity="0.75"');
    expect(svg).toContain('dx="51.2"');
    expect(svg).toContain('dy="-25.6"');
    expect(svg).toContain('filter="url(#shadow-0)"');
  });

  it("renders grouped layers under a single group transform", () => {
    const document = starterDocument();
    const second = createLayer("Foreground", "circle");
    const groupId = "test-group";
    document.layers[0].group_id = groupId;
    second.group_id = groupId;
    document.layers.push(second);
    document.groups.push({
      id: groupId, name: "Pair", visible: true, locked: false, opacity: 0.4,
      transform: { rotation: 0, scale: 1.2, offset_x: 0.1, offset_y: 0 },
      layer_ids: document.layers.map(layer => layer.id),
    });
    const svg = localPreview(document);
    expect(svg).toContain('opacity="0.4"');
    expect(svg).toContain("scale(1.2)");
  });
});

describe("stroke miter limit rendering",()=>{
  it("emits a bounded miter limit in browser SVG output",()=>{
    const document=starterDocument();
    document.layers[0]!.base.border.width=.02;
    document.layers[0]!.base.border.line_join="miter";
    document.layers[0]!.base.border.miter_limit=8.5;
    expect(localPreview(document)).toContain('stroke-miterlimit="8.5"');
  });
});
