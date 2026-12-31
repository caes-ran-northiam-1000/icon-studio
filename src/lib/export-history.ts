import type { ExportFormat } from "../features/export/profiles";
import type { ExportConflict } from "./export-recipes";

export type ExportHistoryStatus="completed"|"partial"|"cancelled"|"failed";
export interface ExportHistoryEntry {
  id:string;
  version:1;
  projectId:string;
  documentName:string;
  documentFingerprint:string;
  status:ExportHistoryStatus;
  createdAt:string;
  recipeName:string;
  recipeVersion:1;
  profileId:string;
  baseName:string;
  formats:ExportFormat[];
  sizes:number[];
  allArtboards:boolean;
  useArtboardSize:boolean;
  conflict:ExportConflict;
  outputLocation:string;
  outputs:string[];
  skipped:string[];
  failures:string[];
  snapshotAvailable:false;
}
const KEY="icon-studio:export-history:v1";
const LIMIT=100;
const FORMATS:ExportFormat[]=["svg","png","ico","icns"];
const text=(value:unknown,max:number)=>typeof value==="string"?value.trim().slice(0,max):"";
function normalizeEntry(value:unknown):ExportHistoryEntry|null {
  if(!value||typeof value!=="object")return null;
  const raw=value as Record<string,unknown>;
  const projectId=text(raw.projectId,160),documentName=text(raw.documentName,120);
  const baseName=text(raw.baseName,100),fingerprint=text(raw.documentFingerprint,128);
  const recipeName=text(raw.recipeName,80);
  const id=text(raw.id,80);
  if(raw.version!==1||!id||!projectId||!documentName||!baseName||!fingerprint||!recipeName)return null;
  const formats=Array.isArray(raw.formats)?[...new Set(raw.formats.filter((item):item is ExportFormat=>typeof item==="string"&&FORMATS.includes(item as ExportFormat)))]:[];
  const sizes=Array.isArray(raw.sizes)?[...new Set(raw.sizes.filter((item):item is number=>typeof item==="number"&&Number.isInteger(item)&&item>=16&&item<=4096))]:[];
  if(!formats.length||!sizes.length||sizes.length>32)return null;
  const status=raw.status==="partial"||raw.status==="cancelled"||raw.status==="failed"?raw.status:"completed";
  const conflict=raw.conflict==="skip"||raw.conflict==="overwrite"?raw.conflict:"rename";
  const strings=(candidate:unknown)=>Array.isArray(candidate)?candidate.filter((item):item is string=>typeof item==="string").slice(0,500).map(item=>item.slice(0,1000)):[];
  return {
    id,version:1,projectId,documentName,documentFingerprint:fingerprint,status,createdAt:text(raw.createdAt,40)||new Date().toISOString(),
    recipeName,recipeVersion:1,profileId:text(raw.profileId,40)||"custom",baseName,formats,sizes,
    allArtboards:raw.allArtboards===true,useArtboardSize:raw.useArtboardSize===true,conflict,
    outputLocation:text(raw.outputLocation,1200),outputs:strings(raw.outputs),skipped:strings(raw.skipped),failures:strings(raw.failures),
    snapshotAvailable:false,
  };
}
export function listExportHistory(projectId?:string):ExportHistoryEntry[] {
  let parsed:unknown;
  try{parsed=JSON.parse(localStorage.getItem(KEY)??"[]");}catch{return [];}
  if(!Array.isArray(parsed))return [];
  const byId=new Map<string,ExportHistoryEntry>();
  for(const candidate of parsed){const entry=normalizeEntry(candidate);if(entry)byId.set(entry.id,entry);}
  const entries=[...byId.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,LIMIT);
  return projectId?entries.filter(entry=>entry.projectId===projectId):entries;
}
export function recordExportHistory(input:Omit<ExportHistoryEntry,"id"|"version"|"createdAt"|"recipeVersion"|"snapshotAvailable">):ExportHistoryEntry[] {
  const now=new Date().toISOString();
  const entry=normalizeEntry({...input,id:crypto.randomUUID(),version:1,createdAt:now,recipeVersion:1,snapshotAvailable:false});
  if(!entry)throw new Error("Export history entry is missing required document or settings information.");
  const existing=listExportHistory();
  const next=[entry,...existing.filter(item=>item.id!==entry.id)].slice(0,LIMIT);
  try{localStorage.setItem(KEY,JSON.stringify(next));}
  catch{throw new Error("Could not persist export history. The export itself has already completed.");}
  return next;
}
export function deleteExportHistory(id:string):ExportHistoryEntry[] {
  const next=listExportHistory().filter(entry=>entry.id!==id);
  try{localStorage.setItem(KEY,JSON.stringify(next));}catch{throw new Error("Could not update export history.");}
  return next;
}
export async function fingerprintDocument(document:unknown):Promise<string> {
  const canonical=(value:unknown):string=>{
    if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
    if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
    const object=value as Record<string,unknown>;
    return "{"+Object.keys(object).sort().map(key=>JSON.stringify(key)+":"+canonical(object[key])).join(",")+"}";
  };
  const source=canonical(document);
  if(typeof crypto!=="undefined"&&crypto.subtle){
    try{
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(source));
      return "sha256:"+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
    }catch{/* use the deterministic fallback below */}
  }
  let first=2166136261,second=2246822519;
  for(let i=0;i<source.length;i++){
    const code=source.charCodeAt(i);
    first=Math.imul(first^code,16777619);
    second=Math.imul(second^code,3266489917);
  }
  return "fnv:"+((first>>>0).toString(16).padStart(8,"0"))+((second>>>0).toString(16).padStart(8,"0"));
}
