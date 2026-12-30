import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { SYSTEM_FONT, UI_FONTS, uiFontStack, validUiFont } from "../../lib/ui-typography";

type LocalFontWindow = Window & {
  queryLocalFonts?: () => Promise<Array<{ family: string }>>;
};

export default function FontPicker({ value, families, onChange }: {
  value: string; families: string[]; onChange: (family: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [localFonts, setLocalFonts] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const all = useMemo(() => {
    const names = [...new Set([...families, ...localFonts, ...UI_FONTS, value])];
    return [SYSTEM_FONT, ...names.filter(n => n !== SYSTEM_FONT).sort((a,b) => a.localeCompare(b))];
  }, [families, localFonts, value]);
  const filtered = useMemo(() => all.filter(f => f.toLowerCase().includes(query.trim().toLowerCase())), [all, query]);
  const canLoad = typeof (window as LocalFontWindow).queryLocalFonts === "function";
  function close() { setOpen(false); trigger.current?.focus(); }
  function choose(font: string) { onChange(font); close(); }
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector(`[data-font-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);
  async function loadFonts() {
    const queryFonts = (window as LocalFontWindow).queryLocalFonts;
    if (!queryFonts) return;
    try {
      const fonts = await queryFonts.call(window);
      setLocalFonts([...new Set(fonts.map(f => f.family).filter(validUiFont))]);
      setMessage("Installed fonts loaded.");
    } catch { setMessage("Font access was unavailable. You can still choose from the list."); }
  }
  return <div className="sp-font-picker" data-open={open} ref={root} onKeyDown={event => {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive(i => Math.max(0, Math.min(filtered.length - 1, i + (event.key === "ArrowDown" ? 1 : -1))));
    }
    if (event.key === "Enter" && filtered[active] && event.target === search.current) {
      event.preventDefault(); choose(filtered[active]);
    }
  }}>
    <button ref={trigger} type="button" className="sp-font-trigger" aria-label="Interface font family"
      aria-haspopup="listbox" aria-expanded={open} onClick={() => {
        if (open) { close(); return; }
        setQuery(""); setMessage(""); setActive(Math.max(0, all.indexOf(value))); setOpen(true);
      }}>
      <span>{value}</span><ChevronDown size={16}/>
    </button>
    {open && <div className="sp-font-popover">
      <div className="sp-font-search"><Search size={16}/><input ref={search} value={query}
        placeholder="Search fonts…" aria-label="Search fonts" aria-controls="studio-font-list"
        onChange={e => {setQuery(e.target.value); setActive(0);}}/></div>
      <div ref={list} className="sp-font-list" id="studio-font-list" role="listbox" aria-label="Font families">
        {filtered.map((font, index) => <button key={font} type="button" role="option" aria-selected={font === value}
          data-font-index={index} className={index === active ? "highlighted" : ""}
          onMouseMove={() => setActive(index)} onClick={() => choose(font)}>
          <span style={{fontFamily:uiFontStack(font)}}>{font}</span>{font === value && <Check size={15}/>}
        </button>)}
        {!filtered.length && <p className="sp-font-empty">No matching fonts.</p>}
      </div>
      {canLoad && <div className="sp-font-footer"><button type="button" onClick={() => void loadFonts()}>Load installed fonts</button></div>}
      {message && <p className="sp-font-empty" role="status">{message}</p>}
      {validUiFont(query.trim()) && !all.some(f => f.toLowerCase() === query.trim().toLowerCase()) &&
        <div className="sp-font-footer"><button type="button" onClick={() => choose(query.trim())}>Use “{query.trim()}”</button></div>}
    </div>}
  </div>;
}
