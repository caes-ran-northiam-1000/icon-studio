import { describe, expect, it } from "vitest";
import { linearGradientAngleFromHandle, linearGradientEndpoints } from "./gradient-editor";
import type { Gradient } from "../contracts";

const gradient: Gradient = {
  kind: "linear", angle: 0, center_x: 0.5, center_y: 0.5, radius: 0.5,
  stops: [{ position: 0, color: "#000000" }, { position: 1, color: "#FFFFFF" }],
};

describe("linear gradient editing geometry", () => {
  it("places zero-degree endpoints horizontally around the padded object center", () => {
    const points = linearGradientEndpoints(gradient, 512, 0.1);
    expect(points.start.x).toBeCloseTo(51.2);
    expect(points.end.x).toBeCloseTo(460.8);
    expect(points.start.y).toBeCloseTo(256);
    expect(points.end.y).toBeCloseTo(256);
  });

  it("places ninety-degree endpoints vertically", () => {
    const points = linearGradientEndpoints({ ...gradient, angle: 90 }, 512, 0);
    expect(points.start.x).toBeCloseTo(256);
    expect(points.end.x).toBeCloseTo(256);
    expect(points.start.y).toBeCloseTo(0);
    expect(points.end.y).toBeCloseTo(512);
  });

  it("derives the same angle from either endpoint", () => {
    expect(linearGradientAngleFromHandle("linear-start", { x: 0, y: 256 }, 512, 0)).toBeCloseTo(0);
    expect(linearGradientAngleFromHandle("linear-end", { x: 512, y: 256 }, 512, 0)).toBeCloseTo(0);
    expect(linearGradientAngleFromHandle("linear-end", { x: 256, y: 512 }, 512, 0)).toBeCloseTo(90);
  });

  it("ignores an endpoint dragged into the center singularity", () => {
    expect(linearGradientAngleFromHandle("linear-end", { x: 256, y: 256 }, 512, 0)).toBeNull();
  });
});
