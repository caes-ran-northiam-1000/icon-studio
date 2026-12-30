import { describe, expect, it } from "vitest";
import {
  formatBezierPath, formatPolygonPath, insertBezierNode, insertPathNode,
  parseBezierPath, parsePolygonPath,
} from "./path-editor";

describe("polygon compatibility helpers", () => {
  it("parses absolute move/line commands and preserves closure", () => {
    expect(parsePolygonPath("M 72 72 L 440 72 L 256 440 Z")).toEqual({
      points: [{x:72,y:72},{x:440,y:72},{x:256,y:440}], closed: true,
    });
  });

  it("keeps the legacy polygon parser intentionally strict", () => {
    expect(parsePolygonPath("M 10 10 C 20 20 30 30 40 40 Z")).toBeNull();
    expect(parsePolygonPath("m 10 10 l 20 20")).toBeNull();
    expect(parsePolygonPath('M 10 10 L 20 20" onload="alert(1)')).toBeNull();
  });

  it("formats updated nodes without losing open/closed state", () => {
    expect(formatPolygonPath([{x:1,y:2},{x:3,y:4},{x:5,y:6}], false)).toBe("M 1 2 L 3 4 L 5 6");
  });

  it("inserts a midpoint into the final segment of an open polygon", () => {
    const points=[{x:0,y:0},{x:10,y:0},{x:10,y:10}];
    expect(insertPathNode(points,false)).toEqual([
      {x:0,y:0},{x:10,y:0},{x:10,y:5},{x:10,y:10},
    ]);
  });

  it("caps the legacy polygon node count", () => {
    expect(insertPathNode(Array.from({length:32},(_,i)=>({x:i,y:i})))).toHaveLength(32);
  });
});

describe("Bezier path editing", () => {
  it("parses polygonal paths into cubic segments without changing their geometry", () => {
    const parsed=parseBezierPath("M 0 0 L 30 0 L 30 30 Z");
    expect(parsed?.closed).toBe(true);
    expect(parsed?.nodes).toHaveLength(3);
    expect(parsed?.nodes[0].outHandle).toEqual({x:10,y:0});
    expect(parsed?.nodes[1].inHandle).toEqual({x:20,y:0});
    expect(formatBezierPath(parsed!.nodes,parsed!.closed)).toContain("C 10 0 20 0 30 0");
  });

  it("parses and round-trips cubic SVG path data", () => {
    const source="M 10 10 C 20 0 40 0 50 10 C 60 20 80 20 90 10";
    const parsed=parseBezierPath(source);
    expect(parsed).not.toBeNull();
    expect(parsed?.nodes[0].outHandle).toEqual({x:20,y:0});
    expect(parsed?.nodes[1].inHandle).toEqual({x:40,y:0});
    const reparsed=parseBezierPath(formatBezierPath(parsed!.nodes,parsed!.closed));
    expect(reparsed?.nodes).toEqual(parsed?.nodes);
  });

  it("splits the final cubic segment with De Casteljau and preserves the original end points", () => {
    const source="M 0 0 C 0 30 30 30 30 0";
    const parsed=parseBezierPath(source)!;
    const split=insertBezierNode(parsed.nodes,false);
    expect(split).toHaveLength(3);
    expect(split[0].outHandle).toEqual({x:0,y:15});
    expect(split[2].inHandle).toEqual({x:30,y:15});
    expect(split[1].x).toBeCloseTo(15);
    expect(split[1].y).toBeCloseTo(22.5);
  });

  it("round-trips a closed curve without adding duplicate endpoint nodes", () => {
    const parsed=parseBezierPath("M 0 0 C 10 0 20 0 30 0 C 30 10 0 10 0 0 Z")!;
    const once=formatBezierPath(parsed.nodes,parsed.closed);
    const reparsed=parseBezierPath(once)!;
    expect(reparsed.nodes).toHaveLength(parsed.nodes.length);
    expect(reparsed.closed).toBe(true);
    expect(formatBezierPath(reparsed.nodes,reparsed.closed)).toBe(once);
  });

  it("splits a closed path's closing segment and enforces node limits", () => {
    const parsed=parseBezierPath("M 0 0 L 30 0 L 30 30 Z")!;
    const split=insertBezierNode(parsed.nodes,true);
    expect(split).toHaveLength(4);
    expect(split[3].x).toBeCloseTo(15);
    expect(split[3].y).toBeCloseTo(15);
    expect(insertBezierNode(Array.from({length:32},(_,i)=>({
      x:i,y:i,inHandle:{x:i,y:i},outHandle:{x:i,y:i},
    })),false)).toHaveLength(32);
  });

  it("rejects malformed, relative, unsupported and unsafe path input", () => {
    expect(parseBezierPath("M 1 1 c 2 2 3 3 4 4")).toBeNull();
    expect(parseBezierPath("m 1 1 L 3 3")).toBeNull();
    expect(parseBezierPath("M 1 1 A 2 2 0 0 1 4 4")).toBeNull();
    expect(parseBezierPath('M 1 1 C 2 2 3 3 4 4" onload="x')).toBeNull();
    expect(parseBezierPath("M 1 1 L NaN 4")).toBeNull();
  });
});
