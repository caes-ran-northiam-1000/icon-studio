export type ShortcutId = "new"|"open"|"save"|"export"|"undo"|"redo"|"copy"|"paste"|"cut"|"duplicate"|
  "group"|"ungroup"|"grid"|"settings"|"help"|"selectAll"|"search"|"delete"|"nudgeLeft"|"nudgeRight"|"nudgeUp"|"nudgeDown"|
  "nudgeLeftLarge"|"nudgeRightLarge"|"nudgeUpLarge"|"nudgeDownLarge"|"moveUp"|"moveDown"|
  "zoomIn"|"zoomOut"|"resetView"|"escape"|"commandPalette";
export type Binding = { key:string; mod?:boolean; shift?:boolean; alt?:boolean };
export type Shortcut = { id:ShortcutId; label:string; category:string; bindings:Binding[] };
export type ShortcutOverrides = Partial<Record<ShortcutId,Binding[]>>;
export const SHORTCUT_OVERRIDES_VERSION=1;
export interface VersionedShortcutOverrides { version:number; bindings:ShortcutOverrides }
export function encodeShortcutOverrides(overrides:ShortcutOverrides):VersionedShortcutOverrides {
  return {version:SHORTCUT_OVERRIDES_VERSION,bindings:overrides};
}
const mod=(key:string,shift=false):Binding=>({key,mod:true,shift});
const arrow=(key:string,shift=false,alt=false):Binding=>({key,shift,alt});
export const SHORTCUTS:Shortcut[]=[
  {id:"new",label:"New document",category:"Document",bindings:[mod("n")]},
  {id:"open",label:"Open project",category:"Document",bindings:[mod("o")]},
  {id:"save",label:"Save project",category:"Document",bindings:[mod("s")]},
  {id:"export",label:"Export",category:"Document",bindings:[mod("e")]},
  {id:"undo",label:"Undo",category:"Edit",bindings:[mod("z")]},
  {id:"redo",label:"Redo",category:"Edit",bindings:[mod("z",true),mod("y")]},
  {id:"copy",label:"Copy selection",category:"Edit",bindings:[mod("c")]},
  {id:"paste",label:"Paste selection",category:"Edit",bindings:[mod("v")]},
  {id:"cut",label:"Cut selection",category:"Edit",bindings:[mod("x")]},
  {id:"duplicate",label:"Duplicate selection",category:"Edit",bindings:[mod("d")]},
  {id:"delete",label:"Delete selection",category:"Edit",bindings:[{key:"Delete"},{key:"Backspace"}]},
  {id:"selectAll",label:"Select all layers",category:"Layers",bindings:[mod("a")]},
  {id:"group",label:"Group selection",category:"Layers",bindings:[mod("g")]},
  {id:"ungroup",label:"Ungroup selection",category:"Layers",bindings:[mod("g",true)]},
  {id:"search",label:"Focus library search",category:"Layers",bindings:[mod("k")]},
  {id:"moveUp",label:"Move layer up",category:"Layers",bindings:[arrow("ArrowUp",false,true)]},
  {id:"moveDown",label:"Move layer down",category:"Layers",bindings:[arrow("ArrowDown",false,true)]},
  {id:"nudgeLeft",label:"Nudge left · 1 px",category:"Canvas",bindings:[arrow("ArrowLeft")]},
  {id:"nudgeRight",label:"Nudge right · 1 px",category:"Canvas",bindings:[arrow("ArrowRight")]},
  {id:"nudgeUp",label:"Nudge up · 1 px",category:"Canvas",bindings:[arrow("ArrowUp")]},
  {id:"nudgeDown",label:"Nudge down · 1 px",category:"Canvas",bindings:[arrow("ArrowDown")]},
  {id:"nudgeLeftLarge",label:"Nudge left · 10 px",category:"Canvas",bindings:[arrow("ArrowLeft",true)]},
  {id:"nudgeRightLarge",label:"Nudge right · 10 px",category:"Canvas",bindings:[arrow("ArrowRight",true)]},
  {id:"nudgeUpLarge",label:"Nudge up · 10 px",category:"Canvas",bindings:[arrow("ArrowUp",true)]},
  {id:"nudgeDownLarge",label:"Nudge down · 10 px",category:"Canvas",bindings:[arrow("ArrowDown",true)]},
  {id:"zoomIn",label:"Zoom in",category:"Canvas",bindings:[mod("+"),mod("+",true),mod("="),mod("=",true)]},
  {id:"zoomOut",label:"Zoom out",category:"Canvas",bindings:[mod("-")]},
  {id:"resetView",label:"Reset canvas view",category:"Canvas",bindings:[mod("0")]},
  {id:"grid",label:"Toggle canvas grid",category:"Canvas",bindings:[mod("'")]},
  {id:"settings",label:"Open settings",category:"Workspace",bindings:[mod(",")]},
  {id:"help",label:"Open shortcuts",category:"Workspace",bindings:[{key:"?",shift:true},{key:"?"}]},
  {id:"commandPalette",label:"Open command palette",category:"Workspace",bindings:[mod("p",true)]},
  {id:"escape",label:"Close menu or dialog",category:"Workspace",bindings:[{key:"Escape"}]},
];
export const GESTURES=[
  {category:"Workspace",label:"Extend layer selection",keys:"Shift + click"},
  {category:"Workspace",label:"Toggle layer selection",keys:"Mod + click"},
  {category:"Canvas",label:"Select area",keys:"Shift + drag"},
  {category:"Canvas",label:"Pan canvas",keys:"Middle-drag"},
  {category:"Canvas",label:"Zoom canvas",keys:"Mouse wheel"},
  {category:"Canvas",label:"Bypass center snapping",keys:"Alt + drag"},
];
export function resolveShortcuts(overrides:ShortcutOverrides={}):Shortcut[] {
  return SHORTCUTS.map(shortcut=>({
    ...shortcut,
    bindings:(overrides[shortcut.id]?.length?overrides[shortcut.id]!:shortcut.bindings).map(binding=>({...binding})),
  }));
}
export function bindingSignature(binding:Binding):string {
  return [Boolean(binding.mod),Boolean(binding.alt),Boolean(binding.shift),binding.key.toLowerCase()].join("|");
}
export function findShortcutConflict(binding:Binding,id:ShortcutId,shortcuts:Shortcut[]=SHORTCUTS):Shortcut|undefined {
  const signature=bindingSignature(binding);
  return shortcuts.find(shortcut=>shortcut.id!==id&&shortcut.bindings.some(item=>bindingSignature(item)===signature));
}
export function bindingFromEvent(event:Pick<KeyboardEvent,"key"|"metaKey"|"ctrlKey"|"shiftKey"|"altKey">):Binding|null {
  const key=event.key;
  if(!key||["Meta","Control","Alt","Shift"].includes(key))return null;
  if(key.length>1&&!/^(Arrow(Up|Down|Left|Right)|Escape|Backspace|Delete|Enter|Tab|F([1-9]|1[0-2]))$/.test(key))return null;
  return {key,mod:Boolean(event.metaKey||event.ctrlKey),shift:Boolean(event.shiftKey),alt:Boolean(event.altKey)};
}
export function withShortcutOverride(overrides:ShortcutOverrides,id:ShortcutId,binding:Binding):ShortcutOverrides {
  return {...overrides,[id]:[{...binding}]};
}
export function sanitizeShortcutOverrides(value:unknown):ShortcutOverrides {
  if(!value||typeof value!=="object")return {};
  let candidate=value as Record<string,unknown>;
  if("version" in candidate || "bindings" in candidate){
    if(candidate.version!==SHORTCUT_OVERRIDES_VERSION || !candidate.bindings || typeof candidate.bindings!=="object")return {};
    candidate=candidate.bindings as Record<string,unknown>;
  }
  const valid=new Map(SHORTCUTS.map(item=>[item.id,item]));
  const proposed:ShortcutOverrides={};
  for(const [rawId,entry] of Object.entries(candidate)){
    const id=rawId as ShortcutId;
    if(!valid.has(id)||!Array.isArray(entry)||!entry.length||entry.length>3)continue;
    const bindings:Binding[]=[];
    for(const raw of entry){
      if(!raw||typeof raw!=="object")continue;
      const item=raw as Record<string,unknown>;
      if(typeof item.key!=="string"||!item.key||item.key.length>24)continue;
      bindings.push({key:item.key,mod:item.mod===true,shift:item.shift===true,alt:item.alt===true});
    }
    if(bindings.length)proposed[id]=bindings;
  }

  // Resolve in registry order. Earlier valid overrides win; all later defaults
  // remain reserved until their own action is processed.
  const accepted:ShortcutOverrides={};
  for(const shortcut of SHORTCUTS){
    const bindings=proposed[shortcut.id];
    if(!bindings)continue;
    const conflict=SHORTCUTS.some(other=>{
      if(other.id===shortcut.id)return false;
      const reserved=accepted[other.id]??other.bindings;
      return bindings.some(binding=>reserved.some(item=>bindingSignature(binding)===bindingSignature(item)));
    });
    if(!conflict)accepted[shortcut.id]=bindings;
  }
  return accepted;
}
export function matchShortcut(
  event:Pick<KeyboardEvent,"key"|"metaKey"|"ctrlKey"|"shiftKey"|"altKey">,
  shortcuts:Shortcut[]=SHORTCUTS,
):ShortcutId|undefined {
  const key=event.key.toLowerCase();
  return shortcuts.find(shortcut=>shortcut.bindings.some(binding=>
    binding.key.toLowerCase()===key&&Boolean(binding.mod)===(event.metaKey||event.ctrlKey)&&
    Boolean(binding.shift)===event.shiftKey&&Boolean(binding.alt)===event.altKey
  ))?.id;
}
export function formatBinding(binding:Binding,mac:boolean):string {
  const names:Record<string,string>={ArrowLeft:"←",ArrowRight:"→",ArrowUp:"↑",ArrowDown:"↓",Escape:"Esc",Backspace:"Backspace",Delete:"Delete"};
  const key=names[binding.key]??binding.key.toUpperCase();
  const parts=[binding.mod?(mac?"⌘":"Ctrl"):"",binding.alt?(mac?"⌥":"Alt"):"",
    binding.shift?(mac?"⇧":"Shift"):"",key].filter(Boolean);
  return parts.join(mac?" ":" + ");
}
export function isMacPlatform():boolean {
  return typeof navigator!=="undefined"&&/Mac|iPhone|iPad/.test(navigator.platform);
}
export function shortcutLabel(id:ShortcutId,shortcuts:Shortcut[]=SHORTCUTS):string {
  const binding=shortcuts.find(shortcut=>shortcut.id===id)?.bindings[0];
  return binding?formatBinding(binding,isMacPlatform()):"";
}
