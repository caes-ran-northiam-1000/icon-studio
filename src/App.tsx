import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Activity, ArrowDown, ArrowUp, CircleHelp, Copy, Download, Eye, FileImage,
  FolderOpen, Grid2X2, Layers3, MousePointer2, Plus, Redo2, Save, Search,
  Settings2, Shapes, Sparkles, Square, Trash2, Type, Undo2, Upload, WandSparkles, ChevronDown,
} from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { api, isDesktop } from "./lib/bridge";
import { localPreview } from "./lib/preview";
import { createLayer, starterDocument } from "./contracts";
import type { AppInfo, AssetEntry, IconDocument, Layer, PresetEntry, Shape } from "./contracts";

type Panel = "layers" | "presets" | "assets";
type ExportFormat = "png" | "svg" | "ico" | "icns";
type DragState = { pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number; scale: number; mode: "move" | "resize"; before: IconDocument };
const SHAPES: Shape[] = ["rounded", "squircle", "square", "circle", "diamond", "hexagon", "star", "badge", "none"];
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function mergeLayer(raw: Partial<Layer>, index: number): Layer {
  const base = createLayer(raw.name || `Layer ${index + 1}`);
  return {
    ...base, ...raw, id: raw.id || base.id,
    base: { ...base.base, ...(raw.base || {}),
      fill: { ...base.base.fill, ...(raw.base?.fill || {}) },
      border: { ...base.base.border, ...(raw.base?.border || {}) },
      padding: { ...base.base.padding, ...(raw.base?.padding || {}) } },
    overlay: { ...base.overlay, ...(raw.overlay || {}) },
    effects: { ...base.effects, ...(raw.effects || {}),
      shadow: { ...base.effects.shadow, ...(raw.effects?.shadow || {}) },
      transform: { ...base.effects.transform, ...(raw.effects?.transform || {}) } },
  };
}
function IconButton({ icon: Icon, label, onClick, disabled = false }: {
  icon: typeof Save; label: string; onClick: () => void; disabled?: boolean;
}) {
  return <button className="icon-button" title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon size={16}/></button>;
}

function App() {
  const [document, setDocument] = useState<IconDocument>(() => starterDocument());
  const [preview, setPreview] = useState("");
  const [presets, setPresets] = useState<PresetEntry[]>([]);
  const [assets, setAssets] = useState<AssetEntry[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [panel, setPanel] = useState<Panel>("layers");
  const [search, setSearch] = useState("");
  const [filePath, setFilePath] = useState<string | null>(null);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState<string | null>(null);
  const [desktop, setDesktop] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("png");
  const [exportSize, setExportSize] = useState(512);
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(false);
  const undoStack = useRef<IconDocument[]>([]);
  const redoStack = useRef<IconDocument[]>([]);
  const documentRef = useRef(document);
  const commandQueue = useRef<Promise<void>>(Promise.resolve());
  const revision = useRef(0);
  const dragRef = useRef<DragState | null>(null);
  documentRef.current = document;
  const selectedLayer = document.selected === null ? null : document.layers[document.selected] ?? null;

  const refreshPreview = useCallback(async (value: IconDocument) => {
    if (isDesktop()) {
      try { setPreview(await api.renderPreview()); return; } catch { /* local fallback keeps edits available */ }
    }
    setPreview(localPreview(value));
  }, []);

  useEffect(() => {
    const native = isDesktop();
    setDesktop(native);
    if (!native) {
      setPreview(localPreview(document));
      setStatus("Preview mode · launch the Tauri desktop app for native file operations");
      return;
    }
    let alive = true;
    (async () => {
      try {
        let doc = await api.getDocument();
        const recovery = await api.restoreAutosave();
        if (recovery) {
          if (window.confirm("Icon Studio found a recovery copy from an earlier session. Restore it?")) {
            doc = recovery;
          } else {
            await api.clearAutosave();
            await api.updateDocument(doc);
          }
        }
        const [builtins, userPresets, assetList, info, settings, recentProjects] = await Promise.all([
          api.listPresets(), api.listUserPresets(), api.listAssets(), api.appInfo(),
          api.getSettings(), api.listRecentProjects(),
        ]);
        if (!alive) return;
        setDocument(doc); setPresets([...userPresets, ...builtins]); setAssets(assetList);
        setAppInfo(info); setRecent(recentProjects);
        if (typeof settings.showGrid === "boolean") setShowGrid(settings.showGrid);
        await refreshPreview(doc);
        setStatus(recovery ? "Recovered unsaved work" : `Rust engine ${info.version} · Ready`);
      } catch (reason) {
        if (!alive) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        setPreview(localPreview(document));
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!desktop) return;
    const timer = window.setInterval(() => {
      void api.autosave(documentRef.current).then(() => setStatus("Recovery snapshot saved"))
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [desktop]);
  useEffect(() => {
    if (desktop) void api.setSettings({ showGrid }).catch(() => undefined);
  }, [showGrid, desktop]);

  const commit = useCallback((next: IconDocument, label = "Updated document", history = true, previous?: IconDocument) => {
    if (history) {
      undoStack.current.push(clone(previous ?? documentRef.current));
      if (undoStack.current.length > 150) undoStack.current.shift();
      redoStack.current = [];
    }
    next.document.modified_at = new Date().toISOString();
    documentRef.current = next; setDocument(next); setStatus(label); setError(null);
    if (isDesktop()) {
      const currentRevision = ++revision.current;
      commandQueue.current = commandQueue.current.then(async () => {
        const accepted = await api.updateDocument(next);
        if (revision.current === currentRevision) {
          documentRef.current = accepted; setDocument(accepted); await refreshPreview(accepted);
        }
      }).catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
        setPreview(localPreview(documentRef.current));
      });
    } else setPreview(localPreview(next));
  }, [refreshPreview]);

  const changeLayer = useCallback((mutate: (layer: Layer) => void, label: string) => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const next = clone(current);
    const layer = next.layers[current.selected];
    if (!layer || layer.locked) return;
    mutate(layer); commit(next, label);
  }, [commit]);

  const selectLayer = (index: number | null) => {
    const next = clone(documentRef.current); next.selected = index;
    documentRef.current = next; setDocument(next);
  };
  const undo = () => {
    const previous = undoStack.current.pop();
    if (!previous) return;
    redoStack.current.push(clone(documentRef.current)); commit(previous, "Undo", false);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(clone(documentRef.current)); commit(next, "Redo", false);
  };
  const newProject = () => {
    if (documentRef.current.layers.length && !window.confirm("Start a new icon? Unsaved changes in this document may be lost.")) return;
    setFilePath(null); undoStack.current = []; redoStack.current = [];
    if (desktop) void api.clearAutosave();
    commit(starterDocument(), "New document");
  };
  const openProject = async () => {
    if (!isDesktop()) { setStatus("Open project is available in the desktop application."); return; }
    try {
      const path = await open({ multiple: false, filters: [{ name: "Icon Studio project", extensions: ["icstudio", "json"] }] });
      if (typeof path !== "string") return;
      const doc = await api.openProject(path);
      documentRef.current = doc; setDocument(doc); setFilePath(path); undoStack.current = []; redoStack.current = [];
      await api.clearAutosave(); setRecent(await api.rememberProject(path));
      await refreshPreview(doc); setStatus(`Opened ${path.split(/[\\/]/).pop()}`); setError(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const saveProject = async () => {
    if (!isDesktop()) { setStatus("Save project is available in the desktop application."); return; }
    try {
      const path = filePath || await save({ defaultPath: `${documentRef.current.document.name.replace(/[^a-z0-9-_ ]/gi, "-")}.icstudio`,
        filters: [{ name: "Icon Studio project", extensions: ["icstudio"] }] });
      if (typeof path !== "string") return;
      const written = await api.saveProject(path, documentRef.current);
      setFilePath(written); setRecent(await api.rememberProject(written)); await api.clearAutosave();
      setStatus("Project saved"); setError(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const exportProject = async () => {
    if (!isDesktop()) { setStatus("Export is available in the desktop application."); return; }
    try {
      const extension = exportFormat;
      const path = await save({ defaultPath: `${documentRef.current.document.name.replace(/[^a-z0-9-_ ]/gi, "-")}.${extension}`,
        filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
      if (typeof path !== "string") return;
      const output = await api.exportFile(documentRef.current, path, exportFormat, exportSize);
      setStatus(`Exported ${output.split(/[\\/]/).pop()}`); setError(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const importAsset = async () => {
    if (!isDesktop()) { setStatus("Asset import is available in the desktop application."); return; }
    try {
      const path = await open({ multiple: false, filters: [{ name: "Images and vectors", extensions: ["svg","png","jpg","jpeg","bmp","ico"] }] });
      if (typeof path !== "string") return;
      await api.importAsset(path); setAssets(await api.listAssets()); setStatus("Asset imported");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const applyAsset = (asset: AssetEntry) => {
    if (!selectedLayer) { setStatus("Select a layer before applying an asset."); return; }
    changeLayer(layer => { layer.overlay.kind = "file"; layer.overlay.file_path = asset.path; }, `Applied ${asset.name}`);
    setPanel("layers");
  };
  const applyPreset = (preset: PresetEntry) => {
    const next = clone(documentRef.current);
    next.document.name = preset.name;
    next.layers = preset.layers.map((item, index) => mergeLayer(item, index));
    if (preset.canvas_size) next.document.canvas_size = preset.canvas_size;
    if (preset.background !== undefined) next.document.background = preset.background;
    next.selected = next.layers.length ? 0 : null;
    commit(next, `Applied ${preset.name}`); setPanel("layers");
  };
  const savePreset = async () => {
    if (!desktop) { setStatus("User presets are saved in the desktop application."); return; }
    const name = window.prompt("Name this preset", documentRef.current.document.name);
    if (!name?.trim()) return;
    try {
      await api.saveUserPreset(name.trim(), documentRef.current);
      setPresets([...(await api.listUserPresets()), ...(await api.listPresets())]);
      setPanel("presets"); setStatus(`Saved preset: ${name.trim()}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const addLayer = (shape: Shape = "rounded", text = false) => {
    const next = clone(documentRef.current);
    const layer = createLayer(text ? "Text" : `Layer ${next.layers.length + 1}`, shape);
    if (text) { layer.overlay.kind = "text"; layer.overlay.text = "Aa"; }
    next.layers.push(layer); next.selected = next.layers.length - 1;
    commit(next, text ? "Added text layer" : "Added shape");
  };
  const duplicateLayer = () => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const index = current.selected;
    const next = clone(current); const source = next.layers[index];
    if (!source) return;
    next.layers.splice(index + 1, 0, { ...clone(source), id: crypto.randomUUID(), name: `${source.name} copy` });
    next.selected = index + 1; commit(next, "Duplicated layer");
  };
  const removeLayer = () => {
    const current = documentRef.current;
    if (current.selected === null || current.layers[current.selected]?.locked) return;
    const index = current.selected;
    const next = clone(current); next.layers.splice(index, 1);
    next.selected = next.layers.length ? Math.min(index, next.layers.length - 1) : null;
    commit(next, "Deleted layer");
  };
  const moveLayer = (direction: -1 | 1) => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const from = current.selected, to = from + direction;
    const next = clone(current);
    if (to < 0 || to >= next.layers.length) return;
    [next.layers[from], next.layers[to]] = [next.layers[to], next.layers[from]];
    next.selected = to; commit(next, "Reordered layer");
  };

  const handleCanvasPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = documentRef.current;
    if (current.selected === null || !current.layers[current.selected] || event.button !== 0) return;
    const layer = current.layers[current.selected];
    if (layer.locked) return;
    const mode = (event.target as HTMLElement).closest(".resize-handle") ? "resize" : "move";
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      offsetX: layer.effects.transform.offset_x, offsetY: layer.effects.transform.offset_y,
      scale: layer.effects.transform.scale, mode, before: clone(current) };
    event.preventDefault();
  };
  const handleCanvasPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = clone(documentRef.current);
    if (next.selected === null) return;
    const layer = next.layers[next.selected];
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) / rect.width;
    const dy = (event.clientY - drag.startY) / rect.height;
    if (drag.mode === "move") {
      layer.effects.transform.offset_x = Math.max(-.5, Math.min(.5, drag.offsetX + dx));
      layer.effects.transform.offset_y = Math.max(-.5, Math.min(.5, drag.offsetY + dy));
    } else {
      layer.effects.transform.scale = Math.max(.1, Math.min(2, drag.scale + dx + dy));
    }
    documentRef.current = next; setDocument(next); setPreview(localPreview(next));
  };
  const finishCanvasPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    commit(clone(documentRef.current), "Moved canvas object", true, drag.before);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "s") { event.preventDefault(); void saveProject(); }
      if (modifier && event.key.toLowerCase() === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
      if (modifier && (event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey))) { event.preventDefault(); redo(); }
      if ((event.key === "Backspace" || event.key === "Delete") && !["INPUT","TEXTAREA","SELECT"].includes((event.target as HTMLElement).tagName)) { event.preventDefault(); removeLayer(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const filteredPresets = useMemo(() => presets.filter(p => `${p.name} ${p.category} ${p.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [presets, search]);
  const filteredAssets = useMemo(() => assets.filter(a => `${a.name} ${a.kind}`.toLowerCase().includes(search.toLowerCase())), [assets, search]);
  const reversedLayers = document.layers.map((layer, index) => ({ layer, index })).reverse();

  return (
    <div className="app-shell">
      <header className="titlebar">
        <div className="brand"><div className="brand-mark"><Shapes size={17}/></div><span>Icon Studio</span><span className="version">2.0</span></div>
        <div className="document-tab"><span className="tab-dot"/><span>{document.document.name}</span><span className="tab-dirty">●</span></div>
        <div className="title-actions">
          <IconButton icon={Undo2} label="Undo (⌘Z)" onClick={undo} disabled={!undoStack.current.length}/>
          <IconButton icon={Redo2} label="Redo (⇧⌘Z)" onClick={redo} disabled={!redoStack.current.length}/>
          <span className="title-separator"/>
          <button className="quiet-button" onClick={() => setShowGrid(v => !v)}><Grid2X2 size={15}/> Grid</button>
          <button className="primary-button" onClick={saveProject}><Save size={15}/> Save</button>
          <button className="export-button" onClick={exportProject}><Download size={15}/> Export</button>
        </div>
      </header>
      <div className="workspace">
        <nav className="tool-rail" aria-label="Tools">
          <div className="rail-group">
            <button className="tool active" title="Select"><MousePointer2 size={18}/></button>
            <button className="tool" title="Add shape" onClick={() => addLayer("rounded")}><Square size={18}/></button>
            <button className="tool" title="Add text" onClick={() => addLayer("none", true)}><Type size={18}/></button>
            <button className="tool" title="Assets" onClick={() => setPanel("assets")}><FileImage size={18}/></button>
          </div>
          <div className="rail-divider"/>
          <div className="rail-group">
            <button className="tool" title="Layers" onClick={() => setPanel("layers")}><Layers3 size={18}/></button>
            <button className="tool" title="Presets" onClick={() => setPanel("presets")}><WandSparkles size={18}/></button>
            <button className="tool" title="Asset library" onClick={() => setPanel("assets")}><Grid2X2 size={18}/></button>
          </div>
          <div className="rail-bottom"><button className="tool" title="Preferences"><Settings2 size={18}/></button><button className="tool" title="Help"><CircleHelp size={18}/></button></div>
        </nav>

        <aside className="left-panel">
          <div className="panel-heading">
            <div><div className="eyebrow">WORKSPACE</div><h2>{panel === "layers" ? "Layers" : panel === "presets" ? "Presets" : "Assets"}</h2></div>
            {panel === "layers" ? <IconButton icon={Plus} label="Add layer" onClick={() => addLayer()}/> :
              panel === "assets" ? <IconButton icon={Upload} label="Import asset" onClick={importAsset}/> :
              <IconButton icon={Save} label="Save current preset" onClick={savePreset}/>}
          </div>
          <div className="search-box"><Search size={15}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder={panel === "presets" ? "Search presets…" : panel === "assets" ? "Search assets…" : "Find a layer…"}/><kbd>⌘ K</kbd></div>
          {panel === "layers" && <div className="panel-content layer-list">
            <div className="section-caption">OBJECTS <span>{document.layers.length}</span></div>
            {reversedLayers.map(({layer,index}) => <button key={layer.id} className={`layer-row ${document.selected === index ? "selected" : ""}`} onClick={() => selectLayer(index)}>
              <span className="layer-thumb"><span style={{ background: layer.base.fill.color, borderRadius: layer.base.shape === "circle" ? "50%" : "5px" }}/></span>
              <span className="layer-label">{layer.name}</span>{layer.locked && <span className="layer-state">L</span>}
              <span className="layer-eye" onClick={e => { e.stopPropagation(); const next=clone(documentRef.current); next.layers[index].visible=!next.layers[index].visible; commit(next,"Changed visibility"); }}><Eye size={14}/></span>
            </button>)}
            {document.layers.length === 0 && <div className="empty-note">Your document is empty.<br/>Add a layer to begin.</div>}
            <div className="layer-actions"><IconButton icon={Plus} label="Add layer" onClick={() => addLayer()}/><IconButton icon={Copy} label="Duplicate layer" onClick={duplicateLayer} disabled={!selectedLayer}/><IconButton icon={ArrowUp} label="Move up" onClick={() => moveLayer(1)} disabled={!selectedLayer}/><IconButton icon={ArrowDown} label="Move down" onClick={() => moveLayer(-1)} disabled={!selectedLayer}/><IconButton icon={Trash2} label="Delete layer" onClick={removeLayer} disabled={!selectedLayer}/></div>
          </div>}
          {panel === "presets" && <div className="panel-content preset-list">
            <div className="section-caption">DESIGN STARTERS <span>{filteredPresets.length}</span></div>
            {filteredPresets.map(preset => <button className="preset-row" key={preset.id} onClick={() => applyPreset(preset)}>
              <span className="preset-preview"><span style={{background: preset.layers[0]?.base?.fill?.color || "#6877E8"}}><Sparkles size={18}/></span></span>
              <span className="preset-copy"><b>{preset.name}</b><small>{preset.category} · {preset.tags.slice(0,2).join(", ")}</small></span><ChevronDown size={13} className="preset-chevron"/>
            </button>)}
            {!filteredPresets.length && <div className="empty-note">{desktop ? "No matching presets found." : "Launch desktop to load the built-in preset library."}</div>}
          </div>}
          {panel === "assets" && <div className="panel-content asset-list">
            <div className="section-caption">YOUR LIBRARY <span>{filteredAssets.length}</span></div>
            <button className="import-card" onClick={importAsset}><Upload size={17}/><span><b>Import asset</b><small>SVG, PNG, JPEG, BMP or ICO</small></span><Plus size={15}/></button>
            {filteredAssets.map(asset => <button className="asset-row asset-row-button" key={asset.path} onClick={() => applyAsset(asset)}><FileImage size={17}/><span><b>{asset.name}</b><small>{asset.kind.toUpperCase()} · {Math.ceil(asset.size_bytes/1024)} KB</small></span></button>)}
            {!filteredAssets.length && <div className="empty-note">Imported assets will appear here.</div>}
          </div>}
          <div className="panel-footer"><span className="status-dot"/><span>{desktop ? "Local workspace" : "Browser preview"}</span><span className="panel-footer-right">{recent.length} recent</span></div>
        </aside>

        <main className="canvas-workspace">
          <div className="canvas-toolbar">
            <div className="canvas-breadcrumb"><span>Icon Studio</span><span>/</span><b>{document.document.name}</b></div>
            <div className="canvas-tools"><span className="canvas-dimensions">{document.document.canvas_size} × {document.document.canvas_size}</span><span className="toolbar-divider"/><button className="zoom-control" onClick={() => setZoom(v => Math.max(.25, Number((v-.1).toFixed(2))))}>−</button><span>{Math.round(zoom*100)}%</span><button className="zoom-control" onClick={() => setZoom(v => Math.min(2.5, Number((v+.1).toFixed(2))))}>+</button></div>
          </div>
          <div className={`canvas-stage ${showGrid ? "with-grid" : ""}`}>
            <div className="canvas-ruler ruler-top"><span>0</span><span>128</span><span>256</span><span>384</span><span>512</span></div>
            <div className="canvas-ruler ruler-left"><span>0</span><span>128</span><span>256</span><span>384</span><span>512</span></div>
            <div className="artboard-wrap" style={{ transform: `scale(${zoom})` }}>
              <div className="artboard" style={{ width: 420, height: 420 }}
                onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove}
                onPointerUp={finishCanvasPointer} onPointerCancel={finishCanvasPointer}>
                {preview ? <div className="artboard-svg" dangerouslySetInnerHTML={{ __html: preview }}/> : <div className="loading-canvas"><Activity size={20}/> Rendering…</div>}
                {showGrid && <div className="pixel-grid"/>}
                {selectedLayer && <div className="selection-outline"><i/><i/><i/><i className="resize-handle"/></div>}
              </div>
              <div className="artboard-label">{document.document.name} <span>{document.document.canvas_size}px</span></div>
            </div>
            <div className="canvas-hint"><MousePointer2 size={13}/> Drag to move · drag the corner handle to scale</div>
          </div>
          <footer className="canvas-status"><span><span className="status-dot"/> All changes local</span><span>{document.layers.length} objects</span><span>RGB · 8 bit</span><span className="canvas-status-spacer"/><span>Zoom {Math.round(zoom*100)}%</span></footer>
        </main>

        <aside className="inspector">
          <div className="panel-heading inspector-heading"><div><div className="eyebrow">PROPERTIES</div><h2>{selectedLayer ? selectedLayer.name : "Document"}</h2></div><IconButton icon={Settings2} label="Inspector settings" onClick={() => setStatus("Inspector settings")}/></div>
          <div className="inspector-scroll">
            <section className="inspector-section">
              <div className="inspector-section-title">Document <ChevronDown size={14}/></div>
              <label className="field-label">Name<input value={document.document.name} onChange={e => {const next=clone(documentRef.current); next.document.name=e.target.value; commit(next,"Renamed document");}}/></label>
              <label className="field-label">Canvas size<select value={document.document.canvas_size} onChange={e => {const next=clone(documentRef.current); next.document.canvas_size=Number(e.target.value); commit(next,"Changed canvas");}}>{[64,128,256,512,1024,2048].map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>
            </section>
            {selectedLayer && <>
              <section className="inspector-section">
                <div className="inspector-section-title">Appearance <ChevronDown size={14}/></div>
                <label className="field-label">Layer name<input value={selectedLayer.name} onChange={e => changeLayer(l => l.name=e.target.value,"Renamed layer")}/></label>
                <label className="field-label">Shape<select value={selectedLayer.base.shape} onChange={e => changeLayer(l => l.base.shape=e.target.value as Shape,"Changed shape")}>{SHAPES.map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></label>
                <label className="field-label color-field">Fill <span className="color-control"><input type="color" value={selectedLayer.base.fill.color.slice(0,7)} onChange={e => changeLayer(l => {l.base.fill.color=e.target.value;l.base.fill.gradient=null;},"Changed fill")}/><input value={selectedLayer.base.fill.color} onChange={e => changeLayer(l => {l.base.fill.color=e.target.value;l.base.fill.gradient=null;},"Changed fill")}/></span></label>
                <label className="field-label">Opacity <span className="field-value">{Math.round(selectedLayer.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.opacity*100} onChange={e => changeLayer(l => l.opacity=Number(e.target.value)/100,"Changed opacity")}/></label>
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Stroke <ChevronDown size={14}/></div>
                <label className="field-label">Color <span className="color-control"><input type="color" value={selectedLayer.base.border.color.slice(0,7)} onChange={e => changeLayer(l => l.base.border.color=e.target.value,"Changed stroke")}/><input value={selectedLayer.base.border.color} onChange={e => changeLayer(l => l.base.border.color=e.target.value,"Changed stroke")}/></span></label>
                <label className="field-label">Width <span className="field-value">{(selectedLayer.base.border.width*100).toFixed(1)}%</span><input type="range" min="0" max="25" step=".5" value={selectedLayer.base.border.width*100} onChange={e => changeLayer(l => l.base.border.width=Number(e.target.value)/100,"Changed stroke width")}/></label>
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Geometry <ChevronDown size={14}/></div>
                <label className="field-label">Padding <span className="field-value">{Math.round(selectedLayer.base.padding.amount*100)}%</span><input type="range" min="0" max="45" value={selectedLayer.base.padding.amount*100} onChange={e => changeLayer(l => l.base.padding.amount=Number(e.target.value)/100,"Changed padding")}/></label>
                <label className="field-label">Rotation <span className="field-value">{Math.round(selectedLayer.effects.transform.rotation)}°</span><input type="range" min="-180" max="180" value={selectedLayer.effects.transform.rotation} onChange={e => changeLayer(l => l.effects.transform.rotation=Number(e.target.value),"Rotated layer")}/></label>
                <label className="field-label">Scale <span className="field-value">{Math.round(selectedLayer.effects.transform.scale*100)}%</span><input type="range" min="10" max="200" value={selectedLayer.effects.transform.scale*100} onChange={e => changeLayer(l => l.effects.transform.scale=Number(e.target.value)/100,"Scaled layer")}/></label>
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Overlay <ChevronDown size={14}/></div>
                <label className="field-label">Content type<select value={selectedLayer.overlay.kind} onChange={e => changeLayer(l => l.overlay.kind=e.target.value as Layer["overlay"]["kind"],"Changed overlay")}>{["none","text","glyph","symbol","file"].map(k=><option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}</select></label>
                {selectedLayer.overlay.kind === "text" && <label className="field-label">Text (legacy max 3)<input maxLength={3} value={selectedLayer.overlay.text} onChange={e => changeLayer(l => l.overlay.text=e.target.value,"Edited text")}/></label>}
                {selectedLayer.overlay.kind === "glyph" && <label className="field-label">Glyph<input maxLength={2} value={selectedLayer.overlay.glyph} onChange={e => changeLayer(l => l.overlay.glyph=e.target.value,"Changed glyph")}/></label>}
                {selectedLayer.overlay.kind === "symbol" && <label className="field-label">Symbol<select value={selectedLayer.overlay.symbol} onChange={e => changeLayer(l => l.overlay.symbol=e.target.value,"Changed symbol")}>{["sparkle","check","plus","minus","cross","dot"].map(k=><option key={k}>{k}</option>)}</select></label>}
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Effects <ChevronDown size={14}/></div>
                <label className="switch-row"><span>Drop shadow</span><input type="checkbox" checked={selectedLayer.effects.shadow.enabled} onChange={e => changeLayer(l => l.effects.shadow.enabled=e.target.checked,"Toggled shadow")}/></label>
                <label className="field-label">Shadow blur <span className="field-value">{Math.round(selectedLayer.effects.shadow.blur*100)}%</span><input type="range" min="0" max="50" value={selectedLayer.effects.shadow.blur*100} onChange={e => changeLayer(l => l.effects.shadow.blur=Number(e.target.value)/100,"Changed shadow")}/></label>
              </section>
            </>}
            <section className="inspector-section">
              <div className="inspector-section-title">Export target <ChevronDown size={14}/></div>
              <label className="field-label">Format<select value={exportFormat} onChange={e => setExportFormat(e.target.value as ExportFormat)}>{["png","svg","ico","icns"].map(f=><option key={f}>{f}</option>)}</select></label>
              {exportFormat !== "svg" && <label className="field-label">Size<select value={exportSize} onChange={e => setExportSize(Number(e.target.value))}>{[16,32,48,64,128,256,512,1024].map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>}
              <button className="export-button export-wide" onClick={exportProject}><Download size={14}/> Export selected target</button>
            </section>
            {!selectedLayer && <div className="empty-inspector">Select a layer to edit its appearance, geometry and effects.</div>}
          </div>
          <div className="inspector-footer"><span className="status-dot"/>{status}</div>
        </aside>
      </div>
      <footer className="app-footer">
        <div className="footer-left"><span className="status-dot"/><span>{error ? "Needs attention" : desktop ? appInfo?.engine || "Rust backend" : "Interactive preview"}</span>{error && <span className="error-inline" title={error}>{error}</span>}</div>
        <div className="footer-right"><button onClick={newProject}><Plus size={13}/> New</button><button onClick={openProject}><FolderOpen size={13}/> Open</button><span className="footer-divider"/><span>{filePath ? filePath.split(/[\\/]/).pop() : "Unsaved project"}</span></div>
      </footer>
    </div>
  );
}
export default App;