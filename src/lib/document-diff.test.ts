import { describe, expect, it } from "vitest";
import { createLayer, starterDocument } from "../contracts";
import { countDocumentChanges, diffDocumentLayers } from "./document-diff";

describe("stable-ID document comparison",()=>{
  it("separates added, removed and modified layers",()=>{
    const previous=starterDocument(),current=structuredClone(previous);
    current.layers[0]!.name="Updated background";
    current.layers.push(createLayer("Added","circle"));
    previous.layers.push(createLayer("Removed","star"));
    const diff=diffDocumentLayers(current,previous);
    expect(diff.modified.map(item=>item.name)).toEqual(["Updated background"]);
    expect(diff.added.map(item=>item.name)).toEqual(["Added"]);
    expect(diff.removed.map(item=>item.name)).toEqual(["Removed"]);
    expect(countDocumentChanges(diff)).toBe(3);
  });
  it("treats an unchanged stable ID as unchanged and does not mutate either version",()=>{
    const current=starterDocument(),previous=structuredClone(current);
    const currentBefore=structuredClone(current),previousBefore=structuredClone(previous);
    expect(countDocumentChanges(diffDocumentLayers(current,previous))).toBe(0);
    expect(current).toEqual(currentBefore);expect(previous).toEqual(previousBefore);
  });
});
