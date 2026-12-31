import { describe, expect, it } from "vitest";
import {
  bezierNodeMode, moveBezierHandle, formatBezierPath, formatPolygonPath, insertBezierNode, insertBezierNodeAt, insertPathNode,
  parseBezierPath, parsePolygonPath, reverseBezierPath, setBezierNodeMode,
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
    expect(insertBezierNode(Array.from({length:512},(_,i)=>({
      x:i,y:i,inHandle:{x:i,y:i},outHandle:{x:i,y:i},
    })),false)).toHaveLength(512);
  });

  it("rejects malformed, relative, unsupported and unsafe path input", () => {
    expect(parseBezierPath("M 1 1 c 2 2 3 3 4 4")).toBeNull();
    expect(parseBezierPath("m 1 1 L 3 3")).toBeNull();
    expect(parseBezierPath("M 1 1 A 2 2 0 0 1 4 4")).toBeNull();
    expect(parseBezierPath('M 1 1 C 2 2 3 3 4 4" onload="x')).toBeNull();
    expect(parseBezierPath("M 1 1 L NaN 4")).toBeNull();
  });
});

describe("advanced node operations",()=>{
  it("splits a selected middle segment instead of always splitting the last segment",()=>{
    const parsed=parseBezierPath("M 0 0 L 30 0 L 60 0 L 90 0")!;
    const split=insertBezierNodeAt(parsed.nodes,false,0);
    expect(split).toHaveLength(5);
    expect(split[1].x).toBeCloseTo(15);
    expect(split[1].y).toBeCloseTo(0);
    expect(split[2].x).toBe(30);
  });

  it("supports corner, smooth and symmetric node behavior",()=>{
    const nodes=parseBezierPath("M 0 0 C 10 0 20 10 30 10 C 40 10 50 20 60 20")!.nodes;
    const corner=setBezierNodeMode(nodes,1,"corner");
    expect(corner[1].inHandle).toEqual({x:30,y:10});
    expect(corner[1].outHandle).toEqual({x:30,y:10});
    const symmetric=setBezierNodeMode(nodes,1,"symmetric");
    expect(bezierNodeMode(symmetric[1])).toBe("symmetric");
    const smooth=setBezierNodeMode(nodes,1,"smooth");
    expect(["smooth","symmetric"]).toContain(bezierNodeMode(smooth[1]));
  });

  it("reverses curves by exchanging in/out handles and retaining the same node geometry",()=>{
    const parsed=parseBezierPath("M 0 0 C 10 0 20 10 30 10 C 40 10 50 20 60 20")!;
    const reversed=reverseBezierPath(parsed.nodes);
    expect(reversed[0].x).toBe(60);
    expect(reversed[0].outHandle).toEqual(parsed.nodes[2]?.inHandle);
    expect(reversed[1].inHandle).toEqual(parsed.nodes[1]?.outHandle);
    const roundTrip=reverseBezierPath(reversed);
    expect(roundTrip).toEqual(parsed.nodes);
  });
});

describe("mode-aware Bézier handle editing",()=>{
  it("keeps corner handles independent",()=>{
    const nodes=parseBezierPath("M 0 0 C 10 0 20 10 30 10")!.nodes;
    const moved=moveBezierHandle(nodes,1,"in",{x:25,y:16});
    expect(moved[1]!.inHandle).toEqual({x:25,y:16});
    expect(moved[1]!.outHandle).toEqual(nodes[1]!.outHandle);
  });
  it("keeps smooth handles collinear and preserves the opposite length",()=>{
    const nodes=parseBezierPath("M 0 0 C 15 0 20 10 30 10 C 34 10 50 20 60 20")!.nodes;
    const smooth=setBezierNodeMode(nodes,1,"smooth");
    const oldOpposite=Math.hypot(smooth[1]!.x-smooth[1]!.inHandle.x,smooth[1]!.y-smooth[1]!.inHandle.y);
    const moved=moveBezierHandle(smooth,1,"out",{x:34,y:18});
    const incoming={x:moved[1]!.x-moved[1]!.inHandle.x,y:moved[1]!.y-moved[1]!.inHandle.y};
    const outgoing={x:moved[1]!.outHandle.x-moved[1]!.x,y:moved[1]!.outHandle.y-moved[1]!.y};
    expect(Math.abs(incoming.x*outgoing.y-incoming.y*outgoing.x)).toBeCloseTo(0,5);
    expect(Math.hypot(incoming.x,incoming.y)).toBeCloseTo(oldOpposite,5);
  });
  it("mirrors symmetric handles at equal lengths",()=>{
    const nodes=parseBezierPath("M 0 0 C 10 0 20 10 30 10 C 40 10 50 20 60 20")!.nodes;
    const symmetric=setBezierNodeMode(nodes,1,"symmetric");
    const moved=moveBezierHandle(symmetric,1,"in",{x:26,y:18});
    const first=Math.hypot(moved[1]!.x-moved[1]!.inHandle.x,moved[1]!.y-moved[1]!.inHandle.y);
    const second=Math.hypot(moved[1]!.outHandle.x-moved[1]!.x,moved[1]!.outHandle.y-moved[1]!.y);
    expect(first).toBeCloseTo(second,5);
    expect(moved[1]!.outHandle).toEqual({x:34,y:2});
  });
});
