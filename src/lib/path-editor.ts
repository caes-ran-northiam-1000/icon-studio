export interface PathNode { x: number; y: number }
export interface EditablePolygonPath { points: PathNode[]; closed: boolean }
export interface BezierNode extends PathNode {
  inHandle: PathNode;
  outHandle: PathNode;
}
export interface EditableBezierPath { nodes: BezierNode[]; closed: boolean }

const TOKEN_PATTERN = /[MLZ]|[+-]?(?:\d*\.?)\d+(?:[eE][+-]?\d+)?/g;

export function parsePolygonPath(source: string): EditablePolygonPath | null {
  if (!source || source.length > 8192) return null;
  const tokens = source.match(new RegExp(TOKEN_PATTERN.source, "g")) ?? [];
  if (source.replace(new RegExp(TOKEN_PATTERN.source, "g"), "").replace(/[\s,]/g, "").length !== 0) return null;
  if (tokens.length < 5 || tokens[0] !== "M") return null;
  let index = 1;
  const readPoint = (): PathNode | null => {
    const xToken = tokens[index++], yToken = tokens[index++];
    if (!xToken || !yToken || /[MLZ]/.test(xToken) || /[MLZ]/.test(yToken)) return null;
    const x = Number(xToken), y = Number(yToken);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  };
  const first = readPoint();
  if (!first) return null;
  const points = [first];
  let closed = false;
  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === "Z") { closed = true; if (index !== tokens.length) return null; break; }
    if (command !== "L") return null;
    const point = readPoint();
    if (!point) return null;
    points.push(point);
    if (points.length > 32) return null;
  }
  return points.length >= 2 ? { points, closed } : null;
}

export function formatPolygonPath(points: PathNode[], closed = true): string {
  if (points.length < 2 || points.length > 32 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new Error("Polygon paths require 2–32 finite points.");
  }
  const pair = (point: PathNode) => `${Number(point.x.toFixed(2))} ${Number(point.y.toFixed(2))}`;
  return `M ${pair(points[0])}${points.slice(1).map(point => ` L ${pair(point)}`).join("")}${closed ? " Z" : ""}`;
}

export function insertPathNode(points: PathNode[], closed = true): PathNode[] {
  if (points.length < 2 || points.length >= 32) return points;
  const next = points.map(point => ({ ...point }));
  const endIndex = next.length - 1;
  const start = closed ? next[endIndex] : next[endIndex - 1];
  const end = closed ? next[0] : next[endIndex];
  const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  if (closed) next.push(midpoint);
  else next.splice(endIndex, 0, midpoint);
  return next;
}

const numberToken = /^[+-]?(?:\d*\.?)\d+(?:[eE][+-]?\d+)?$/;
const bezierTokens = /[MCLZ]|[+-]?(?:\d*\.?)\d+(?:[eE][+-]?\d+)?/g;
const point = (x: number, y: number): PathNode => ({ x, y });
const nodeAt = (p: PathNode): BezierNode => ({
  x: p.x, y: p.y, inHandle: point(p.x, p.y), outHandle: point(p.x, p.y),
});
const lerp = (a: PathNode, b: PathNode, t: number): PathNode => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
});

export function parseBezierPath(source: string): EditableBezierPath | null {
  if (!source || source.length > 8192) return null;
  const tokens = source.match(new RegExp(bezierTokens.source, "g")) ?? [];
  if (source.replace(new RegExp(bezierTokens.source, "g"), "").replace(/[\s,]/g, "").length !== 0) return null;
  if (tokens.length < 5 || tokens[0] !== "M") return null;

  let cursor = 1;
  const readNumber = (): number | null => {
    const token = tokens[cursor++];
    if (!token || !numberToken.test(token)) return null;
    const value = Number(token);
    return Number.isFinite(value) ? value : null;
  };
  const readPoint = (): PathNode | null => {
    const x = readNumber(), y = readNumber();
    return x === null || y === null ? null : point(x, y);
  };

  const first = readPoint();
  if (!first) return null;
  const nodes = [nodeAt(first)];
  let closed = false;

  while (cursor < tokens.length) {
    const command = tokens[cursor++];
    if (command === "Z") {
      if (cursor !== tokens.length) return null;
      const firstNode = nodes[0];
      const lastNode = nodes[nodes.length - 1];
      // formatBezierPath writes the closing cubic explicitly before Z. Fold
      // that repeated endpoint back into the first anchor on subsequent edits.
      if (nodes.length > 2 && firstNode && lastNode &&
          firstNode.x === lastNode.x && firstNode.y === lastNode.y) {
        firstNode.inHandle = { ...lastNode.inHandle };
        nodes.pop();
      }
      closed = true;
      break;
    }
    const start = nodes[nodes.length - 1];
    if (!start) return null;
    if (command === "L") {
      const end = readPoint();
      if (!end) return null;
      start.outHandle = lerp(start, end, 1 / 3);
      const next = nodeAt(end);
      next.inHandle = lerp(start, end, 2 / 3);
      nodes.push(next);
    } else if (command === "C") {
      const firstControl = readPoint();
      const secondControl = readPoint();
      const end = readPoint();
      if (!firstControl || !secondControl || !end) return null;
      start.outHandle = firstControl;
      const next = nodeAt(end);
      next.inHandle = secondControl;
      nodes.push(next);
    } else {
      return null;
    }
    if (nodes.length > 512) return null;
  }
  return nodes.length >= 2 ? { nodes, closed } : null;
}

export function formatBezierPath(nodes: BezierNode[], closed = false): string {
  if (nodes.length < 2 || nodes.length > 512) {
    throw new Error("Bezier paths require 2–512 nodes.");
  }
  const finite = (p: PathNode) => Number.isFinite(p.x) && Number.isFinite(p.y);
  if (nodes.some(node => !finite(node) || !finite(node.inHandle) || !finite(node.outHandle))) {
    throw new Error("Bezier paths require finite anchors and handles.");
  }
  const pair = (p: PathNode) => `${Number(p.x.toFixed(2))} ${Number(p.y.toFixed(2))}`;
  const commands: string[] = [`M ${pair(nodes[0])}`];
  const segment = (from: BezierNode, to: BezierNode, closing = false) => {
    let control1 = from.outHandle, control2 = to.inHandle;
    if (closing && control1.x === from.x && control1.y === from.y &&
        control2.x === to.x && control2.y === to.y) {
      control1 = lerp(from, to, 1 / 3);
      control2 = lerp(from, to, 2 / 3);
    }
    commands.push(`C ${pair(control1)} ${pair(control2)} ${pair(to)}`);
  };
  for (let index = 1; index < nodes.length; index++) segment(nodes[index - 1], nodes[index]);
  if (closed) {
    segment(nodes[nodes.length - 1], nodes[0], true);
    commands.push("Z");
  }
  return commands.join(" ");
}

/** Split a chosen cubic segment at t=0.5 using De Casteljau.
 * For a closed path, segmentIndex === nodes.length - 1 denotes the closing edge.
 * Omitting the index keeps the legacy behavior of splitting the final segment.
 */
export function insertBezierNodeAt(nodes: BezierNode[], closed = false, segmentIndex = closed ? nodes.length - 1 : nodes.length - 2): BezierNode[] {
  if (nodes.length < 2 || nodes.length >= 512) return nodes;
  const lastSegment = closed ? nodes.length - 1 : nodes.length - 2;
  if (!Number.isInteger(segmentIndex) || segmentIndex < 0 || segmentIndex > lastSegment) return nodes;
  const next = nodes.map(node => ({
    ...node, inHandle: { ...node.inHandle }, outHandle: { ...node.outHandle },
  }));
  const startIndex = segmentIndex;
  const endIndex = (segmentIndex + 1) % next.length;
  const start = next[startIndex], end = next[endIndex];
  if (!start || !end) return nodes;
  const p0 = point(start.x, start.y);
  const p1 = start.outHandle;
  const p2 = end.inHandle;
  const p3 = point(end.x, end.y);
  const q0 = lerp(p0, p1, 0.5);
  const q1 = lerp(p1, p2, 0.5);
  const q2 = lerp(p2, p3, 0.5);
  const r0 = lerp(q0, q1, 0.5);
  const r1 = lerp(q1, q2, 0.5);
  const midpoint = lerp(r0, r1, 0.5);

  start.outHandle = q0;
  end.inHandle = q2;
  const inserted: BezierNode = { ...midpoint, inHandle: r0, outHandle: r1 };
  if (closed && segmentIndex === nodes.length - 1) next.push(inserted);
  else next.splice(endIndex, 0, inserted);
  return next;
}

export function insertBezierNode(nodes: BezierNode[], closed = false): BezierNode[] {
  return insertBezierNodeAt(nodes, closed);
}

export type BezierNodeMode = "corner" | "smooth" | "symmetric";

/** Move one Bézier handle while honoring its node mode. */
export function moveBezierHandle(
  nodes:BezierNode[],index:number,handle:"in"|"out",position:PathNode,
):BezierNode[] {
  const current=nodes[index];
  if(!current||!Number.isFinite(position.x)||!Number.isFinite(position.y))return nodes;
  const next=nodes.map(node=>({...node,inHandle:{...node.inHandle},outHandle:{...node.outHandle}}));
  const node=next[index]!;
  const mode=bezierNodeMode(current);
  const active=handle==="in"?"inHandle":"outHandle";
  const opposite=handle==="in"?"outHandle":"inHandle";
  const oppositeLength=Math.hypot(current.x-current[opposite].x,current.y-current[opposite].y);
  node[active]={x:position.x,y:position.y};
  if(mode==="symmetric"){
    node[opposite]={x:2*node.x-position.x,y:2*node.y-position.y};
  }else if(mode==="smooth"){
    const dx=position.x-node.x,dy=position.y-node.y,length=Math.hypot(dx,dy);
    if(length>1e-8)node[opposite]={x:node.x-dx/length*oppositeLength,y:node.y-dy/length*oppositeLength};
  }
  return next;
}

/** Apply a node mode without introducing persisted schema fields. */
export function setBezierNodeMode(nodes: BezierNode[], index: number, mode: BezierNodeMode): BezierNode[] {
  const node = nodes[index];
  if (!node) return nodes;
  const next = nodes.map(item => ({
    ...item, inHandle: { ...item.inHandle }, outHandle: { ...item.outHandle },
  }));
  const target = next[index]!;
  if (mode === "corner") {
    target.inHandle = point(target.x, target.y);
    target.outHandle = point(target.x, target.y);
    return next;
  }

  const incomingLength = Math.hypot(target.x - target.inHandle.x, target.y - target.inHandle.y);
  const outgoingLength = Math.hypot(target.outHandle.x - target.x, target.outHandle.y - target.y);
  let dx = target.outHandle.x - target.x;
  let dy = target.outHandle.y - target.y;
  let length = Math.hypot(dx, dy);
  if (length < 1e-8) {
    dx = target.x - target.inHandle.x;
    dy = target.y - target.inHandle.y;
    length = Math.hypot(dx, dy);
  }
  if (length < 1e-8) return next;
  const ux = dx / length, uy = dy / length;
  const outLength = mode === "symmetric" ? (incomingLength + outgoingLength) / 2 : outgoingLength || incomingLength;
  const inLength = mode === "symmetric" ? outLength : incomingLength;
  target.outHandle = point(target.x + ux * outLength, target.y + uy * outLength);
  target.inHandle = point(target.x - ux * inLength, target.y - uy * inLength);
  return next;
}

/** Reverse a path while preserving the exact cubic control points. */
export function reverseBezierPath(nodes: BezierNode[]): BezierNode[] {
  return [...nodes].reverse().map(node => ({
    x: node.x, y: node.y,
    inHandle: { ...node.outHandle },
    outHandle: { ...node.inHandle },
  }));
}

export function bezierNodeMode(node: BezierNode, tolerance = 0.02): BezierNodeMode {
  const ix = node.x - node.inHandle.x, iy = node.y - node.inHandle.y;
  const ox = node.outHandle.x - node.x, oy = node.outHandle.y - node.y;
  const il = Math.hypot(ix, iy), ol = Math.hypot(ox, oy);
  if (il < 1e-8 || ol < 1e-8) return "corner";
  const cross = Math.abs(ix * oy - iy * ox) / (il * ol);
  // Incoming and outgoing forward tangents point in the same direction
  // at a smooth join (the handle vectors themselves lie on opposite sides).
  if (cross > tolerance || ix * ox + iy * oy < 0) return "corner";
  return Math.abs(il - ol) <= tolerance * Math.max(1, il, ol) ? "symmetric" : "smooth";
}

export function splitSubpaths(path:string):string[] {
  return path.trim().split(/(?=M)/).map(p=>p.trim()).filter(Boolean);
}
export function replaceSubpath(path:string,index:number,replacement:string):string {
  const parts=splitSubpaths(path);
  if(index<0||index>=parts.length) return path;
  parts[index]=replacement;
  return parts.join(" ");
}
