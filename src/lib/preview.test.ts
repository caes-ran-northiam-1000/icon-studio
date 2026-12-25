import { describe, expect, it } from "vitest";
import { starterDocument } from "../contracts";
import { localPreview } from "./preview";

describe("localPreview", () => {
  it("renders an SVG preview for the starter document", () => {
    const svg = localPreview(starterDocument());
    expect(svg).toContain("<svg");
    expect(svg).toContain("linearGradient");
  });

  it("does not render hidden layers", () => {
    const document = starterDocument();
    document.layers[0].visible = false;
    const svg = localPreview(document);
    expect(svg).not.toContain("<polygon");
  });
});