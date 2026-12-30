import { useState } from "react";
import { Search } from "lucide-react";
import { SHORTCUTS, GESTURES, formatBinding, isMacPlatform } from "../../lib/shortcuts";

export default function ShortcutsPanel() {
  const [query, setQuery] = useState("");
  const mac = isMacPlatform();
  const entries = [
    ...SHORTCUTS.map(s => ({category:s.category, label:s.label, keys:s.bindings.map(b=>formatBinding(b,mac))})),
    ...GESTURES.map(g => ({...g, keys:[g.keys.replace("Mod",mac ? "⌘" : "Ctrl").replace("Alt",mac ? "⌥" : "Alt")]}))
  ];
  const filtered = entries.filter(e => `${e.label} ${e.category} ${e.keys.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase()));
  const categories = ["Document","Edit","Layers","Canvas","Workspace"];
  return <>
    <h2>Keyboard shortcuts</h2>
    <p className="sp-description">Quick reference for editor actions and canvas gestures. Mod uses Command on Mac and Ctrl on Windows and Linux.</p>
    <label className="sp-shortcut-search"><Search size={16}/><input value={query} placeholder="Search shortcuts…" aria-label="Search shortcuts" onChange={e=>setQuery(e.target.value)}/></label>
    {categories.map(category => {
      const rows=filtered.filter(e=>e.category===category);
      return rows.length ? <section className="sp-shortcut-group" key={category}>
        <h3>{category}</h3>
        {rows.map(row=><div className="sp-shortcut-row" key={row.label}><span>{row.label}</span>
          <span className="sp-shortcut-keys">{row.keys.map((key,i)=><kbd key={i}>{key}</kbd>)}</span>
        </div>)}
      </section> : null;
    })}
    {!filtered.length && <p className="sp-description">No shortcuts match your search.</p>}
    <p className="sp-type-note">While editing text, standard text-editing shortcuts take priority. Some browser shortcuts may be reserved by the browser.</p>
  </>;
}
