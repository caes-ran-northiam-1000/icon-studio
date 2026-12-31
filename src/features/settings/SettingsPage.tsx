import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Clipboard, CaseSensitive, Keyboard, Info, LayoutGrid, Monitor, Moon, Settings2, Shapes, Sun, Workflow } from "lucide-react";
import { api } from "../../lib/bridge";
import ShortcutsPanel from "./ShortcutsPanel";
import FontPicker from "./FontPicker";
import { SYSTEM_FONT, FONT_WEIGHTS, WEIGHT_NAMES, uiFontStack } from "../../lib/ui-typography";
import type { ShortcutOverrides } from "../../lib/shortcuts";
import type { AppInfo } from "../../contracts";
import "./settings.css";

const tabs = [
  ["appearance", "Appearance", Sun],
  ["canvas", "Canvas", LayoutGrid],
  ["workflow", "Workflow", Workflow],
  ["shortcuts", "Shortcuts", Keyboard],
  ["info", "App info", Info],
] as const;

interface Props {
  initialTab?: "appearance" | "shortcuts";
  info: AppInfo | null;
  desktop: boolean;
  uiFont: string;
  setUiFont: (value: string) => void;
  uiWeight: number;
  setUiWeight: (value: number) => void;
  fontFamilies: string[];
  daylight: boolean;
  setDaylight: (value: boolean) => void;
  grid: boolean;
  setGrid: (value: boolean) => void;
  snap: boolean;
  setSnap: (value: boolean) => void;
  interval: number;
  setInterval: (value: number) => void;
  recovery: boolean;
  setRecovery: (value: boolean) => void;
  confirmNew: boolean;
  setConfirmNew: (value: boolean) => void;
  snapGuides:boolean;
  setSnapGuides:(value:boolean)=>void;
  shortcutOverrides: ShortcutOverrides;
  setShortcutOverrides: (value:ShortcutOverrides)=>void;
  close: () => void;
}

function Toggle({ label, description, checked, change }: {
  label: string; description: string; checked: boolean; change: (value: boolean) => void;
}) {
  return <label className="sp-option">
    <span><b>{label}</b><small>{description}</small></span>
    <input type="checkbox" role="switch" checked={checked} onChange={e => change(e.target.checked)} />
  </label>;
}

export default function SettingsPage(props: Props) {
  const [tab, setTab] = useState<typeof tabs[number][0]>(props.initialTab ?? "appearance");
  const [copyState, setCopyState] = useState("");
  const [weights, setWeights] = useState<number[]>(FONT_WEIGHTS);
  useEffect(() => {
    let active = true;
    if (!props.desktop || props.uiFont === SYSTEM_FONT) { setWeights(FONT_WEIGHTS); return; }
    void api.listFontWeights(props.uiFont).then(values => {
      if (!active) return;
      const available = values.filter(n => n >= 100 && n <= 900);
      setWeights(available.length ? available : FONT_WEIGHTS);
      if (available.length && !available.includes(props.uiWeight)) {
        props.setUiWeight(available.reduce((a,b) => Math.abs(a-props.uiWeight) <= Math.abs(b-props.uiWeight) ? a : b));
      }
    }).catch(() => { if (active) setWeights(FONT_WEIGHTS); });
    return () => { active = false; };
  }, [props.desktop, props.uiFont, props.uiWeight, props.setUiWeight]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const version = props.info?.version ?? "1.0.0";
  const details = [
    ["Application", "NorthPole Icon Studio"],
    ["Version", version],
    ["Bundle identifier", "com.northpoleiconstudio.app"],
    ["Environment", props.desktop ? "Desktop" : "Web workspace"],
    ["Rendering engine", props.info?.engine ?? "React / SVG browser renderer"],
    ["Project format", `Version ${props.info?.project_format ?? 2}`],
    ["Platform", navigator.platform || "Unknown"],
  ];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !(event.target instanceof Element && event.target.closest('.sp-font-picker[data-open="true"]'))) {
        event.stopImmediatePropagation(); props.close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [props.close]);
  async function copyInfo() {
    try {
      await navigator.clipboard.writeText(details.map(([key, value]) => `${key}: ${value}`).join("\n"));
      setCopyState("Copied");
    } catch { setCopyState("Could not copy"); }
  }
  return <div className="settings-page sp-page">
    <header className="sp-header">
      <button className="sp-back" onClick={props.close}><ArrowLeft size={17}/> Back to studio</button>
      <div className="sp-brand"><span className="brand-mark"><Shapes size={18}/></span><b>NorthPole Icon Studio</b></div>
      <button className="primary-button" onClick={props.close}>Done</button>
    </header>
    <div className="sp-scroll">
      <div className="sp-container">
        <div className="sp-heading"><div className="eyebrow"><Settings2 size={13}/> WORKSPACE</div>
          <h1>Settings</h1><p>Personalize your studio and manage your workflow.</p></div>
        <nav className="sp-tabs" role="tablist" aria-label="Settings categories">
          {tabs.map(([id, label, Icon], index) => <button key={id} ref={el => { tabRefs.current[index] = el; }}
            id={`settings-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls={`settings-panel-${id}`}
            tabIndex={tab === id ? 0 : -1} className={tab === id ? "active" : ""} onClick={() => {setTab(id); setCopyState("");}}
            onKeyDown={e => {
              if (!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
              e.preventDefault();
              const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length-1 :
                (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
              setTab(tabs[next][0]); tabRefs.current[next]?.focus();
            }}><Icon size={16}/>{label}</button>)}
        </nav>
        <section className="sp-panel" role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`}>
          {tab === "appearance" && <>
            <h2>Appearance</h2><p className="sp-description">Choose the color scheme for your workspace.</p>
            <div className="sp-theme-grid">
              {([["Light", true, Sun], ["Dark", false, Moon]] as const).map(([label, value, Icon]) =>
                <button key={label} className={props.daylight === value ? "selected" : ""} aria-pressed={props.daylight === value}
                  onClick={() => props.setDaylight(value)}>
                  <span className={`sp-theme-preview ${value ? "light" : "dark"}`}><i/><i/><i/></span>
                  <span className="sp-theme-label"><Icon size={16}/>{label}{props.daylight === value && <Check size={15}/>}</span>
                </button>)}
            </div>
            <div className="sp-typography">
              <div className="sp-type-heading"><span className="sp-type-icon"><CaseSensitive size={23}/></span>
                <div><h2>Typography</h2><p>Choose a typeface and preview it across the studio.</p></div></div>
              <div className="sp-type-row"><b>Font family</b>
                <FontPicker value={props.uiFont} families={props.fontFamilies} onChange={props.setUiFont}/>
              </div>
              <label className="sp-type-row"><b>Font variant</b>
                <select value={props.uiWeight} onChange={e => props.setUiWeight(Number(e.target.value))}>
                  {[...new Set([...weights, props.uiWeight])].sort((a,b)=>a-b).map(w=>
                    <option key={w} value={w}>{WEIGHT_NAMES[w] ?? `Weight ${w}`}</option>)}
                </select>
              </label>
              <div className="sp-type-preview" style={{fontFamily:uiFontStack(props.uiFont), fontWeight:props.uiWeight}}>
                The quick brown fox jumps over the lazy dog
              </div>
              <p className="sp-type-note">Applies to the interface. Icon text keeps its own font. Enter a local font name to use it.</p>
            </div>
          </>}
          {tab === "canvas" && <>
            <h2>Canvas</h2><p className="sp-description">Control guides and alignment while editing.</p>
            <Toggle label="Show canvas grid" description="Display an alignment grid over the artboard." checked={props.grid} change={props.setGrid}/>
            <Toggle label="Snap to canvas center" description="Align dragged objects to center guides. Hold Option to bypass snapping." checked={props.snap} change={props.setSnap}/>
            <Toggle label="Snap to document guides" description="Align object edges and centers to unlocked guides. Hold Option to bypass snapping." checked={props.snapGuides} change={props.setSnapGuides}/>
          </>}
          {tab === "workflow" && <>
            <h2>Workflow</h2><p className="sp-description">Manage document creation and recovery.</p>
            <label className="sp-option"><span><b>Autosave interval</b><small>Time between recovery snapshots.</small></span>
              <select value={props.interval} onChange={e => props.setInterval(Number(e.target.value))}>
                {[1,2,5,10,15,30].map(n => <option key={n} value={n}>Every {n} {n === 1 ? "minute" : "minutes"}</option>)}
              </select></label>
            <Toggle label="Ask before restoring" description="Confirm before restoring a recovery snapshot." checked={props.recovery} change={props.setRecovery}/>
            <Toggle label="Confirm before creating a new document" description="Warn when the current document may contain unsaved work." checked={props.confirmNew} change={props.setConfirmNew}/>
          </>}
          {tab === "shortcuts" && <ShortcutsPanel overrides={props.shortcutOverrides} onChange={props.setShortcutOverrides}/>}
          {tab === "info" && <>
            <div className="sp-about"><span className="sp-about-mark"><Shapes size={28}/></span>
              <div><h2>NorthPole Icon Studio</h2><p>Vector icon design workspace</p></div><span className="sp-version">v{version}</span></div>
            <div className="sp-info-heading"><Monitor size={16}/> Application details</div>
            <dl className="sp-details">{details.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
            <button className="sp-copy" onClick={() => void copyInfo()}><Clipboard size={15}/> {copyState || "Copy app information"}</button>
          </>}
        </section>
      </div>
    </div>
  </div>;
}
