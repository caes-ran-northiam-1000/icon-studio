import { invoke } from "@tauri-apps/api/core";
import type { AppInfo, AssetEntry, IconDocument, PresetEntry } from "../contracts";

declare global { interface Window { __TAURI_INTERNALS__?: unknown } }
export const isDesktop = () => typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
async function call<T>(command:string,args?:Record<string,unknown>):Promise<T>{
  if(!isDesktop())throw new Error("This operation is available in the desktop application.");
  return invoke<T>(command,args);
}
export interface BatchExportReport { written:string[]; skipped:string[]; failed:string[] }
export const api={
  getDocument:()=>call<IconDocument>("get_document"),
  updateDocument:(document:IconDocument)=>call<IconDocument>("update_document",{document}),
  renderPreview:()=>call<string>("render_preview"),
  openProject:(path:string)=>call<IconDocument>("open_project",{path}),
  saveProject:(path:string,document:IconDocument)=>call<string>("save_project",{path,document}),
  listPresets:()=>call<PresetEntry[]>("list_presets"),
  listUserPresets:()=>call<PresetEntry[]>("list_user_presets"),
  saveUserPreset:(name:string,document:IconDocument)=>call<void>("save_user_preset",{name,document}),
  deleteUserPreset:(name:string)=>call<boolean>("delete_user_preset",{name}),
  listAssets:()=>call<AssetEntry[]>("list_assets"),
  importAsset:(source:string)=>call<AssetEntry>("import_asset",{source}),
  exportFile:(document:IconDocument,path:string,format:string,size:number)=>call<string>("export_file",{document,path,format,size}),
  exportBatch:(document:IconDocument,directory:string,baseName:string,formats:string[],sizes:number[],conflict:string)=>
    call<BatchExportReport>("export_batch",{document,directory,baseName,formats,sizes,conflict}),
  appInfo:()=>call<AppInfo>("app_info"),
  getSettings:()=>call<Record<string,unknown>>("get_settings"),
  setSettings:(settings:Record<string,unknown>)=>call<void>("set_settings",{settings}),
  autosave:(document:IconDocument)=>call<string>("autosave_document",{document}),
  restoreAutosave:()=>call<IconDocument|null>("restore_autosave"),
  clearAutosave:()=>call<void>("clear_autosave"),
  rememberProject:(path:string)=>call<string[]>("remember_project",{path}),
  listRecentProjects:()=>call<string[]>("list_recent_projects"),
};