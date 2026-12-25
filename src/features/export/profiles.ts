export type ExportFormat = "png" | "svg" | "ico" | "icns";
export interface ExportProfile {
  id: string;
  name: string;
  description: string;
  formats: ExportFormat[];
  sizes: number[];
}

export const EXPORT_PROFILES: ExportProfile[] = [
  {
    id: "complete",
    name: "Complete icon bundle",
    description: "SVG, PNG, Windows ICO and macOS ICNS sizes.",
    formats: ["svg", "png", "ico", "icns"],
    sizes: [16, 24, 32, 48, 64, 128, 256, 512, 1024],
  },
  {
    id: "ios",
    name: "Apple App Store / iOS",
    description: "App icon and common iOS asset catalog raster dimensions.",
    formats: ["png"],
    sizes: [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024],
  },
  {
    id: "android",
    name: "Android",
    description: "Launcher, adaptive-icon foreground and store listing sizes.",
    formats: ["png"],
    sizes: [48, 72, 96, 144, 192, 512],
  },
  {
    id: "macos",
    name: "macOS",
    description: "Retina and standard ICNS representation sizes.",
    formats: ["png", "icns"],
    sizes: [16, 32, 64, 128, 256, 512, 1024],
  },
  {
    id: "windows",
    name: "Windows",
    description: "ICO and PNG sizes for application and tile resources.",
    formats: ["png", "ico"],
    sizes: [16, 24, 32, 48, 64, 128, 256, 512],
  },
  {
    id: "web",
    name: "Web / PWA",
    description: "Vector master plus common web manifest PNG sizes.",
    formats: ["svg", "png"],
    sizes: [128, 192, 256, 512, 1024],
  },
];

export const getExportProfile = (id: string): ExportProfile =>
  EXPORT_PROFILES.find(profile => profile.id === id) ?? EXPORT_PROFILES[0];