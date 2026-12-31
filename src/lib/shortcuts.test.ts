import { describe, expect, it } from "vitest";
import { bindingFromEvent, encodeShortcutOverrides, findShortcutConflict, formatBinding, matchShortcut, resolveShortcuts, sanitizeShortcutOverrides, SHORTCUTS, withShortcutOverride } from "./shortcuts";
const key=(key:string,flags:Partial<{metaKey:boolean;ctrlKey:boolean;shiftKey:boolean;altKey:boolean}>={})=>
 ({key,metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,...flags});
describe("shortcut routing",()=>{
  it("matches platform modifiers and separates movement from nudging",()=>{
    expect(matchShortcut(key("s",{metaKey:true}))).toBe("save");
    expect(matchShortcut(key("s",{ctrlKey:true}))).toBe("save");
    expect(matchShortcut(key("ArrowUp",{altKey:true}))).toBe("moveUp");
    expect(matchShortcut(key("ArrowUp",{shiftKey:true}))).toBe("nudgeUpLarge");
    expect(matchShortcut(key("ArrowUp"))).toBe("nudgeUp");
  });
  it("formats platform bindings and matches redo",()=>{
    expect(matchShortcut(key("z",{ctrlKey:true,shiftKey:true}))).toBe("redo");
    const save=SHORTCUTS.find(item=>item.id==="save")!;
    expect(formatBinding(save.bindings[0],false)).toBe("Ctrl + S");
    expect(formatBinding(save.bindings[0],true)).toBe("⌘ S");
  });
});
describe("custom keyboard bindings",()=>{
  it("routes overrides without disturbing untouched defaults",()=>{
    const resolved=resolveShortcuts(withShortcutOverride({},"save",{key:"F6"}));
    expect(matchShortcut(key("F6"),resolved)).toBe("save");
    expect(matchShortcut(key("s",{ctrlKey:true}),resolved)).toBeUndefined();
    expect(matchShortcut(key("n",{ctrlKey:true}),resolved)).toBe("new");
  });
  it("detects conflicts and rejects modifier-only event values",()=>{
    expect(findShortcutConflict({key:"s",mod:true},"open",SHORTCUTS)?.id).toBe("save");
    expect(bindingFromEvent(key("Shift"))).toBeNull();
    expect(bindingFromEvent(key("s",{metaKey:true,shiftKey:true}))).toEqual({key:"s",mod:true,shift:true,alt:false});
  });
  it("sanitizes versioned and legacy settings payloads",()=>{
    const raw={save:[{key:"F6"}],open:[{key:"F6"}],mystery:[{key:"z"}]};
    expect(sanitizeShortcutOverrides(raw)).toEqual({open:[{key:"F6",mod:false,shift:false,alt:false}]});
    const encoded=encodeShortcutOverrides({undo:[{key:"z",mod:true}]});
    expect(encoded.version).toBe(1);
    expect(sanitizeShortcutOverrides(encoded)).toEqual({undo:[{key:"z",mod:true,shift:false,alt:false}]});
    expect(sanitizeShortcutOverrides({version:99,bindings:{save:[{key:"F6"}]}})).toEqual({});
  });
  it("exposes the command palette shortcut",()=>{
    expect(matchShortcut(key("p",{ctrlKey:true,shiftKey:true}))).toBe("commandPalette");
  });
});
