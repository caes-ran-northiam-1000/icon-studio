import { describe, expect, it } from "vitest";
import { matchShortcut, formatBinding, SHORTCUTS } from "./shortcuts";
const key = (key: string, flags: Partial<{metaKey:boolean;ctrlKey:boolean;shiftKey:boolean;altKey:boolean}> = {}) =>
  ({key,metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,...flags});
describe("shortcut routing", () => {
  it("matches platform modifiers and distinguishes layer movement from nudging", () => {
    expect(matchShortcut(key("s",{metaKey:true}))).toBe("save");
    expect(matchShortcut(key("s",{ctrlKey:true}))).toBe("save");
    expect(matchShortcut(key("ArrowUp",{altKey:true}))).toBe("moveUp");
    expect(matchShortcut(key("ArrowUp",{shiftKey:true}))).toBe("nudgeUpLarge");
    expect(matchShortcut(key("ArrowUp"))).toBe("nudgeUp");
  });
  it("formats shortcuts for the platform and matches redo", () => {
    expect(matchShortcut(key("z",{ctrlKey:true,shiftKey:true}))).toBe("redo");
    const save=SHORTCUTS.find(s=>s.id==="save")!;
    expect(formatBinding(save.bindings[0],false)).toBe("Ctrl + S");
    expect(formatBinding(save.bindings[0],true)).toBe("⌘ S");
  });
});
