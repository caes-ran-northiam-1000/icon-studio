export type Shape = "none" | "rounded" | "square" | "circle" | "squircle" | "diamond" | "hexagon" | "star" | "badge" | "path";
export type OverlayKind = "none" | "text" | "glyph" | "symbol" | "file";
export type GradientKind = "linear" | "radial";

export interface GradientStop { position: number; color: string }
export interface Gradient {
  kind: GradientKind; angle: number; center_x: number; center_y: number; radius: number;
  stops: GradientStop[];
}
export interface Fill { color: string; gradient: Gradient | null }
export interface Border {
  width: number; color: string; miter_limit:number; line_cap: "butt" | "round" | "square";
  line_join: "miter" | "round" | "bevel"; dash_array: string;
}
export interface Padding { amount: number }
export interface Overlay {
  kind: OverlayKind; text: string; glyph: string; symbol: string; file_path: string;
  color: string; font_family: string; bold: boolean; scale: number;
  offset_x: number; offset_y: number; opacity: number;
  font_size: number; font_weight: number; italic: boolean; alignment: "left" | "center" | "right";
  letter_spacing: number;
}
export interface Shadow {
  enabled: boolean; offset_x: number; offset_y: number; blur: number; color: string; opacity: number;
}
export interface Transform { rotation: number; scale: number; offset_x: number; offset_y: number }
export interface Group {
  id: string; name: string; visible: boolean; locked: boolean; opacity: number;
  transform: Transform; layer_ids: string[];
}
export interface Layer {
  component_id?: string; component_layer_id?: string;
  fill_style_id?:string|null;stroke_style_id?:string|null;
  id: string; name: string; visible: boolean; locked: boolean; opacity: number;
  group_id: string | null;
  base: { shape: Shape; custom_path: string; clip_path?: string; fill: Fill; border: Border; padding: Padding };
  overlay: Overlay;
  effects: { shadow: Shadow; transform: Transform };
}
export interface DocumentMeta {
  id?: string;
  name: string; author: string; created_at: string; modified_at: string;
  canvas_size: number; background: Fill | null;
}
export interface Artboard {
  id: string; name: string; canvas_size: number; background: Fill | null;
  selected: number | null; layers: Layer[]; groups: Group[];
}
export interface FamilyVariant { board_id: string; size: number; style: "original" | "outline" | "dark"; overrides: string[] }
export interface IconFamily { master_id: string; variants: FamilyVariant[] }
export interface CanvasGuide {
  id:string;
  axis:"horizontal"|"vertical";
  position:number;
  locked:boolean;
}

export interface ReviewAnnotation {
  id:string;
  body:string;
  target_artboard_id:string;
  target_layer_id:string|null;
  x:number;
  y:number;
  created_at:string;
  updated_at:string;
  resolved:boolean;
}
export interface SharedColorStyle { id:string; name:string; kind:"fill"|"stroke"; color:string }
export interface IconDocument {
  color_styles?:SharedColorStyle[];
  family?: IconFamily;
  guides?: CanvasGuide[];
  annotations?: ReviewAnnotation[];
  format: "icon-studio"; version: number; document: DocumentMeta;
  selected: number | null; layers: Layer[]; groups: Group[];
  artboards: Artboard[]; active_artboard_id: string; active_artboard_name: string;
}
export interface PresetEntry {
  id: string; pack: string; category: string; name: string; description: string;
  tags: string[]; layers: Array<Partial<Layer>>; groups?: Group[]; canvas_size?: number; background?: Fill | null;
}
export interface AssetEntry { name: string; path: string; kind: string; size_bytes: number; category?: string; tags?: string[] }
export interface AppInfo { name: string; version: string; engine: string; project_format: number }
export interface GlyphEntry { character: string; name: string; category: string; tags: string[] }
export interface SymbolEntry { name: string; category: string; path: string }

export const createTransform = (): Transform => ({ rotation: 0, scale: 1, offset_x: 0, offset_y: 0 });
export const createLayer = (name: string, shape: Shape = "rounded"): Layer => ({
  id: crypto.randomUUID(), name, visible: true, locked: false, opacity: 1, group_id: null,
  base: {
    shape, custom_path: "",
    fill: { color: "#6D8DFF", gradient: null },
    border: { width: 0, color: "#FFFFFF", miter_limit:4, line_cap: "round", line_join: "round", dash_array: "" },
    padding: { amount: 0.08 },
  },
  overlay: {
    kind: "none", text: "", glyph: "★", symbol: "sparkle", file_path: "",
    color: "#FFFFFF", font_family: "Arial", bold: true, scale: 0.5,
    offset_x: 0, offset_y: 0, opacity: 1,
    font_size: 180, font_weight: 700, italic: false, alignment: "center", letter_spacing: 0,
  },
  effects: {
    shadow: { enabled: false, offset_x: 0, offset_y: 0.04, blur: 0.06, color: "#000000", opacity: 0.35 },
    transform: createTransform(),
  },
});

export const starterDocument = (): IconDocument => {
  const background = createLayer("Background", "squircle");
  background.base.fill = {
    color: "#6D8DFF",
    gradient: {
      kind: "linear", angle: 135, center_x: 0.5, center_y: 0.5, radius: 0.5,
      stops: [{ position: 0, color: "#8B5CF6" }, { position: 1, color: "#2563EB" }],
    },
  };
  return {
    format: "icon-studio", version: 2,
    document: {
      id: crypto.randomUUID(), name: "New Icon", author: "", created_at: new Date().toISOString(),
      modified_at: new Date().toISOString(), canvas_size: 512, background: null,
    },
    selected: 0, layers: [background], groups: [], artboards: [],
    active_artboard_id: "main", active_artboard_name: "Artboard 1",
  };
};

export interface IconifySearchResult {
  id: string; prefix: string; name: string; collection_name: string; author_name: string;
  license_title: string; license_spdx: string; license_url: string;
}
export interface IconifyAttribution {
  icon_id: string; author_name: string; collection_name: string; license_title: string;
  license_spdx: string; license_url: string; source_url: string; asset_path: string; imported_at: string;
}
export interface IconifyImportResult {
  name: string; path: string; kind: string; size_bytes: number; attribution: IconifyAttribution;
}

export interface UserComponent {
  id: string; name: string; layers: Layer[]; group: Group | null;
  created_at: string; modified_at: string;
}
