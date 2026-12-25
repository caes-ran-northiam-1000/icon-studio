import type { Gradient } from "../contracts";

export interface GradientPoint { x: number; y: number }

export function linearGradientEndpoints(
  gradient: Gradient,
  canvasSize: number,
  padding: number,
): { start: GradientPoint; end: GradientPoint } {
  const objectSize = canvasSize * (1 - padding * 2);
  const center = { x: padding * canvasSize + objectSize / 2, y: padding * canvasSize + objectSize / 2 };
  const angle = gradient.angle * Math.PI / 180;
  const dx = Math.cos(angle) * objectSize / 2;
  const dy = Math.sin(angle) * objectSize / 2;
  return { start: { x: center.x - dx, y: center.y - dy }, end: { x: center.x + dx, y: center.y + dy } };
}

export function linearGradientAngleFromHandle(
  handle: "linear-start" | "linear-end",
  point: GradientPoint,
  canvasSize: number,
  padding: number,
): number | null {
  const objectSize = canvasSize * (1 - padding * 2);
  const centerX = padding * canvasSize + objectSize / 2;
  const centerY = centerX;
  const dx = handle === "linear-start" ? centerX - point.x : point.x - centerX;
  const dy = handle === "linear-start" ? centerY - point.y : point.y - centerY;
  if (Math.hypot(dx, dy) < 2) return null;
  return (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
}
