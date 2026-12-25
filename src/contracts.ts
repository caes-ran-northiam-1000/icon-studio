export type Shape = "none" | "rounded" | "square" | "circle" | "squircle" | "diamond" | "hexagon" | "star" | "badge";
export type OverlayKind = "none" | "text" | "glyph" | "symbol" | "file";

export interface GradientStop { position: number; color: string }
export interface Gradient { angle: number; stops: GradientStop[] }
export interface Fill { color: string; gradient: Gradient | null }
export interface Border { width: number; color: string }
export interface Padding { amount: number }
export interface Overlay {
  kind: OverlayKind; text: string; glyph: string; symbol: string; file_path: string;
  color: string; font_family: string; bold: boolean; scale: number;
  offset_x: number; offset_y: number; opacity: number;
}
export interface Shadow {
  enabled: boolean; offset_x: number; offset_y: number; blur: number; color: string; opacity: number;
}
export interface Transform { rotation: number; scale: number; offset_x: number; offset_y: number }
export interface Layer {
  id: string; name: string; visible: boolean; locked: boolean; opacity: number;
  base: { shape: Shape; fill: Fill; border: Border; padding: Padding };
  overlay: Overlay;
  effects: { shadow: Shadow; transform: Transform };
}
export interface DocumentMeta {
  name: string; author: string; created_at: string; modified_at: string;
  canvas_size: number; background: Fill | null;
}
export interface IconDocument {
  format: "icon-studio"; version: number; document: DocumentMeta;
  selected: number | null; layers: Layer[];
}
export interface PresetEntry {
  id: string; pack: string; category: string; name: string; description: string;
  tags: string[]; layers: Array<Partial<Layer>>; canvas_size?: number; background?: Fill | null;
}
export interface AssetEntry { name: string; path: string; kind: string; size_bytes: number }
export interface AppInfo { name: string; version: string; engine: string; project_format: number }

export const createLayer = (name: string, shape: Shape = "rounded"): Layer => ({
  id: crypto.randomUUID(), name, visible: true, locked: false, opacity: 1,
  base: { shape, fill: { color: "#6D8DFF", gradient: null }, border: { width: 0, color: "#FFFFFF" }, padding: { amount: 0.08 } },
  overlay: { kind: "none", text: "", glyph: "★", symbol: "sparkle", file_path: "", color: "#FFFFFF", font_family: "", bold: true, scale: 0.5, offset_x: 0, offset_y: 0, opacity: 1 },
  effects: { shadow: { enabled: false, offset_x: 0, offset_y: 0.04, blur: 0.06, color: "#000000", opacity: 0.35 },
    transform: { rotation: 0, scale: 1, offset_x: 0, offset_y: 0 } },
});

export const starterDocument = (): IconDocument => ({
  format: "icon-studio", version: 1,
  document: { name: "New Icon", author: "", created_at: new Date().toISOString(), modified_at: new Date().toISOString(), canvas_size: 512, background: null },
  selected: 0,
  layers: [{
    ...createLayer("Background", "squircle"),
    base: { ...createLayer("Background").base, shape: "squircle",
      fill: { color: "#6D8DFF", gradient: { angle: 135, stops: [{ position: 0, color: "#8B5CF6" }, { position: 1, color: "#2563EB" }] } } },
  }],
});