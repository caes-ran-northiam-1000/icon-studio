export type ShortcutId = "new"|"open"|"save"|"export"|"undo"|"redo"|"copy"|"paste"|"cut"|"duplicate"|
  "group"|"ungroup"|"grid"|"settings"|"help"|"selectAll"|"search"|"delete"|"nudgeLeft"|"nudgeRight"|"nudgeUp"|"nudgeDown"|
  "nudgeLeftLarge"|"nudgeRightLarge"|"nudgeUpLarge"|"nudgeDownLarge"|"moveUp"|"moveDown"|
  "zoomIn"|"zoomOut"|"resetView"|"escape";
type Binding = { key: string; mod?: boolean; shift?: boolean; alt?: boolean };
export type Shortcut = { id: ShortcutId; label: string; category: string; bindings: Binding[] };
const mod = (key: string, shift = false): Binding => ({key, mod:true, shift});
const arrow = (key: string, shift = false, alt = false): Binding => ({key, shift, alt});
export const SHORTCUTS: Shortcut[] = [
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
  {id:"escape",label:"Close menu or dialog",category:"Workspace",bindings:[{key:"Escape"}]},
];
export const GESTURES = [
  {category:"Workspace",label:"Extend layer selection",keys:"Shift + click"},
  {category:"Workspace",label:"Toggle layer selection",keys:"Mod + click"},
  {category:"Canvas",label:"Select area",keys:"Shift + drag"},
  {category:"Canvas",label:"Pan canvas",keys:"Middle-drag"},
  {category:"Canvas",label:"Zoom canvas",keys:"Mouse wheel"},
  {category:"Canvas",label:"Bypass center snapping",keys:"Alt + drag"},
];
export function matchShortcut(event: Pick<KeyboardEvent,"key"|"metaKey"|"ctrlKey"|"shiftKey"|"altKey">): ShortcutId | undefined {
  const key = event.key.toLowerCase();
  return SHORTCUTS.find(s => s.bindings.some(b =>
    b.key.toLowerCase() === key && Boolean(b.mod) === (event.metaKey || event.ctrlKey) &&
    Boolean(b.shift) === event.shiftKey && Boolean(b.alt) === event.altKey
  ))?.id;
}
export function formatBinding(binding: Binding, mac: boolean): string {
  const names: Record<string,string> = {ArrowLeft:"←",ArrowRight:"→",ArrowUp:"↑",ArrowDown:"↓",Escape:"Esc",Backspace:"Backspace"};
  const key = names[binding.key] ?? binding.key.toUpperCase();
  const parts = [binding.mod ? (mac ? "⌘" : "Ctrl") : "", binding.alt ? (mac ? "⌥" : "Alt") : "",
    binding.shift ? (mac ? "⇧" : "Shift") : "", key].filter(Boolean);
  return parts.join(mac ? " " : " + ");
}
export function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}
export function shortcutLabel(id: ShortcutId): string {
  const binding = SHORTCUTS.find(s => s.id === id)?.bindings[0];
  return binding ? formatBinding(binding, isMacPlatform()) : "";
}
