export const SYSTEM_FONT = "System default";
export const UI_FONTS = [SYSTEM_FONT, "Arial", "Helvetica", "Verdana", "Tahoma", "Trebuchet MS", "Georgia", "Times New Roman", "Courier New", "Inter", "Montserrat", "Avenir Next", "Segoe UI"];
export const FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
export const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin", 200: "Extra light", 300: "Light", 400: "Regular", 500: "Medium",
  600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black"
};
export function uiFontStack(family: string): string {
  return family === SYSTEM_FONT ? 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' :
    `${JSON.stringify(family)}, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
}
export function validUiFont(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 100 && !/[\n\r]/.test(value);
}

export function validUiWeight(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 900;
}
