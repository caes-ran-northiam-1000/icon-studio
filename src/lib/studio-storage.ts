import { api, isDesktop } from "./bridge";
import type { IconDocument, UserComponent } from "../contracts";
export interface VersionInfo { id:string; name:string; created_at:string }
type Snapshot = {info:VersionInfo; document:IconDocument};
const key=(project:string)=>"icon-studio:versions:"+project;
function read<T>(name:string,fallback:T):T {
  try { return JSON.parse(localStorage.getItem(name) ?? "null") as T ?? fallback; } catch { return fallback; }
}
export async function listVersions(project:string):Promise<VersionInfo[]> {
  return isDesktop()?api.listVersions(project):read<Snapshot[]>(key(project),[]).map(item=>item.info);
}
export async function saveVersion(project:string,name:string,document:IconDocument):Promise<void> {
  if(isDesktop()) { await api.saveVersion(project,name,document); return; }
  const info={id:crypto.randomUUID(),name:name.trim(),created_at:new Date().toISOString()};
  const versions=read<Snapshot[]>(key(project),[]);
  localStorage.setItem(key(project),JSON.stringify([{info,document},...versions].slice(0,30)));
}
export async function loadVersion(project:string,id:string):Promise<IconDocument> {
  if(isDesktop()) return api.loadVersion(project,id);
  const version=read<Snapshot[]>(key(project),[]).find(item=>item.info.id===id);
  if(!version) throw new Error("Version not found.");
  return version.document;
}
export async function listComponents():Promise<UserComponent[]> {
  return isDesktop()?api.listComponents():read<UserComponent[]>("icon-studio:components",[]);
}
export async function saveComponent(name:string,layers:UserComponent["layers"],group:UserComponent["group"]):Promise<UserComponent> {
  if(isDesktop()) return api.saveComponent(name,layers,group);
  const components=await listComponents(), index=components.findIndex(c=>c.name.toLowerCase()===name.toLowerCase());
  const now=new Date().toISOString();
  const component={id:components[index]?.id ?? crypto.randomUUID(),name,layers,group,
    created_at:components[index]?.created_at ?? now,modified_at:now};
  if(index<0) components.push(component); else components[index]=component;
  localStorage.setItem("icon-studio:components",JSON.stringify(components));
  return component;
}

export async function deleteComponent(id:string):Promise<boolean> {
  if(isDesktop()) return api.deleteComponent(id);
  const components=await listComponents(),remaining=components.filter(component=>component.id!==id);
  if(remaining.length===components.length)return false;
  localStorage.setItem("icon-studio:components",JSON.stringify(remaining));
  return true;
}
export function refreshLinkedComponents(doc:IconDocument,components:UserComponent[]):IconDocument {
  const next=structuredClone(doc);
  for(const layers of [next.layers,...next.artboards.map(b=>b.layers)]) {
    for(let i=0;i<layers.length;i++){
      const instance=layers[i], component=components.find(c=>c.id===instance.component_id);
      const source=component?.layers.find(l=>l.id===instance.component_layer_id);
      if(!source) continue;
      layers[i]={...structuredClone(source),id:instance.id,group_id:instance.group_id,
        component_id:instance.component_id,component_layer_id:instance.component_layer_id,
        effects:{...structuredClone(source.effects),transform:structuredClone(instance.effects.transform)}};
    }
  }
  return next;
}
