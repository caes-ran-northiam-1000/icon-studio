import { invoke } from "@tauri-apps/api/core";
import type { AppInfo, AssetEntry, GlyphEntry, Group, IconDocument, IconifyAttribution, IconifyImportResult, IconifySearchResult, Layer, PresetEntry, SymbolEntry, UserComponent } from "../contracts";

declare global { interface Window { __TAURI_INTERNALS__?: unknown } }
export const isDesktop = () => typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
async function call<T>(command:string,args?:Record<string,unknown>):Promise<T>{
  if(!isDesktop())throw new Error("This operation is available in the desktop application.");
  return invoke<T>(command,args);
}
export interface BatchExportReport { written:string[]; skipped:string[]; failed:string[]; cancelled:boolean }
export const api={
  renderDocumentPreview:(document:IconDocument)=>call<string>("render_document_preview",{document}),
  assetThumbnail:(path:string)=>call<string|null>("asset_thumbnail",{path}),
  combineShapes:(operation:string,geometries:unknown)=>call<import("polygon-clipping").MultiPolygon>("combine_shapes",{operation,geometries}),
  savePackage:(path:string,document:IconDocument)=>call<string>("save_package",{path,document}),
  openPackage:(path:string)=>call<IconDocument>("open_package",{path}),
  listVersions:(project:string)=>call<Array<{id:string;name:string;created_at:string}>>("list_versions",{project}),
  saveVersion:(project:string,name:string,document:IconDocument)=>call<{id:string;name:string;created_at:string}>("save_version",{project,name,document}),
  loadVersion:(project:string,id:string)=>call<IconDocument>("load_version",{project,id}),
  getDocument:()=>call<IconDocument>("get_document"),
  updateDocument:(document:IconDocument)=>call<IconDocument>("update_document",{document}),
  renderPreview:()=>call<string>("render_preview"),
  openProject:(path:string)=>call<IconDocument>("open_project",{path}),
  saveProject:(path:string,document:IconDocument)=>call<string>("save_project",{path,document}),
  listPresets:()=>call<PresetEntry[]>("list_presets"),
  listUserPresets:()=>call<PresetEntry[]>("list_user_presets"),
  listComponents:()=>call<UserComponent[]>("list_components"),
  saveComponent:(name:string,layers:Layer[],group:Group|null)=>call<UserComponent>("save_component",{name,layers,group}),
  deleteComponent:(id:string)=>call<boolean>("delete_component",{id}),
  saveUserPreset:(name:string,document:IconDocument)=>call<void>("save_user_preset",{name,document}),
  deleteUserPreset:(name:string)=>call<boolean>("delete_user_preset",{name}),
  listAssets:()=>call<AssetEntry[]>("list_assets"),
  listGlyphs:()=>call<GlyphEntry[]>("list_glyphs"),
  listSymbols:()=>call<SymbolEntry[]>("list_symbols"),
  listFontWeights:(family:string)=>call<number[]>("list_font_weights",{family}),
  listFonts:()=>call<string[]>("list_fonts"),
  searchIconify:(query:string)=>call<IconifySearchResult[]>("search_iconify_icons",{query,limit:64}),
  importIconifyIcon:(iconId:string)=>call<IconifyImportResult>("import_iconify_icon",{iconId}),
  listIconifyAttributions:()=>call<IconifyAttribution[]>("list_iconify_attributions"),
  importAsset:(source:string)=>call<AssetEntry>("import_asset",{source}),
  readAssetText:(path:string)=>call<string>("read_asset_text",{path}),
  setAssetMetadata:(path:string,category:string,tags:string[])=>call<void>("set_asset_metadata",{path,category,tags}),
  deleteAsset:(path:string)=>call<boolean>("delete_asset",{path}),
  exportFile:(document:IconDocument,path:string,format:string,size:number)=>call<string>("export_file",{document,path,format,size}),
  exportBatch:(document:IconDocument,directory:string,baseName:string,formats:string[],sizes:number[],conflict:string,jobId:string,includeAllArtboards=false,useArtboardSize=false)=>
    call<BatchExportReport>("export_batch",{document,directory,baseName,formats,sizes,conflict,jobId,includeAllArtboards,useArtboardSize}),
  cancelExportBatch:(jobId:string)=>call<boolean>("cancel_export_batch",{jobId}),
  appInfo:()=>call<AppInfo>("app_info"),
  getSettings:()=>call<Record<string,unknown>>("get_settings"),
  setSettings:(settings:Record<string,unknown>)=>call<void>("set_settings",{settings}),
  autosave:(document:IconDocument)=>call<string>("autosave_document",{document}),
  restoreAutosave:()=>call<IconDocument|null>("restore_autosave"),
  clearAutosave:()=>call<void>("clear_autosave"),
  rememberProject:(path:string)=>call<string[]>("remember_project",{path}),
  listRecentProjects:()=>call<string[]>("list_recent_projects"),
};