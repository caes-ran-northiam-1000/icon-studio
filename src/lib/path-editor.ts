export interface PathNode { x: number; y: number }
export interface EditablePolygonPath { points: PathNode[]; closed: boolean }

const TOKEN_PATTERN = /[MLZ]|[+-]?(?:\d*\.?)\d+(?:[eE][+-]?\d+)?/g;

export function parsePolygonPath(source: string): EditablePolygonPath | null {
  if (!source || source.length > 8192) return null;
  const tokens = source.match(TOKEN_PATTERN) ?? [];
  if (source.replace(TOKEN_PATTERN, "").replace(/[\s,]/g, "").length !== 0) return null;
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