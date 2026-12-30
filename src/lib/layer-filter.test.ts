import { describe, expect, it } from "vitest";
import { createLayer } from "../contracts";
import type { Group } from "../contracts";
import { filterLayers } from "./layer-filter";

describe("filterLayers", () => {
  it("returns stable original indices when the query is empty", () => {
    const layers = [createLayer("Background"), createLayer("Foreground")];
    expect(filterLayers(layers, [], "  ")).toEqual([
      { layer: layers[0], index: 0 },
      { layer: layers[1], index: 1 },
    ]);
  });

  it("searches layer names and shape names case-insensitively", () => {
    const layers = [createLayer("Main Badge", "badge"), createLayer("Backdrop", "squircle")];
    expect(filterLayers(layers, [], "BADGE").map((item) => item.index)).toEqual([0]);
    expect(filterLayers(layers, [], "back squircle").map((item) => item.index)).toEqual([1]);
  });

  it("searches text and imported asset metadata", () => {
    const headline = createLayer("Copy", "none");
    headline.overlay.kind = "text";
    headline.overlay.text = "Create something brilliant";
    const artwork = createLayer("Artwork");
    artwork.overlay.kind = "file";
    artwork.overlay.file_path = "user/brand-mark.svg";
    expect(filterLayers([headline, artwork], [], "something brilliant").map((item) => item.index)).toEqual([0]);
    expect(filterLayers([headline, artwork], [], "brand mark").map((item) => item.index)).toEqual([1]);
  });

  it("searches group names while preserving layer selection indices", () => {
    const layers = [createLayer("Circle"), createLayer("Star")];
    layers.forEach((layer) => { layer.group_id = "group-a"; });
    const groups: Group[] = [{
      id: "group-a", name: "Navigation controls", visible: true, locked: false,
      opacity: 1, transform: { rotation: 0, scale: 1, offset_x: 0, offset_y: 0 },
      layer_ids: layers.map((layer) => layer.id),
    }];
    expect(filterLayers(layers, groups, "navigation").map((item) => item.index)).toEqual([0, 1]);
  });
});
