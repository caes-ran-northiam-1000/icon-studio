import { EXPORT_PROFILES, type ExportFormat } from "../features/export/profiles";

export type ExportConflict="rename"|"skip"|"overwrite";
export interface ExportRecipe {
  id:string;
  version:1;
  name:string;
  profileId:string;
  baseName:string;
  formats:ExportFormat[];
  sizes:number[];
  allArtboards:boolean;
  useArtboardSize:boolean;
  conflict:ExportConflict;
  createdAt:string;
  updatedAt:string;
}
const KEY="icon-studio:export-recipes:v1";
const FORMATS:ExportFormat[]=["svg","png","ico","icns"];
// Only profile-supported production sizes are persisted in reusable recipes.
const VALID_SIZES=new Set(EXPORT_PROFILES.flatMap(profile=>profile.sizes));
const PROFILES=new Set(["complete","ios","android","macos","windows","web","custom"]);
const LIMIT=50;
const safeText=(value:unknown,max:number)=>{
  if(typeof value!=="string")return "";
  return value.trim().slice(0,max);
};
export function normalizeExportRecipe(value:unknown):ExportRecipe|null {
  if(!value||typeof value!=="object")return null;
  const raw=value as Record<string,unknown>;
  const name=safeText(raw.name,60);
  const baseName=safeText(raw.baseName,80);
  if(raw.version!==1||!name||!baseName)return null;
  const formats=Array.isArray(raw.formats)?[...new Set(raw.formats.filter((item):item is ExportFormat=>typeof item==="string"&&FORMATS.includes(item as ExportFormat)))]:[];
  const sizes=Array.isArray(raw.sizes)?[...new Set(raw.sizes.filter((item):item is number=>typeof item==="number"&&Number.isInteger(item)&&VALID_SIZES.has(item)))]:[];
  if(!formats.length||!sizes.length||sizes.length>32)return null;
  const createdAt=typeof raw.createdAt==="string"?raw.createdAt:new Date().toISOString();
  const updatedAt=typeof raw.updatedAt==="string"?raw.updatedAt:createdAt;
  const conflict=raw.conflict==="skip"||raw.conflict==="overwrite"?raw.conflict:"rename";
  return {
    id:safeText(raw.id,80)||crypto.randomUUID(),
    version:1,name,profileId:PROFILES.has(String(raw.profileId))?String(raw.profileId):"custom",
    baseName,formats,sizes,allArtboards:raw.allArtboards===true,useArtboardSize:raw.useArtboardSize===true,
    conflict,createdAt,updatedAt,
  };
}
export function normalizeExportRecipes(value:unknown):ExportRecipe[] {
  if(!Array.isArray(value))return [];
  const byId=new Map<string,ExportRecipe>();
  for(const candidate of value){
    const recipe=normalizeExportRecipe(candidate);
    if(recipe)byId.set(recipe.id,recipe);
  }
  return [...byId.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,LIMIT);
}
export function listExportRecipes():ExportRecipe[] {
  try { return normalizeExportRecipes(JSON.parse(localStorage.getItem(KEY)??"[]")); }
  catch { return []; }
}
export function saveExportRecipe(input:Omit<ExportRecipe,"id"|"version"|"createdAt"|"updatedAt"> & {id?:string}):ExportRecipe[] {
  const current=listExportRecipes();
  const existing=input.id?current.find(item=>item.id===input.id):current.find(item=>item.name.toLocaleLowerCase()===input.name.trim().toLocaleLowerCase());
  const now=new Date().toISOString();
  const recipe=normalizeExportRecipe({
    ...input,id:existing?.id??input.id??crypto.randomUUID(),version:1,
    createdAt:existing?.createdAt??now,updatedAt:now,
  });
  if(!recipe)throw new Error("Recipe needs a name, base filename, at least one format, and valid size settings.");
  const next=[recipe,...current.filter(item=>item.id!==recipe.id)].slice(0,LIMIT);
  localStorage.setItem(KEY,JSON.stringify(next));
  return next;
}
export function deleteExportRecipe(id:string):ExportRecipe[] {
  const next=listExportRecipes().filter(recipe=>recipe.id!==id);
  try { localStorage.setItem(KEY,JSON.stringify(next)); } catch { throw new Error("Could not update saved export recipes."); }
  return next;
}
