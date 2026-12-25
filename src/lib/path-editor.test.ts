import { describe, expect, it } from "vitest";
import { formatPolygonPath, insertPathNode, parsePolygonPath } from "./path-editor";

describe("polygon path node editor", () => {
  it("parses absolute move/line commands and preserves closure", () => {
    expect(parsePolygonPath("M 72 72 L 440 72 L 256 440 Z")).toEqual({
      points: [{x:72,y:72},{x:440,y:72},{x:256,y:440}], closed: true,
    });
  });

  it("rejects curves, relative commands and unsafe path data for node editing", () => {
    expect(parsePolygonPath("M 10 10 C 20 20 30 30 40 40 Z")).toBeNull();
    expect(parsePolygonPath("m 10 10 l 20 20")).toBeNull();
    expect(parsePolygonPath('M 10 10 L 20 20" onload="alert(1)')).toBeNull();
  });

  it("formats updated nodes without losing open/closed state", () => {
    expect(formatPolygonPath([{x:1,y:2},{x:3,y:4},{x:5,y:6}], false)).toBe("M 1 2 L 3 4 L 5 6");
  });


  it("inserts a midpoint into the final segment of an open path", () => {
    const points=[{x:0,y:0},{x:10,y:0},{x:10,y:10}];
    expect(insertPathNode(points,false)).toEqual([
      {x:0,y:0},{x:10,y:0},{x:10,y:5},{x:10,y:10},
    ]);
  });

  it("inserts a midpoint node and caps the node count", () => {
    const points=[{x:0,y:0},{x:10,y:0},{x:10,y:10}];
    expect(insertPathNode(points)).toHaveLength(4);
    expect(insertPathNode(points).at(-1)).toEqual({x:5,y:5});
    expect(insertPathNode(Array.from({length:32},(_,i)=>({x:i,y:i})))).toHaveLength(32);
  });
});