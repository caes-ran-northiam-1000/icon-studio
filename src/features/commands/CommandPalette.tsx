import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Command, Search, X } from "lucide-react";

export interface PaletteCommand {
  id:string;
  label:string;
  category:string;
  description?:string;
  keywords?:string[];
  shortcut?:string;
  disabled?:boolean;
  disabledReason?:string;
  run:()=>void|Promise<void>;
}
interface Props { commands:PaletteCommand[]; close:()=>void }
export default function CommandPalette({commands,close}:Props) {
  const [query,setQuery]=useState("");
  const [active,setActive]=useState(0);
  const [recent,setRecent]=useState<string[]>(()=>{
    try {
      const value=JSON.parse(sessionStorage.getItem("icon-studio:recent-commands")??"[]");
      return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string").slice(0,8):[];
    } catch { return []; }
  });
  const input=useRef<HTMLInputElement>(null);
  const dialog=useRef<HTMLElement>(null);
  const restoreFocus=useRef<HTMLElement|null>(null);
  const remember=useCallback((id:string)=>{
    setRecent(current=>{
      const updated=[id,...current.filter(item=>item!==id)].slice(0,8);
      try { sessionStorage.setItem("icon-studio:recent-commands",JSON.stringify(updated)); } catch { /* Session storage is optional. */ }
      return updated;
    });
  },[]);
  const runEntry=useCallback((entry:PaletteCommand)=>{
    if(entry.disabled)return;
    remember(entry.id);close();void entry.run();
  },[remember,close]);
  const entries=useMemo(()=>{
    const q=query.trim().toLocaleLowerCase();
    const filtered=commands.filter(item=>{
      if(!q)return true;
      return [item.label,item.category,item.description??"",...(item.keywords??[])].join(" ").toLocaleLowerCase().includes(q);
    });
    if(!q)return [...filtered].sort((a,b)=>{
      const ar=recent.indexOf(a.id),br=recent.indexOf(b.id);
      if(ar<0&&br<0)return a.category.localeCompare(b.category)||a.label.localeCompare(b.label);
      if(ar<0)return 1;if(br<0)return -1;return ar-br;
    });
    return filtered;
  },[commands,query,recent]);
  const activeEntry=entries[Math.min(active,Math.max(0,entries.length-1))];
  useEffect(()=>{
    restoreFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    input.current?.focus();
    return ()=>restoreFocus.current?.focus();
  },[]);
  useEffect(()=>{setActive(0);},[query]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close();return;}
      if(event.key==="Tab"){
        const focusable=dialog.current?.querySelectorAll<HTMLElement>('input:not([disabled]),button:not([disabled]),[tabindex="0"]');
        if(focusable?.length){
          const first=focusable[0]!,last=focusable[focusable.length-1]!;
          if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
          else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
        }
        return;
      }
      if(event.key==="ArrowDown"||event.key==="ArrowUp"){
        event.preventDefault();
        const direction=event.key==="ArrowDown"?1:-1;
        setActive(current=>{
          if(!entries.length)return 0;
          for(let step=1;step<=entries.length;step++){
            const index=(current+direction*step+entries.length)%entries.length;
            if(!entries[index]!.disabled)return index;
          }
          return current;
        });
        return;
      }
      if(event.key==="Enter"&&activeEntry&&!activeEntry.disabled){
        event.preventDefault();runEntry(activeEntry);
      }
    };
    window.addEventListener("keydown",onKey,true);
    return ()=>window.removeEventListener("keydown",onKey,true);
  },[entries,activeEntry,close,runEntry]);
  return <div className="command-palette-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)close();}}>
    <section ref={dialog} className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="command-palette-search"><Search size={18}/><input ref={input} role="combobox" aria-label="Search commands"
        aria-expanded="true" aria-controls="command-palette-results" aria-activedescendant={activeEntry?("command-"+activeEntry.id):undefined}
        placeholder="Search actions, tools and settings…" value={query} onChange={event=>setQuery(event.target.value)}/>
        <kbd>ESC</kbd><button aria-label="Close command palette" onClick={close}><X size={16}/></button></div>
      <div id="command-palette-results" className="command-palette-results" role="listbox" aria-label="Available commands">
        {entries.map((item,index)=><button id={"command-"+item.id} key={item.id} role="option" aria-selected={index===active}
          className={"command-palette-item"+(index===active?" active":"")+(item.disabled?" disabled":"")}
          disabled={item.disabled} title={item.disabled?item.disabledReason:undefined}
          onMouseEnter={()=>setActive(index)} onClick={()=>runEntry(item)}>
          <span className="command-palette-item-icon"><Command size={14}/></span>
          <span className="command-palette-item-copy"><b>{item.label}</b><small>{item.description??item.category}{item.disabled&&item.disabledReason?" · "+item.disabledReason:""}</small></span>
          <span className="command-palette-item-meta">{item.shortcut&&<kbd>{item.shortcut}</kbd>}<small>{item.category}</small></span>
        </button>)}
        {!entries.length&&<div className="command-palette-empty">No commands match “{query}”. Try a different search.</div>}
      </div>
      <footer className="command-palette-footer"><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>↵</kbd> Run command</span><span><kbd>Esc</kbd> Close</span></footer>
    </section>
  </div>;
}
