import { useEffect, useMemo, useState } from "react";
import { Keyboard, Search, RotateCcw } from "lucide-react";
import { SHORTCUTS, GESTURES, bindingFromEvent, findShortcutConflict, formatBinding, isMacPlatform, resolveShortcuts, withShortcutOverride } from "../../lib/shortcuts";
import type { ShortcutId, ShortcutOverrides } from "../../lib/shortcuts";

interface Props { overrides:ShortcutOverrides; onChange:(value:ShortcutOverrides)=>void }
export default function ShortcutsPanel({overrides,onChange}:Props) {
  const [query,setQuery]=useState("");
  const [recording,setRecording]=useState<ShortcutId|null>(null);
  const [message,setMessage]=useState("");
  const mac=isMacPlatform();
  const shortcuts=useMemo(()=>resolveShortcuts(overrides),[overrides]);
  useEffect(()=>{
    if(!recording)return;
    const handler=(event:KeyboardEvent)=>{
      event.preventDefault();event.stopPropagation();
      if(event.key==="Escape"){setRecording(null);setMessage("Recording cancelled.");return;}
      const binding=bindingFromEvent(event);
      if(!binding){setMessage("Press a key combination, not a modifier by itself.");return;}
      const conflict=findShortcutConflict(binding,recording,shortcuts);
      if(conflict){setMessage("That combination is already assigned to "+conflict.label+". Choose another.");return;}
      onChange(withShortcutOverride(overrides,recording,binding));
      setMessage("Shortcut updated.");
      setRecording(null);
    };
    window.addEventListener("keydown",handler,true);
    return ()=>window.removeEventListener("keydown",handler,true);
  },[recording,overrides,onChange,shortcuts]);
  const entries=[
    ...shortcuts.map(shortcut=>({id:shortcut.id,category:shortcut.category,label:shortcut.label,
      keys:shortcut.bindings.map(binding=>formatBinding(binding,mac)),shortcut:true as const})),
    ...GESTURES.map(gesture=>({id:gesture.category+gesture.label,category:gesture.category,label:gesture.label,
      keys:[gesture.keys.replace("Mod",mac?"⌘":"Ctrl").replace("Alt",mac?"⌥":"Alt")],shortcut:false as const}))
  ];
  const filtered=entries.filter(entry=>(entry.label+" "+entry.category+" "+entry.keys.join(" ")).toLowerCase().includes(query.trim().toLowerCase()));
  const categories=["Document","Edit","Layers","Canvas","Workspace"];
  return <>
    <h2>Keyboard shortcuts</h2>
    <p className="sp-description">Record your own bindings. Conflicting combinations are rejected, and changes are saved with workspace settings.</p>
    <label className="sp-shortcut-search"><Search size={16}/><input value={query} placeholder="Search shortcuts…" aria-label="Search shortcuts" onChange={event=>setQuery(event.target.value)}/></label>
    {categories.map(category=>{
      const rows=filtered.filter(entry=>entry.category===category);
      return rows.length?<section className="sp-shortcut-group" key={category}>
        <h3>{category}</h3>
        {rows.map(row=>{
          if(!row.shortcut)return <div className="sp-shortcut-row" key={row.id}><span>{row.label}</span><span className="sp-shortcut-keys"><kbd>{row.keys[0]}</kbd></span></div>;
          const id=row.id as ShortcutId;
          return <div className="sp-shortcut-row sp-shortcut-edit-row" key={row.id}>
            <span className="sp-shortcut-action">{row.label}</span>
            <span className="sp-shortcut-keys">{row.keys.map((key,index)=><kbd key={index}>{key}</kbd>)}</span>
            <button className={"sp-record-button"+(recording===id?" recording":"")} onClick={()=>{setRecording(id);setMessage("Press the new key combination. Escape cancels.");}}>
              <Keyboard size={13}/>{recording===id?"Press keys":"Record"}
            </button>
          </div>;
        })}
      </section>:null;
    })}
    {!filtered.length&&<p className="sp-description">No shortcuts match your search.</p>}
    {message&&<p className="sp-shortcut-message" role="status">{message}</p>}
    <div className="sp-shortcut-footer">
      <span>Text fields keep standard editing shortcuts while focused.</span>
      <button className="sp-copy" onClick={()=>{onChange({});setRecording(null);setMessage("Default shortcuts restored.");}}><RotateCcw size={14}/> Reset all</button>
    </div>
  </>;
}
