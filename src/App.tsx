import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Activity, ArrowDown, ArrowUp, Circle, CircleHelp, CloudDownload, Command, Copy, ClipboardCopy, ClipboardPaste, Download, Eye, EyeOff, FileImage, History, Lock, MessageSquare, PenTool, Unlock,
  FolderOpen, Grid2X2, Layers2, Layers3, MousePointer2, PanelLeftClose, PanelLeftOpen, Plus, Redo2, Save, Search,
  Settings2, Shapes, Sparkles, Square, Trash2, Type, Undo2, Upload, WandSparkles, ChevronDown, SlidersHorizontal, BookOpen, LayoutGrid,
} from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, isDesktop } from "./lib/bridge";
import { localPreview } from "./lib/preview";
import { downloadBlob, svgToPng } from "./lib/browser-files";
import { bundledSymbols } from "./lib/bundled-assets";
import { hydrateBrowserAssets, importBrowserAsset, unpackBrowserPackage, deleteBrowserAsset, setBrowserAssetMetadata } from "./lib/browser-assets";
import { SYSTEM_FONT, validUiWeight, validUiFont, uiFontStack } from "./lib/ui-typography";
import { matchShortcut, shortcutLabel, resolveShortcuts, sanitizeShortcutOverrides, encodeShortcutOverrides, type ShortcutOverrides } from "./lib/shortcuts";
import SettingsPage from "./features/settings/SettingsPage";
import StudioWorkbench from "./features/studio/StudioWorkbench";
import { combineGeometry, geometryInLayerSpace, geometryPath, geometryBounds, layerBounds, layerGeometry, type BooleanOperation } from "./lib/vector-geometry";
import { listComponents as loadComponents, saveComponent as storeComponent, deleteComponent as deleteStoredComponent, refreshLinkedComponents } from "./lib/studio-storage";
import { bezierNodeMode, formatBezierPath, insertBezierNodeAt, moveBezierHandle, parseBezierPath, reverseBezierPath, setBezierNodeMode, splitSubpaths, replaceSubpath, type BezierNode, type BezierNodeMode } from "./lib/path-editor";
import { linearGradientAngleFromHandle, linearGradientEndpoints } from "./lib/gradient-editor";
import type { PathNode } from "./lib/path-editor";
import { createLayer, starterDocument } from "./contracts";
import { filterLayers } from "./lib/layer-filter";
import { captureLayerClipboard, pasteLayerClipboard, removeClipboardLayers, type LayerClipboard } from "./lib/layer-clipboard";
import { checkIconQuality, DEFAULT_QUALITY_OPTIONS, normalizeQualityOptions, type QualityOptions } from "./lib/quality-checker";
import { clearBrowserRecovery, loadBrowserRecovery, saveBrowserRecovery, type BrowserRecoverySnapshot } from "./lib/browser-recovery";
import { addCanvasGuide, moveCanvasGuide, removeCanvasGuide, setCanvasGuideLocked, snapBoundsToGuides } from "./lib/guides";
import { filterAndSortAssets, type AssetSort } from "./lib/asset-library";
import { paginateItems } from "./lib/pagination";
import { importSvgDocument } from "./lib/svg-import";
import { detachChangedColorStyleLinks } from "./lib/shared-color-styles";
import CommandPalette from "./features/commands/CommandPalette";
import type { PaletteCommand } from "./features/commands/CommandPalette";
import type { AppInfo, Artboard, AssetEntry, CanvasGuide, GlyphEntry, Gradient, Group, IconDocument, IconifyAttribution, IconifySearchResult, Layer, PresetEntry, Shape, SymbolEntry, UserComponent } from "./contracts";

type Panel = "layers" | "presets" | "assets" | "iconify" | "quality";
type ExportFormat = "png" | "svg" | "ico" | "icns";
type DragState = { pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number; scale: number; layerIds: string[]; canvasWidth: number; canvasHeight: number; mode: "move" | "resize"; before: IconDocument; groupId: string | null };
type PathDragState = { pointerId: number; index: number; handle: "node" | "in" | "out"; nodes: BezierNode[]; closed: boolean; before: IconDocument; moved: boolean };
type GradientDragState = { pointerId: number; handle: "center" | "radius" | "linear-start" | "linear-end"; start: Gradient; before: IconDocument; moved: boolean };
const SHAPES: Shape[] = ["rounded", "squircle", "square", "circle", "diamond", "hexagon", "star", "badge", "path", "none"];
const bundledPacks = import.meta.glob<{default: {pack:string; title:string; presets: Array<{name:string; description:string; tags:string[]; layers: Array<Partial<Layer>>}>}}>("../data/presets/*.json", { eager:true });
const browserPresets: PresetEntry[] = Object.values(bundledPacks).flatMap(({default: pack}) =>
  pack.presets.map((preset,index)=>({...preset, id:`${pack.pack}-${index}`, pack:pack.pack, category:pack.title}))
);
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
function PresetThumbnail({preset}: {preset: PresetEntry}) {
  const src = useMemo(()=>{
    const doc=starterDocument();
    doc.layers=preset.layers.map(mergeLayer);
    doc.groups=preset.groups ?? [];
    if(preset.canvas_size) doc.document.canvas_size=preset.canvas_size;
    if(preset.background !== undefined) doc.document.background=preset.background;
    return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(localPreview(doc));
  },[preset]);
  return <img src={src} alt="" loading="lazy"/>;
}
function InspectorSection({ title, children, initialOpen = false }: { title: string; children: React.ReactNode; initialOpen?: boolean }) {
  return <details className="inspector-section" open={initialOpen}>
    <summary className="inspector-section-title">{title}<ChevronDown size={15}/></summary>
    <div className="inspector-section-body">{children}</div>
  </details>;
}
function IconButton({ icon: Icon, label, onClick, disabled = false }: {
  icon: typeof Save; label: string; onClick: () => void; disabled?: boolean;
}) {
  return <button className="icon-button" title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon size={16}/></button>;
}

function App() {
  const [document, setDocument] = useState<IconDocument>(() => starterDocument());
  const [preview, setPreview] = useState("");
  const [presets, setPresets] = useState<PresetEntry[]>(()=>isDesktop() ? [] : browserPresets);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const assetInputRef = useRef<HTMLInputElement>(null);
  const [assets, setAssets] = useState<AssetEntry[]>([]);
  const [selectedAssetPaths,setSelectedAssetPaths]=useState<string[]>([]);
  const [assetCategoryFilter,setAssetCategoryFilter]=useState("all");
  const [assetKindFilter,setAssetKindFilter]=useState("all");
  const [assetSort,setAssetSort]=useState<AssetSort>("name-asc");
  const [assetPage,setAssetPage]=useState(0);
  const [assetPageSize,setAssetPageSize]=useState(50);
  const [glyphs, setGlyphs] = useState<GlyphEntry[]>([]);
  const [fontFamilies, setFontFamilies] = useState<string[]>([]);
  const [symbols, setSymbols] = useState<SymbolEntry[]>(()=>isDesktop()?[]:bundledSymbols);
  const [iconifyQuery, setIconifyQuery] = useState("");
  const [iconifyResults, setIconifyResults] = useState<IconifySearchResult[]>([]);
  const [iconifyAttributions, setIconifyAttributions] = useState<IconifyAttribution[]>([]);
  const [components, setComponents] = useState<UserComponent[]>([]);
  const [layerClipboard, setLayerClipboard] = useState<LayerClipboard | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>([]);
  const [iconifyBusy, setIconifyBusy] = useState(false);
  const [platformPreview, setPlatformPreview] = useState<"neutral" | "ios" | "android" | "windows">("neutral");
  const [recent, setRecent] = useState<string[]>([]);
  const [showRecent, setShowRecent] = useState(false);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [panel, setPanel] = useState<Panel>("layers");
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState<string | null>(null);
  const [desktop, setDesktop] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("png");
  const [exportSize, setExportSize] = useState(512);
  const [zoom, setZoom] = useState(1);
  const [canvasOffset, setCanvasOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panRef = useRef<{pointerId:number; lastX:number; lastY:number; offsetX:number; offsetY:number} | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [snapToCenter, setSnapToCenter] = useState(true);
  const [snapToGuides, setSnapToGuides] = useState(true);
  const [snapGuides, setSnapGuides] = useState({x:false,y:false});
  const [autosaveIntervalMinutes, setAutosaveIntervalMinutes] = useState(2);
  const [confirmBeforeNew, setConfirmBeforeNew] = useState(true);
  const [askBeforeRecovery, setAskBeforeRecovery] = useState(true);
  const [daylightMode, setDaylightMode] = useState(true);
  const [uiFont, setUiFont] = useState(SYSTEM_FONT);
  const [uiWeight, setUiWeight] = useState(400);
  const [shortcutOverrides, setShortcutOverrides] = useState<ShortcutOverrides>({});
  const activeShortcuts = useMemo(() => resolveShortcuts(shortcutOverrides), [shortcutOverrides]);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [browserRecoveryCandidate,setBrowserRecoveryCandidate]=useState<BrowserRecoverySnapshot|null>(null);
  const [dismissedQualityIds, setDismissedQualityIds] = useState<string[]>([]);
  const [qualityOptions,setQualityOptions]=useState<Required<QualityOptions>>(DEFAULT_QUALITY_OPTIONS);
  const [editingGradient, setEditingGradient] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"layer" | "document" | "export">("layer");
  const [showPreferences, setShowPreferences] = useState(false);
  const [showStudio, setShowStudio] = useState(false);
  const [studioSection,setStudioSection]=useState<"vector"|"review"|"export">("vector");
  const [settingsTab, setSettingsTab] = useState<"appearance"|"shortcuts">("appearance");
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(true);
  const [isDirty, setIsDirty] = useState(true);
  const editVersion = useRef(0);
  const [settingsReady, setSettingsReady] = useState(false);
  const undoStack = useRef<IconDocument[]>([]);
  const redoStack = useRef<IconDocument[]>([]);
  const documentRef = useRef(document);
  const commandQueue = useRef<Promise<void>>(Promise.resolve());
  const syncTimer = useRef<number | null>(null);
  const syncPending = useRef<IconDocument | null>(null);
  const revision = useRef(0);
  const autosaveInFlight = useRef<Promise<void> | null>(null);
  const dirtyRef = useRef(isDirty);
  const allowCloseRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const marqueeRef = useRef<{pointerId:number;x:number;y:number;add:boolean}|null>(null);
  const [marquee,setMarquee] = useState<{left:number;top:number;width:number;height:number}|null>(null);
  const qualityProjectKey = "icon-studio:dismissed-quality:" + (document.document.id ?? document.document.name);
  const qualityOptionsKey = "icon-studio:quality-options:" + (document.document.id ?? document.document.name);
  const qualityDismissalKeyRef=useRef<string|null>(null);
  const qualityOptionsKeyRef=useRef<string|null>(null);
  useEffect(()=>{
    let restored:string[]=[];
    try {
      const value=JSON.parse(localStorage.getItem(qualityProjectKey)??"[]");
      if(Array.isArray(value))restored=value.filter((id):id is string=>typeof id==="string");
    } catch { /* A storage failure only resets dismissals, never artwork. */ }
    qualityDismissalKeyRef.current=qualityProjectKey;
    setDismissedQualityIds(restored);
  },[qualityProjectKey]);
  useEffect(()=>{
    if(qualityDismissalKeyRef.current!==qualityProjectKey)return;
    try { localStorage.setItem(qualityProjectKey,JSON.stringify(dismissedQualityIds)); } catch { /* Storage may be disabled. */ }
  },[qualityProjectKey,dismissedQualityIds]);
  useEffect(()=>{
    let restored:Required<QualityOptions>=DEFAULT_QUALITY_OPTIONS;
    try { restored=normalizeQualityOptions(JSON.parse(localStorage.getItem(qualityOptionsKey)??"null")); }
    catch { restored=DEFAULT_QUALITY_OPTIONS; }
    qualityOptionsKeyRef.current=qualityOptionsKey;
    setQualityOptions(restored);
  },[qualityOptionsKey]);
  useEffect(()=>{
    if(qualityOptionsKeyRef.current!==qualityOptionsKey)return;
    try { localStorage.setItem(qualityOptionsKey,JSON.stringify(qualityOptions)); } catch { /* Storage may be disabled. */ }
  },[qualityOptionsKey,qualityOptions]);
  const pathDragRef = useRef<PathDragState | null>(null);
  const gradientDragRef = useRef<GradientDragState | null>(null);
  const guideDragRef = useRef<{pointerId:number;guideId:string;before:IconDocument}|null>(null);
  documentRef.current = document;
  dirtyRef.current = isDirty;
  const selectedLayer = document.selected === null ? null : document.layers[document.selected] ?? null;
  useEffect(() => {
    setSelectedLayerIds(current => {
      const valid = current.filter(id => document.layers.some(layer => layer.id === id));
      const active = document.selected === null ? null : document.layers[document.selected]?.id ?? null;
      if (active && !valid.includes(active)) return [active];
      if (valid.length) return valid;
      return active ? [active] : [];
    });
  }, [document.layers, document.selected]);
  useEffect(()=>{setEditingGradient(false);},[selectedLayer?.id]);
  const [subpathIndex,setSubpathIndex]=useState(0);
  const [splitSegmentIndex,setSplitSegmentIndex]=useState(0);
  useEffect(()=>{setSubpathIndex(0);setSplitSegmentIndex(0);},[selectedLayer?.id,selectedLayer?.base.custom_path]);
  const subpaths=selectedLayer?.base.shape==="path"?splitSubpaths(selectedLayer.base.custom_path):[];
  const activeSubpath=Math.min(subpathIndex,Math.max(0,subpaths.length-1));
  const editableBezierPath = subpaths[activeSubpath] ? parseBezierPath(subpaths[activeSubpath]) : null;

  const refreshPreview = useCallback(async (value: IconDocument) => {
    if (isDesktop()) {
      try { setPreview(await api.renderPreview()); return; } catch { /* local fallback keeps edits available */ }
    }
    setPreview(localPreview(value));
  }, []);

  // Coalesce fast inspector edits so one gesture does not enqueue dozens of
  // redundant IPC writes. React and the local preview remain immediate.
  const scheduleNativeSync = useCallback((value: IconDocument) => {
    syncPending.current = clone(value);
    if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      syncTimer.current = null;
      const snapshot = syncPending.current;
      syncPending.current = null;
      if (!snapshot) return;
      const scheduledRevision = revision.current;
      const pending = commandQueue.current.then(async () => {
        const accepted = await api.updateDocument(snapshot);
        if (revision.current === scheduledRevision && !syncPending.current) {
          documentRef.current = accepted;
          setDocument(accepted);
          await refreshPreview(accepted);
        }
      }).catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
        setPreview(localPreview(documentRef.current));
      });
      commandQueue.current = pending;
    }, 85);
  }, [refreshPreview]);

  const flushPendingSync = useCallback(async () => {
    if (syncTimer.current !== null) {
      window.clearTimeout(syncTimer.current);
      syncTimer.current = null;
    }
    syncPending.current = null;
    const snapshot = clone(documentRef.current);
    const targetRevision = revision.current;
    const pending = commandQueue.current.then(async () => {
      const accepted = await api.updateDocument(snapshot);
      if (revision.current === targetRevision) {
        documentRef.current = accepted;
        setDocument(accepted);
        await refreshPreview(accepted);
      }
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason));
      setPreview(localPreview(documentRef.current));
    });
    commandQueue.current = pending;
    await pending;
  }, [refreshPreview]);

  const cancelPendingSync = useCallback(async () => {
    if (syncTimer.current !== null) {
      window.clearTimeout(syncTimer.current);
      syncTimer.current = null;
    }
    syncPending.current = null;
    await commandQueue.current;
  }, []);

  useEffect(() => {
    const native = isDesktop();
    setDesktop(native);
    if (!native) {
      let alive=true;
      void (async()=>{
        let saved:Record<string,unknown>={};
        try {
          saved=JSON.parse(localStorage.getItem("northpole:settings")||"{}") as Record<string,unknown>;
          if (typeof saved.showGrid === "boolean") setShowGrid(saved.showGrid);
          if (typeof saved.snapToCenter === "boolean") setSnapToCenter(saved.snapToCenter);
          if (typeof saved.snapToGuides === "boolean") setSnapToGuides(saved.snapToGuides);
          if (typeof saved.daylightMode === "boolean") setDaylightMode(saved.daylightMode);
          if (validUiFont(saved.uiFont)) setUiFont(saved.uiFont);
          if (validUiWeight(saved.uiWeight)) setUiWeight(saved.uiWeight);
          if (typeof saved.confirmBeforeNew === "boolean") setConfirmBeforeNew(saved.confirmBeforeNew);
          if (typeof saved.askBeforeRecovery === "boolean") setAskBeforeRecovery(saved.askBeforeRecovery);
          if (typeof saved.autosaveIntervalMinutes === "number" && [1,2,5,10,15,30].includes(saved.autosaveIntervalMinutes)) setAutosaveIntervalMinutes(saved.autosaveIntervalMinutes);
          setShortcutOverrides(sanitizeShortcutOverrides(saved.shortcutOverrides));
        } catch { /* Keep defaults if browser settings storage is unavailable. */ }
        let doc=clone(documentRef.current);
        let recovery:BrowserRecoverySnapshot|null=null;
        try { recovery=await loadBrowserRecovery(); } catch(reason) {
          setError(reason instanceof Error?reason.message:String(reason));
        }
        if(!alive)return;
        if(recovery) {
          if(saved.askBeforeRecovery===false) {
            doc=clone(recovery.document);
            documentRef.current=doc;
            setDocument(doc);
            setIsDirty(true);
            editVersion.current+=1;
            setStatus("Recovered browser work");
          } else {
            setIsDirty(false);
            setBrowserRecoveryCandidate(recovery);
            setStatus("Browser recovery is available");
          }
        } else {
          setStatus("Browser workspace ready");
        }
        setSettingsReady(true);
        setPreview(localPreview(doc));
      })();
      return ()=>{alive=false;};
    }
    let alive = true;
    (async () => {
      try {
        const storedSettings = await api.getSettings();
        let doc = await api.getDocument();
        const recovery = await api.restoreAutosave();
        if (recovery) {
          if (storedSettings.askBeforeRecovery === false || window.confirm("NorthPole Icon Studio found a recovery copy from an earlier session. Restore it?")) {
            doc = recovery;
          } else {
            await api.clearAutosave();
            await api.updateDocument(doc);
          }
        }
        const [builtins, userPresets, assetList, glyphList, symbolList, fontList, attributionList, componentList, info, recentProjects] = await Promise.all([
          api.listPresets(), api.listUserPresets(), api.listAssets(), api.listGlyphs(), api.listSymbols(), api.listFonts(),
          api.listIconifyAttributions(), api.listComponents(), api.appInfo(), api.listRecentProjects(),
        ]);
        if (!alive) return;
        setDocument(doc); setIsDirty(false); editVersion.current = 0; setPresets([...userPresets, ...builtins]); setAssets(assetList);
        setGlyphs(glyphList); setSymbols(symbolList); setFontFamilies(fontList); setIconifyAttributions(attributionList); setComponents(componentList);
        setAppInfo(info); setRecent(recentProjects);
        if (typeof storedSettings.showGrid === "boolean") setShowGrid(storedSettings.showGrid);
        if (typeof storedSettings.snapToCenter === "boolean") setSnapToCenter(storedSettings.snapToCenter);
        if (typeof storedSettings.snapToGuides === "boolean") setSnapToGuides(storedSettings.snapToGuides);
        if (typeof storedSettings.autosaveIntervalMinutes === "number") setAutosaveIntervalMinutes(Math.min(30,Math.max(1,storedSettings.autosaveIntervalMinutes)));
        if (typeof storedSettings.confirmBeforeNew === "boolean") setConfirmBeforeNew(storedSettings.confirmBeforeNew);
        if (typeof storedSettings.askBeforeRecovery === "boolean") setAskBeforeRecovery(storedSettings.askBeforeRecovery);
        setShortcutOverrides(sanitizeShortcutOverrides(storedSettings.shortcutOverrides));
        if (typeof storedSettings.daylightMode === "boolean") setDaylightMode(storedSettings.daylightMode);
        if (validUiFont(storedSettings.uiFont)) setUiFont(storedSettings.uiFont);
        if (validUiWeight(storedSettings.uiWeight)) setUiWeight(storedSettings.uiWeight);
        setSettingsReady(true);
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
    if (!settingsReady) return;
    const timer = window.setInterval(() => {
      // Do not overwrite an unresolved recovery candidate with the initial blank project.
      if (!isDirty || autosaveInFlight.current || browserRecoveryCandidate) return;
      const snapshot = clone(documentRef.current);
      const version = editVersion.current;
      const write = desktop?api.autosave(snapshot):saveBrowserRecovery(snapshot);
      const pending = write
        .then(() => { if (editVersion.current === version && isDirty) setStatus(desktop?"Recovery snapshot saved":"Browser recovery snapshot saved"); })
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
        .finally(() => { if (autosaveInFlight.current === pending) autosaveInFlight.current = null; });
      autosaveInFlight.current = pending;
    }, autosaveIntervalMinutes * 60_000);
    return () => window.clearInterval(timer);
  }, [desktop, settingsReady, autosaveIntervalMinutes, isDirty, browserRecoveryCandidate]);
  useEffect(() => {
    if (!settingsReady) return;
    const settings = { showGrid, snapToCenter, snapToGuides, autosaveIntervalMinutes, confirmBeforeNew, askBeforeRecovery, daylightMode, uiFont, uiWeight, shortcutOverrides:encodeShortcutOverrides(shortcutOverrides) };
    if (desktop) void api.setSettings(settings).catch(() => undefined);
    else {
      try { localStorage.setItem("northpole:settings", JSON.stringify(settings)); }
      catch { /* Browser storage may be unavailable. */ }
    }
  }, [showGrid, snapToCenter, snapToGuides, autosaveIntervalMinutes, confirmBeforeNew, askBeforeRecovery, daylightMode, uiFont, uiWeight, shortcutOverrides, desktop, settingsReady]);

  const commit = useCallback((next: IconDocument, label = "Updated document", history = true, previous?: IconDocument) => {
    if (history) {
      undoStack.current.push(clone(previous ?? documentRef.current));
      if (undoStack.current.length > 150) undoStack.current.shift();
      redoStack.current = [];
    }
    next.document.modified_at = new Date().toISOString();
    editVersion.current += 1; setIsDirty(true);
    documentRef.current = next; setDocument(next); setStatus(label); setError(null);
    setPreview(localPreview(next));
    if (isDesktop()) {
      revision.current += 1;
      scheduleNativeSync(next);
    }
  }, [refreshPreview, scheduleNativeSync]);

  const changeLayer = useCallback((mutate: (layer: Layer) => void, label: string) => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const next = clone(current);
    const layer = next.layers[current.selected];
    if (!layer || layer.locked) return;
    const group = layer.group_id ? next.groups.find(item => item.id === layer.group_id) : null;
    if (group?.locked) return;
    const previousLayer=clone(layer);
    mutate(layer);
    detachChangedColorStyleLinks(previousLayer,layer);
    commit(next, label);
  }, [commit]);

  const updatePathNode = (index: number, axis: "x" | "y", value: number) => {
    if (!Number.isFinite(value) || !editableBezierPath) return;
    const nodes = editableBezierPath.nodes.map(node => ({ ...node, inHandle: { ...node.inHandle }, outHandle: { ...node.outHandle } }));
    const node = nodes[index];
    if (!node) return;
    const coordinate = Math.max(-document.document.canvas_size, Math.min(document.document.canvas_size * 2, value));
    const delta = coordinate - node[axis];
    node[axis] = coordinate;
    node.inHandle[axis] += delta;
    node.outHandle[axis] += delta;
    changeLayer(layer => { layer.base.custom_path = replaceSubpath(layer.base.custom_path,activeSubpath,formatBezierPath(nodes, editableBezierPath.closed)); }, "Moved vector node");
  };
  const addPathNode = () => {
    if (!editableBezierPath) return;
    const maxSegment=editableBezierPath.closed?editableBezierPath.nodes.length-1:editableBezierPath.nodes.length-2;
    const index=Math.max(0,Math.min(maxSegment,splitSegmentIndex));
    const nodes=insertBezierNodeAt(editableBezierPath.nodes,editableBezierPath.closed,index);
    if(nodes.length===editableBezierPath.nodes.length)return;
    changeLayer(layer=>{layer.base.custom_path=replaceSubpath(layer.base.custom_path,activeSubpath,formatBezierPath(nodes,editableBezierPath.closed));},"Split vector segment");
  };
  const changePathNodeMode = (index:number,mode:BezierNodeMode) => {
    if(!editableBezierPath)return;
    const nodes=setBezierNodeMode(editableBezierPath.nodes,index,mode);
    changeLayer(layer=>{layer.base.custom_path=replaceSubpath(layer.base.custom_path,activeSubpath,formatBezierPath(nodes,editableBezierPath.closed));},"Changed Bézier node type");
  };
  const reversePathDirection = () => {
    if(!editableBezierPath)return;
    const nodes=reverseBezierPath(editableBezierPath.nodes);
    changeLayer(layer=>{layer.base.custom_path=replaceSubpath(layer.base.custom_path,activeSubpath,formatBezierPath(nodes,editableBezierPath.closed));},"Reversed vector path");
  };
  const removePathNode = (index: number) => {
    if (!editableBezierPath) return;
    const minimum = editableBezierPath.closed ? 3 : 2;
    if (editableBezierPath.nodes.length <= minimum) return;
    const nodes = editableBezierPath.nodes.filter((_, nodeIndex) => nodeIndex !== index);
    changeLayer(layer => { layer.base.custom_path = replaceSubpath(layer.base.custom_path,activeSubpath,formatBezierPath(nodes, editableBezierPath.closed)); }, "Removed vector node");
  };
  const togglePathClosure = () => {
    if (!editableBezierPath) return;
    changeLayer(layer => {
      layer.base.custom_path = replaceSubpath(layer.base.custom_path,activeSubpath,formatBezierPath(editableBezierPath.nodes, !editableBezierPath.closed));
    }, editableBezierPath.closed ? "Opened vector path" : "Closed vector path");
  };

  const selectLayer = (index: number | null, event?: React.MouseEvent<HTMLButtonElement>) => {
    const current = documentRef.current;
    if (index === null) {
      const next = clone(current);
      next.selected = null;
      documentRef.current = next;
      setDocument(next);
      setSelectedLayerIds([]);
      return;
    }
    const clicked = current.layers[index];
    if (!clicked) return;
    let ids = [...selectedLayerIds];
    if (event?.shiftKey) {
      const anchorId = current.selected === null ? undefined : current.layers[current.selected]?.id;
      const anchor = current.layers.findIndex(layer => layer.id === anchorId);
      const start = anchor < 0 ? index : Math.min(anchor, index);
      const end = anchor < 0 ? index : Math.max(anchor, index);
      ids = [...new Set([...ids, ...current.layers.slice(start, end + 1).map(layer => layer.id)])];
    } else if (event?.metaKey || event?.ctrlKey) {
      ids = ids.includes(clicked.id) ? ids.filter(id => id !== clicked.id) : [...ids, clicked.id];
    } else {
      ids = [clicked.id];
    }
    const activeId = ids.includes(clicked.id) ? clicked.id : ids[ids.length - 1] ?? null;
    const next = clone(current);
    next.selected = activeId === null ? null : next.layers.findIndex(layer => layer.id === activeId);
    documentRef.current = next;
    setDocument(next);
    setSelectedLayerIds(ids);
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
  useEffect(() => {
    if (!desktop) return;
    let unlisten: (() => void) | undefined;
    let active = true;
    void getCurrentWindow().onCloseRequested(async event => {
      if (allowCloseRef.current || !dirtyRef.current) return;
      event.preventDefault();
      const shouldClose = window.confirm(
        "This document has unsaved changes. Close NorthPole Icon Studio and keep a recovery snapshot?"
      );
      if (!shouldClose) return;
      try {
        await flushPendingSync();
        await autosaveInFlight.current?.catch(() => undefined);
        await api.autosave(clone(documentRef.current));
        allowCloseRef.current = true;
        await getCurrentWindow().close();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
        setStatus("Could not preserve recovery data; the app remains open");
      }
    }).then(dispose => {
      if (active) unlisten = dispose;
      else dispose();
    }).catch(reason => {
      setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [desktop, flushPendingSync]);

  const restoreBrowserRecovery = () => {
    if(!browserRecoveryCandidate)return;
    const recovered=clone(browserRecoveryCandidate.document);
    documentRef.current=recovered;
    setDocument(recovered);
    setIsDirty(true);
    editVersion.current+=1;
    setPreview(localPreview(recovered));
    setBrowserRecoveryCandidate(null);
    setStatus("Restored browser recovery");
    setError(null);
  };
  const discardBrowserRecovery = async () => {
    try {
      await clearBrowserRecovery();
      setBrowserRecoveryCandidate(null);
      setIsDirty(false);
      setStatus("Discarded browser recovery");
      setError(null);
    } catch(reason) {
      setError(reason instanceof Error?reason.message:String(reason));
    }
  };

  const newProject = async () => {
    if (confirmBeforeNew && isDirty && !window.confirm("Start a new icon? Unsaved changes in this document may be lost.")) return;
    if (desktop) {
      await autosaveInFlight.current?.catch(() => undefined);
      await cancelPendingSync();
      await api.clearAutosave();
    } else {
      await clearBrowserRecovery();
    }
    setBrowserRecoveryCandidate(null);
    setFilePath(null); setPanel("layers"); setInspectorTab("layer"); setCanvasOffset({x:0,y:0}); setZoom(1); undoStack.current = []; redoStack.current = [];
    commit(starterDocument(), "New document");
  };
  const openProject = async () => {
    if (!isDesktop()) { projectInputRef.current?.click(); return; }
    if (isDirty && !window.confirm("Discard unsaved changes and open another project?")) return;
    try {
      const path = await open({ multiple: false, filters: [{ name: "NorthPole Icon Studio project", extensions: ["icstudio", "json"] }] });
      if (typeof path !== "string") return;
      await autosaveInFlight.current?.catch(() => undefined);
      await cancelPendingSync();
      const doc = await api.openProject(path);
      documentRef.current = doc; setDocument(doc); setFilePath(path); setIsDirty(false); editVersion.current = 0; undoStack.current = []; redoStack.current = [];
      await api.clearAutosave(); setRecent(await api.rememberProject(path));
      await refreshPreview(doc); setStatus(`Opened ${path.split(/[\\/]/).pop()}`); setError(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const openRecentProject = async (path: string) => {
    if (!isDesktop()) return;
    if (isDirty && !window.confirm("Discard unsaved changes and open this recent project?")) return;
    try {
      await autosaveInFlight.current?.catch(() => undefined);
      await cancelPendingSync();
      const doc = await api.openProject(path);
      documentRef.current = doc; setDocument(doc); setFilePath(path); setIsDirty(false); editVersion.current = 0;
      undoStack.current = []; redoStack.current = [];
      await api.clearAutosave();
      setRecent(await api.rememberProject(path));
      await refreshPreview(doc);
      setStatus(`Opened ${path.split(/[\\/]/).pop()}`);
      setError(null); setShowRecent(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };

  const saveProject = async () => {
    if (!isDesktop()) {
      const snapshot = clone(documentRef.current);
      downloadBlob(new Blob([JSON.stringify(snapshot, null, 2)], {type:"application/json"}), `${snapshot.document.name || "Untitled"}.icstudio`);
      await clearBrowserRecovery();
      setBrowserRecoveryCandidate(null);
      setFilePath(`${snapshot.document.name || "Untitled"}.icstudio`); setIsDirty(false); setStatus("Project downloaded"); return;
    }
    try {
      const path = filePath || await save({ defaultPath: `${documentRef.current.document.name.replace(/[^a-z0-9-_ ]/gi, "-")}.icstudio`,
        filters: [{ name: "NorthPole Icon Studio project", extensions: ["icstudio"] }] });
      if (typeof path !== "string") return;
      await flushPendingSync();
      const versionAtSave = editVersion.current;
      const snapshot = clone(documentRef.current);
      const written = await api.saveProject(path, snapshot);
      setFilePath(written); setRecent(await api.rememberProject(written));
      if (editVersion.current === versionAtSave) {
        await autosaveInFlight.current?.catch(() => undefined);
        await api.clearAutosave();
        if (editVersion.current === versionAtSave) {
          setIsDirty(false);
          setStatus("Project saved");
        } else {
          await api.autosave(clone(documentRef.current));
          await flushPendingSync();
          setIsDirty(true);
          setStatus("Saved · newer edits remain unsaved");
        }
      } else {
        await flushPendingSync();
        setIsDirty(true);
        setStatus("Saved · newer edits remain unsaved");
      }
      setError(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const exportProject = async () => {
    if (!isDesktop()) {
      try {
        if (exportFormat !== "svg" && exportFormat !== "png") {
          setError("ICO and ICNS export requires the desktop app."); return;
        }
        const snapshot = clone(documentRef.current);
        const svg = localPreview(snapshot);
        const blob = exportFormat === "svg" ? new Blob([svg], {type:"image/svg+xml"}) : await svgToPng(svg, exportSize);
        downloadBlob(blob, `${snapshot.document.name || "Untitled"}.${exportFormat}`);
        setStatus(`Exported ${exportFormat.toUpperCase()}`); setError(null);
      } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      return;
    }
    try {
      const extension = exportFormat;
      const path = await save({ defaultPath: `${documentRef.current.document.name.replace(/[^a-z0-9-_ ]/gi, "-")}.${extension}`,
        filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
      if (typeof path !== "string") return;
      const output = await api.exportFile(documentRef.current, path, exportFormat, exportSize);
      setStatus(`Exported ${output.split(/[\\/]/).pop()}`); setError(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const openEditableSvg = (asset:AssetEntry,source:string)=>{
    if(!window.confirm("Convert the supported SVG shapes into editable layers? Unsupported features will be listed, and the original SVG will remain in the asset library as a hidden fallback layer."))return;
    try{
      const result=importSvgDocument(source,asset.name+".svg",asset.path);
      commit(result.document,"Imported SVG · "+result.imported+" editable shape(s)");
      setFilePath(null);setPanel("layers");setInspectorTab("layer");
      setError(result.unsupported.length
        ?result.unsupported.length+" SVG feature(s) were not converted. The original SVG is retained as a hidden fallback layer."
        :null);
      setStatus("Imported "+result.imported+" editable SVG shape(s)");
    }catch(error){setError(error instanceof Error?error.message:String(error));}
  };
  const importAsset = async () => {
    if (!isDesktop()) { assetInputRef.current?.click(); return; }
    try {
      const path = await open({ multiple: false, filters: [{ name: "Images and vectors", extensions: ["svg","png","jpg","jpeg","bmp","ico"] }] });
      if (typeof path !== "string") return;
      const asset=await api.importAsset(path);
      setAssets(await api.listAssets());setStatus("Asset imported");
      if(asset.kind==="svg")openEditableSvg(asset,await api.readAssetText(asset.path));
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const editSelectedAssetMetadata = async () => {
    const selected=assets.filter(asset=>selectedAssetPaths.includes(asset.path));
    if(!selected.length)return;
    const defaultCategory=selected[0]?.category||"Imported";
    const defaultTags=[...new Set(selected.flatMap(asset=>asset.tags??[]))].join(", ");
    const category=window.prompt("Apply category to "+selected.length+" selected assets",defaultCategory);
    if(category===null)return;
    const tags=window.prompt("Apply tags to selected assets, separated by commas",defaultTags);
    if(tags===null)return;
    const list=[...new Set(tags.split(",").map(tag=>tag.trim()).filter(Boolean))];
    if(!category.trim()||category.length>80||list.length>20||list.some(tag=>tag.length>40)){
      setError("Use a category up to 80 characters and up to 20 tags of 40 characters.");return;
    }
    let updated=0;
    try{
      for(const asset of selected){
        if(isDesktop())await api.setAssetMetadata(asset.path,category.trim(),list);
        else await setBrowserAssetMetadata(asset.path,category.trim(),list);
        updated++;
      }
      setAssets(isDesktop()?await api.listAssets():await hydrateBrowserAssets());
      setStatus("Updated metadata for "+updated+" assets");
      setSelectedAssetPaths([]);
      setError(null);
    }catch(reason){
      setAssets(isDesktop()?await api.listAssets():await hydrateBrowserAssets());
      setError("Updated "+updated+" of "+selected.length+" assets before the operation stopped: "+(reason instanceof Error?reason.message:String(reason)));
    }
  };
  const toggleAssetSelection = (path:string,selected:boolean) => {
    setSelectedAssetPaths(current=>selected?[...new Set([...current,path])]:current.filter(item=>item!==path));
  };
  const selectVisibleAssets = (selected:boolean) => {
    setSelectedAssetPaths(current=>selected?[...new Set([...current,...filteredAssets.map(asset=>asset.path)])]:current.filter(path=>!filteredAssets.some(asset=>asset.path===path)));
  };

  const editAssetMetadata = async (asset: AssetEntry) => {
    const category=window.prompt("Asset category",asset.category || "Imported");
    if(category===null) return;
    const tags=window.prompt("Tags, separated by commas",(asset.tags || []).join(", "));
    if(tags===null) return;
    const list=[...new Set(tags.split(",").map(tag=>tag.trim()).filter(Boolean))];
    if(!category.trim() || category.length>80 || list.length>20 || list.some(tag=>tag.length>40)){
      setError("Use a category up to 80 characters and up to 20 tags of 40 characters.");return;
    }
    try {
      if(isDesktop()){await api.setAssetMetadata(asset.path,category.trim(),list);setAssets(await api.listAssets());}
      else {await setBrowserAssetMetadata(asset.path,category.trim(),list);setAssets(await hydrateBrowserAssets());}
      setStatus("Asset details updated");
    } catch(reason){setError(reason instanceof Error ? reason.message : String(reason));}
  };
  const deleteAsset = async (asset: AssetEntry) => {
    const current = documentRef.current;
    const usedInDocuments = [current.layers,...current.artboards.map(board=>board.layers)]
      .some(layers=>layers.some(layer=>layer.overlay.kind==="file" && layer.overlay.file_path===asset.path));
    const usedInComponents = components.some(component=>component.layers.some(layer=>layer.overlay.kind==="file" && layer.overlay.file_path===asset.path));
    const usedInPresets = presets.some(preset=>preset.layers.some(layer=>layer.overlay?.kind==="file" && layer.overlay.file_path===asset.path));
    const used = usedInDocuments || usedInComponents || usedInPresets;
    const warning = used
      ? `“${asset.name}” is used by at least one artboard. Deleting it will leave a missing asset reference. Continue?`
      : `Delete “${asset.name}” from your local asset library?`;
    if (!window.confirm(warning)) return;
    try {
      if(isDesktop()){await api.deleteAsset(asset.path);setAssets(await api.listAssets());}
      else {await deleteBrowserAsset(asset.path);setAssets(await hydrateBrowserAssets());}
      setSelectedAssetPaths(paths=>paths.filter(path=>path!==asset.path));
      setStatus(`Deleted asset: ${asset.name}`);
    } catch(reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };

  const applyAsset = (asset: AssetEntry) => {
    if (!selectedLayer) { setStatus("Select a layer before applying an asset."); return; }
    changeLayer(layer => { layer.overlay.kind = "file"; layer.overlay.file_path = asset.path; }, `Applied ${asset.name}`);
    setPanel("layers");
  };
  const applyGlyph = (glyph: GlyphEntry) => {
    changeLayer(layer => { layer.overlay.kind = "glyph"; layer.overlay.glyph = glyph.character; }, `Applied ${glyph.name}`);
    setPanel("layers");
  };
  const applySymbol = (symbol: SymbolEntry) => {
    changeLayer(layer => { layer.overlay.kind = "file"; layer.overlay.file_path = symbol.path; }, `Applied ${symbol.name}`);
    setPanel("layers");
  };
  const searchIconify = async () => {
    if (iconifyQuery.trim().length < 2) { setStatus("Enter at least two characters to search Iconify."); return; }
    try {
      setIconifyBusy(true);
      setIconifyResults(await api.searchIconify(iconifyQuery.trim()));
      setStatus("Iconify search complete");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setIconifyBusy(false); }
  };
  const importIconify = async (item: IconifySearchResult) => {
    try {
      setIconifyBusy(true);
      const result = await api.importIconifyIcon(item.id);
      setAssets(await api.listAssets());
      setIconifyAttributions(await api.listIconifyAttributions());
      if (documentRef.current.selected !== null) {
        const next = clone(documentRef.current);
        next.layers[next.selected!].overlay.kind = "file";
        next.layers[next.selected!].overlay.file_path = result.path;
        commit(next, `Imported ${item.id}`);
      }
      setStatus(`Imported ${item.id} · ${result.attribution.license_spdx}`);
      setPanel("assets");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setIconifyBusy(false); }
  };

  const setGradientKind = (kind: "solid" | "linear" | "radial") => changeLayer(layer => {
    if (kind === "solid") { layer.base.fill.gradient = null; return; }
    const existing = layer.base.fill.gradient;
    if (existing) existing.kind = kind;
    else layer.base.fill.gradient = {
      kind, angle: 135, center_x: 0.5, center_y: 0.5, radius: 0.5,
      stops: [{ position: 0, color: layer.base.fill.color }, { position: 1, color: "#243B80" }],
    };
  }, "Changed fill type");
  const updateGradientStop = (index: number, update: (stop: NonNullable<Layer["base"]["fill"]["gradient"]>["stops"][number]) => void) =>
    changeLayer(layer => { const stop = layer.base.fill.gradient?.stops[index]; if (stop) update(stop); }, "Edited gradient");
  const addGradientStop = () => changeLayer(layer => {
    const gradient = layer.base.fill.gradient;
    if (gradient && gradient.stops.length < 16) gradient.stops.push({ position: 0.5, color: "#FFFFFF" });
  }, "Added gradient stop");
  const removeGradientStop = (index: number) => changeLayer(layer => {
    const gradient = layer.base.fill.gradient;
    if (gradient && gradient.stops.length > 2) gradient.stops.splice(index, 1);
  }, "Removed gradient stop");

  const snapshotArtboard = (source: IconDocument): Artboard => ({
    id: source.active_artboard_id, name: source.active_artboard_name,
    canvas_size: source.document.canvas_size, background: clone(source.document.background),
    selected: source.selected, layers: clone(source.layers), groups: clone(source.groups),
  });
  const addArtboard = () => {
    const next = clone(documentRef.current);
    next.artboards.push(snapshotArtboard(next));
    const base = createLayer("Background", "squircle");
    base.base.fill = clone(next.layers[0]?.base.fill ?? base.base.fill);
    next.active_artboard_id = crypto.randomUUID();
    next.active_artboard_name = `Artboard ${next.artboards.length + 1}`;
    next.document.canvas_size = 512;
    next.document.background = null;
    next.layers = [base]; next.groups = []; next.selected = 0;
    commit(next, "Added artboard");
  };
  const switchArtboard = (id: string) => {
    const next = clone(documentRef.current);
    if (id === next.active_artboard_id) return;
    const targetIndex = next.artboards.findIndex(board => board.id === id);
    if (targetIndex < 0) return;
    const target = next.artboards.splice(targetIndex, 1)[0];
    next.artboards.push(snapshotArtboard(next));
    next.active_artboard_id = target.id; next.active_artboard_name = target.name;
    next.document.canvas_size = target.canvas_size; next.document.background = target.background;
    next.layers = target.layers; next.groups = target.groups; next.selected = target.selected;
    commit(next, `Switched to ${target.name}`);
  };
  const renameArtboard = () => {
    const current = documentRef.current;
    const name = window.prompt("Artboard name", current.active_artboard_name);
    if (!name?.trim()) return;
    const next = clone(current); next.active_artboard_name = name.trim().slice(0, 80);
    commit(next, "Renamed artboard");
  };
  const deleteArtboard = () => {
    const current = documentRef.current;
    if (!current.artboards.length) { setStatus("This is the only artboard."); return; }
    if (!window.confirm(`Delete ${current.active_artboard_name}?`)) return;
    const next = clone(current);
    const removedId=next.active_artboard_id;
    const target = next.artboards.pop()!;
    if(next.family?.master_id===removedId) delete next.family;
    else if(next.family) next.family.variants=next.family.variants.filter(v=>v.board_id!==removedId);
    next.active_artboard_id = target.id; next.active_artboard_name = target.name;
    next.document.canvas_size = target.canvas_size; next.document.background = target.background;
    next.layers = target.layers; next.groups = target.groups; next.selected = target.selected;
    commit(next, "Deleted artboard");
  };

  const groupSelectedLayers = () => {
    const current = documentRef.current;
    const indices = selectedLayerIds.map(id => current.layers.findIndex(layer => layer.id === id)).filter(index => index >= 0).sort((a,b) => a-b);
    if (indices.length < 2) return;
    if (indices.some((index, position) => position > 0 && index !== indices[position - 1] + 1)) {
      setError("Group selection must be a contiguous range in the layer stack."); return;
    }
    const members = indices.map(index => current.layers[index]);
    if (members.some(layer => layer.locked || layer.group_id)) {
      setError("Unlock the selected layers and ungroup existing members before grouping them together."); return;
    }
    const next = clone(current), id = crypto.randomUUID();
    const layerIds = indices.map(index => next.layers[index].id);
    for (const index of indices) next.layers[index].group_id = id;
    next.groups.push({ id, name: "Group", visible: true, locked: false, opacity: 1,
      transform: { rotation: 0, scale: 1, offset_x: 0, offset_y: 0 }, layer_ids: layerIds });
    next.selected = indices[indices.length - 1];
    commit(next, `Grouped ${indices.length} layers`);
    setSelectedLayerIds(layerIds);
  };

  const groupWithPrevious = () => {
    const next = clone(documentRef.current);
    const index = next.selected;
    if (index === null || index < 1) return;
    const previous = next.layers[index - 1], selected = next.layers[index];
    if (!previous || !selected || previous.locked || selected.locked || previous.group_id || selected.group_id) return;
    const id = crypto.randomUUID();
    previous.group_id = id; selected.group_id = id;
    next.groups.push({ id, name: "Group", visible: true, locked: false, opacity: 1,
      transform: { rotation: 0, scale: 1, offset_x: 0, offset_y: 0 },
      layer_ids: [previous.id, selected.id] });
    commit(next, "Grouped two layers");
  };
  const ungroupSelected = () => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const next = clone(current);
    const layer = next.layers[next.selected!];
    if (!layer?.group_id) return;
    const group = next.groups.find(item => item.id === layer.group_id);
    if (!group) return;
    for (const id of group.layer_ids) {
      const member = next.layers.find(item => item.id === id);
      if (member) member.group_id = null;
    }
    next.groups = next.groups.filter(item => item.id !== group.id);
    commit(next, "Ungrouped layers");
  };
  useEffect(()=>{
    if(!isDesktop()){
      void loadComponents().then(setComponents).catch(()=>undefined);
      void hydrateBrowserAssets().then(entries=>{setAssets(entries);setPreview(localPreview(documentRef.current));}).catch(()=>undefined);
    }
  },[]);
  const saveReusableComponent = async () => {
    const current = documentRef.current;
    if (current.selected === null) { setStatus("Select a layer or group first."); return; }
    const layer = current.layers[current.selected];
    const group = layer.group_id ? current.groups.find(item => item.id === layer.group_id) ?? null : null;
    const layers = group
      ? group.layer_ids.map(id => current.layers.find(item => item.id === id)).filter((item): item is Layer => Boolean(item)).map(clone)
      : [{ ...clone(layer), group_id: null }];
    const linked=components.find(c=>c.id===layer.component_id);
    const name = window.prompt("Save reusable component as", linked?.name ?? group?.name ?? layer.name);
    if (!name?.trim()) return;
    try {
      const sourceGroup=group?clone(group):null;
      if(linked && linked.name.toLowerCase()===name.trim().toLowerCase()){
        const ids=new Map(layers.map(l=>[l.id,l.component_layer_id ?? l.id]));
        layers.forEach(l=>{l.id=ids.get(l.id)!;if(sourceGroup)l.group_id=sourceGroup.id;delete l.component_id;delete l.component_layer_id;});
        if(sourceGroup) sourceGroup.layer_ids=sourceGroup.layer_ids.map(id=>ids.get(id) ?? id);
      }
      await storeComponent(name.trim(), layers, sourceGroup);
      setComponents(await loadComponents());
      setStatus(`Saved reusable component: ${name.trim()}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const insertComponent = (component: UserComponent) => {
    const next = clone(documentRef.current);
    const idMap = new Map<string, string>();
    for (const layer of component.layers) idMap.set(layer.id, crypto.randomUUID());
    const inserted = component.layers.map(layer => {
      const copy = clone(layer);
      copy.id = idMap.get(layer.id)!;
      copy.component_id=component.id; copy.component_layer_id=layer.id;
      copy.group_id = component.group ? component.group.id : null;
      return copy;
    });
    next.layers.push(...inserted);
    if (component.group) {
      const group = clone(component.group);
      group.id = crypto.randomUUID();
      group.layer_ids = component.group.layer_ids.map(id => idMap.get(id)).filter((id): id is string => Boolean(id));
      next.layers.slice(-inserted.length).forEach(layer => { layer.group_id = group.id; });
      next.groups.push(group);
    }
    next.selected = next.layers.length - inserted.length;
    commit(next, `Inserted component: ${component.name}`);
    setPanel("layers");
  };
  const removeComponent = async (component: UserComponent) => {
    if (!window.confirm(`Delete reusable component “${component.name}”?`)) return;
    try {
      await deleteStoredComponent(component.id);
      setComponents(await loadComponents());
      setStatus(`Deleted component: ${component.name}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };

  const combineSelection = async (operation:BooleanOperation|"clip"|"unclip"|"align") => {
    if(operation==="align") {alignSelectionCenters();setShowStudio(false);return;}
    const current=clone(documentRef.current);
    const indices=current.layers.map((layer,index)=>selectedLayerIds.includes(layer.id)?index:-1).filter(i=>i>=0);
    if(operation==="unclip") {
      if(current.selected===null) return;
      current.layers[current.selected].base.clip_path="";
      commit(current,"Removed clipping");setShowStudio(false);return;
    }
    if(indices.length<2) throw new Error("Select at least two layers.");
    const layers=indices.map(i=>current.layers[i]);
    if(layers.some(l=>l.locked||!l.visible)) throw new Error("Select visible, unlocked shapes.");
    const size=current.document.canvas_size;
    const geometries=layers.map(l=>layerGeometry(l,size));
    if(geometries.some(g=>!g.length)) throw new Error("Select filled shapes.");
    if(operation==="clip") {
      if(layers.length!==2) throw new Error("Select exactly two shapes.");
      const path=geometryInLayerSpace(geometries[1],layers[0],size);
      if(path.length>8192) throw new Error("The clip path is too complex.");
      layers[0].base.clip_path=path; layers[1].visible=false;
      current.selected=indices[0];
      commit(current,"Clipped shape with hidden mask");setShowStudio(false);return;
    }
    const result=isDesktop()?await api.combineShapes(operation,geometries):combineGeometry(operation,geometries);
    const path=geometryPath(result);
    if(!path) throw new Error("The operation produced an empty shape.");
    if(path.length>8192) throw new Error("The resulting path is too complex. Try fewer shapes.");
    const base=clone(layers[0]);
    base.id=crypto.randomUUID();base.name=`${operation[0].toUpperCase()+operation.slice(1)} shape`;
    base.base.shape="path";base.base.custom_path=path;base.base.padding.amount=0;base.base.clip_path="";
    base.effects.transform={rotation:0,scale:1,offset_x:0,offset_y:0};
    delete base.component_id;delete base.component_layer_id;
    const remove=new Set(indices);
    current.layers=current.layers.filter((_,i)=>!remove.has(i));
    current.layers.splice(indices[0],0,base);current.selected=indices[0];
    commit(current,`Applied ${operation}`);setSelectedLayerIds([base.id]);setShowStudio(false);
  };
  const refreshComponents = async () => {
    try {
      const latest=await loadComponents();setComponents(latest);
      commit(refreshLinkedComponents(documentRef.current,latest),"Updated linked components");
    } catch(error){setError(error instanceof Error?error.message:String(error));}
  };
  const applyPreset = (preset: PresetEntry) => {
    const next = clone(documentRef.current);
    next.document.name = preset.name;
    next.layers = preset.layers.map((item, index) => mergeLayer(item, index));
    next.groups = clone(preset.groups ?? []);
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
    const layer = createLayer(text ? "Text" : shape === "path" ? "Vector path" : `Layer ${next.layers.length + 1}`, shape);
    if (text) { layer.overlay.kind = "text"; layer.overlay.text = "Aa"; }
    if (shape === "path") layer.base.custom_path = "M 72 72 L 440 72 L 256 440 Z";
    next.layers.push(layer); next.selected = next.layers.length - 1;
    commit(next, text ? "Added text layer" : "Added shape");
  };
  const copySelectedLayers = () => {
    try {
      const payload=captureLayerClipboard(documentRef.current,selectedLayerIds,selectedLayer?.id??null);
      setLayerClipboard(payload);setStatus("Copied "+payload.layers.length+" selected layer"+(payload.layers.length===1?"":"s"));setError(null);
    } catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
  };
  const cutSelectedLayers = () => {
    try {
      const payload=captureLayerClipboard(documentRef.current,selectedLayerIds,selectedLayer?.id??null);
      const next=removeClipboardLayers(documentRef.current,payload);
      setLayerClipboard(payload);commit(next,"Cut "+payload.layers.length+" selected layer"+(payload.layers.length===1?"":"s"));
      setSelectedLayerIds(next.selected===null?[]:[next.layers[next.selected].id]);
    } catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
  };
  const pasteCopiedLayers = () => {
    if(!layerClipboard)return;
    try {
      const result=pasteLayerClipboard(documentRef.current,layerClipboard);
      commit(result.document,"Pasted "+result.selectedIds.length+" layer"+(result.selectedIds.length===1?"":"s"));
      setSelectedLayerIds(result.selectedIds);setPanel("layers");setError(null);
    } catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
  };

  const duplicateLayer = () => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const index = current.selected;
    const next = clone(current);
    const source = next.layers[index];
    if (!source || source.locked) return;
    if (source.group_id) {
      const sourceGroup = next.groups.find(item => item.id === source.group_id);
      if (!sourceGroup || sourceGroup.locked) return;
      const positions = sourceGroup.layer_ids.map(id => next.layers.findIndex(layer => layer.id === id)).sort((a,b)=>a-b);
      if (!positions.length) return;
      const first = positions[0], last = positions[positions.length-1];
      const idMap = new Map<string,string>();
      for (const id of sourceGroup.layer_ids) idMap.set(id,crypto.randomUUID());
      const copies = sourceGroup.layer_ids.map(id => {
        const original = next.layers.find(layer => layer.id === id);
        if (!original) return null;
        return { ...clone(original), id: idMap.get(id)!, name: `${original.name} copy` };
      }).filter((layer): layer is Layer => layer !== null);
      const newGroupId = crypto.randomUUID();
      copies.forEach(layer => { layer.group_id = newGroupId; });
      const newGroup: Group = {
        ...clone(sourceGroup), id: newGroupId, name: `${sourceGroup.name} copy`,
        layer_ids: sourceGroup.layer_ids.map(id => idMap.get(id)!).filter(Boolean),
      };
      next.layers.splice(last+1,0,...copies);
      next.groups.push(newGroup);
      const selectedOffset = sourceGroup.layer_ids.indexOf(source.id);
      next.selected = last + 1 + Math.max(0,selectedOffset);
      commit(next,"Duplicated group");
      return;
    }
    const copy = { ...clone(source), id: crypto.randomUUID(), name: `${source.name} copy`, group_id: null };
    next.layers.splice(index + 1, 0, copy);
    next.selected = index + 1; commit(next, "Duplicated layer");
  };
  const removeLayer = () => {
    const current = documentRef.current;
    if (current.selected === null || current.layers[current.selected]?.locked) return;
    const index = current.selected;
    const next = clone(current);
    const selected = next.layers[index];
    if (selected?.group_id && next.groups.find(item=>item.id===selected.group_id)?.locked) return;
    const removed = next.layers.splice(index, 1)[0];
    if (removed?.group_id) {
      const group = next.groups.find(item => item.id === removed.group_id);
      if (group) {
        group.layer_ids = group.layer_ids.filter(id => id !== removed.id);
        if (group.layer_ids.length < 2) {
          for (const id of group.layer_ids) {
            const member = next.layers.find(item => item.id === id);
            if (member) member.group_id = null;
          }
          next.groups = next.groups.filter(item => item.id !== group.id);
        }
      }
    }
    next.selected = next.layers.length ? Math.min(index, next.layers.length - 1) : null;
    commit(next, "Deleted layer");
  };
  const removeSelectedLayers = () => {
    const current = documentRef.current;
    const ids = new Set(selectedLayerIds);
    if (ids.size < 2) { removeLayer(); return; }
    const selected = current.layers.filter(layer => ids.has(layer.id));
    if (selected.some(layer => layer.locked || (layer.group_id && current.groups.find(group => group.id === layer.group_id)?.locked))) {
      setError("Unlock all selected layers and groups before deleting the selection."); return;
    }
    const indices = current.layers.map((layer,index) => ids.has(layer.id) ? index : -1).filter(index => index >= 0);
    if (!indices.length) return;
    const next = clone(current);
    next.layers = next.layers.filter(layer => !ids.has(layer.id));
    for (const group of [...next.groups]) {
      group.layer_ids = group.layer_ids.filter(id => !ids.has(id));
      if (group.layer_ids.length < 2) {
        for (const id of group.layer_ids) {
          const remaining = next.layers.find(layer => layer.id === id);
          if (remaining) remaining.group_id = null;
        }
        next.groups = next.groups.filter(item => item.id !== group.id);
      }
    }
    const first = indices[0];
    next.selected = next.layers.length ? Math.min(first, next.layers.length - 1) : null;
    commit(next, `Deleted ${ids.size} layers`);
    setSelectedLayerIds(next.selected === null ? [] : [next.layers[next.selected].id]);
  };

  const duplicateSelectedLayers = () => {
    const current = documentRef.current;
    const indices = selectedLayerIds.map(id => current.layers.findIndex(layer => layer.id === id)).filter(index => index >= 0).sort((a,b) => a-b);
    if (indices.length < 2) { duplicateLayer(); return; }
    if (indices.some((index, position) => position > 0 && index !== indices[position - 1] + 1)) {
      setError("Duplicate selection must be a contiguous range in the layer stack."); return;
    }
    if (current.layers.length + indices.length > 200) { setError("A document can contain at most 200 layers."); return; }
    const selected = new Set(indices.map(index => current.layers[index].id));
    const selectedLayers = indices.map(index => current.layers[index]);
    if (selectedLayers.some(layer => layer.locked || (layer.group_id && current.groups.find(group => group.id === layer.group_id)?.locked))) {
      setError("Unlock all selected layers and groups before duplicating the selection."); return;
    }
    const groups = current.groups.filter(group => group.layer_ids.some(id => selected.has(id)));
    if (groups.some(group => group.layer_ids.some(id => !selected.has(id)))) {
      setError("Select every member of a group before duplicating the selection."); return;
    }
    const idMap = new Map<string,string>(), groupMap = new Map<string,string>();
    indices.forEach(index => idMap.set(current.layers[index].id, crypto.randomUUID()));
    groups.forEach(group => groupMap.set(group.id, crypto.randomUUID()));
    const copies = indices.map(index => {
      const original = current.layers[index], copy = clone(original);
      copy.id = idMap.get(original.id)!;
      copy.name = `${original.name} copy`;
      copy.group_id = original.group_id ? groupMap.get(original.group_id) ?? null : null;
      return copy;
    });
    const next = clone(current), last = indices[indices.length - 1];
    next.layers.splice(last + 1, 0, ...copies);
    for (const group of groups) {
      const duplicate = clone(group);
      duplicate.id = groupMap.get(group.id)!;
      duplicate.name = `${group.name} copy`;
      duplicate.layer_ids = group.layer_ids.map(id => idMap.get(id)!).filter(Boolean);
      next.groups.push(duplicate);
    }
    next.selected = last + 1;
    commit(next, `Duplicated ${indices.length} layers`);
    setSelectedLayerIds(copies.map(layer => layer.id));
  };

  const selectedTransformTargets = () => {
    const current=documentRef.current,size=current.document.canvas_size,seen=new Set<string>();
    return current.layers.filter(layer=>selectedLayerIds.includes(layer.id)).flatMap(layer=>{
      const group=layer.group_id?current.groups.find(item=>item.id===layer.group_id):null;
      if(layer.locked||group?.locked||!layer.visible||group?.visible===false)return [];
      const key=group?"group:"+group.id:"layer:"+layer.id;if(seen.has(key))return [];seen.add(key);
      const bounds=layerBounds(layer,current.groups,size);if(!bounds)return [];
      return [{key,layerId:layer.id,groupId:group?.id??null,centerX:(bounds.left+bounds.right)/2,centerY:(bounds.top+bounds.bottom)/2}];
    });
  };
  const applyTargetOffset = (target:{layerId:string;groupId:string|null},dx:number,dy:number,next:IconDocument) => {
    if(target.groupId){const group=next.groups.find(item=>item.id===target.groupId);if(group&&!group.locked){group.transform.offset_x+=dx;group.transform.offset_y+=dy;}}
    else {const layer=next.layers.find(item=>item.id===target.layerId);if(layer&&!layer.locked){layer.effects.transform.offset_x+=dx;layer.effects.transform.offset_y+=dy;}}
  };
  const alignSelectionCenters = () => {
    const targets=selectedTransformTargets();if(targets.length<2)return;
    const reference=targets[0]!,size=documentRef.current.document.canvas_size,next=clone(documentRef.current);
    for(const target of targets.slice(1))applyTargetOffset(target,(reference.centerX-target.centerX)/size,(reference.centerY-target.centerY)/size,next);
    commit(next,"Aligned selection centers");
  };
  const distributeSelection = (axis:"horizontal"|"vertical") => {
    const targets=selectedTransformTargets();
    if(targets.length<3){setStatus("Select at least three unlocked objects to distribute them.");return;}
    const ordered=[...targets].sort((a,b)=>axis==="horizontal"?a.centerX-b.centerX:a.centerY-b.centerY);
    const first=ordered[0]!,last=ordered[ordered.length-1]!,size=documentRef.current.document.canvas_size;
    const start=axis==="horizontal"?first.centerX:first.centerY,end=axis==="horizontal"?last.centerX:last.centerY,next=clone(documentRef.current);
    ordered.slice(1,-1).forEach((target,index)=>{
      const position=start+(end-start)*(index+1)/(ordered.length-1);
      const delta=(position-(axis==="horizontal"?target.centerX:target.centerY))/size;
      applyTargetOffset(target,axis==="horizontal"?delta:0,axis==="vertical"?delta:0,next);
    });
    commit(next,"Distributed selection "+axis);
  };

  const toggleLayerLock = () => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const next = clone(current);
    const layer = next.layers[next.selected!];
    if (!layer) return;
    if (layer.group_id && next.groups.find(item=>item.id===layer.group_id)?.locked) return;
    layer.locked = !layer.locked;
    commit(next, layer.locked ? "Locked layer" : "Unlocked layer");
  };

  const moveLayer = (direction: -1 | 1) => {
    const current = documentRef.current;
    if (current.selected === null) return;
    const from = current.selected;
    const next = clone(current);
    const selected = next.layers[from];
    if (!selected) return;
    if (selected.group_id) {
      const group = next.groups.find(item => item.id === selected.group_id);
      if (!group || group.locked) return;
      const positions = group.layer_ids.map(id => next.layers.findIndex(layer => layer.id === id)).sort((a,b)=>a-b);
      if (!positions.length || positions.some((value,index)=>index>0 && value!==positions[index-1]+1)) return;
      const first = positions[0], last = positions[positions.length-1];
      const neighbor = direction < 0 ? first - 1 : last + 1;
      if (neighbor < 0 || neighbor >= next.layers.length || next.layers[neighbor]?.group_id) return;
      if (direction < 0) {
        const item = next.layers.splice(neighbor,1)[0];
        next.layers.splice(last,0,item);
        next.selected = from - 1;
      } else {
        const item = next.layers.splice(neighbor,1)[0];
        next.layers.splice(first,0,item);
        next.selected = from + 1;
      }
      commit(next, "Reordered group");
      return;
    }
    const to = from + direction;
    if (to < 0 || to >= next.layers.length || next.layers[to]?.group_id) return;
    [next.layers[from], next.layers[to]] = [next.layers[to], next.layers[from]];
    next.selected = to; commit(next, "Reordered layer");
  };

  const startPathNodeDrag = (event: ReactPointerEvent<SVGCircleElement>, index: number, handle: "node" | "in" | "out" = "node") => {
    const group=selectedLayer?.group_id ? documentRef.current.groups.find(item=>item.id===selectedLayer.group_id) : null;
    if (!editableBezierPath || !selectedLayer || selectedLayer.locked || group?.locked || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pathDragRef.current = {
      pointerId:event.pointerId,index,handle,
      nodes:editableBezierPath.nodes.map(node=>({ ...node, inHandle:{...node.inHandle}, outHandle:{...node.outHandle} })),
      closed:editableBezierPath.closed,before:clone(documentRef.current),moved:false,
    };
  };
  const movePathNodeDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag=pathDragRef.current;
    if (!drag || drag.pointerId!==event.pointerId) return;
    const rect=event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const size=documentRef.current.document.canvas_size;
    const x=Math.max(-size,Math.min(size*2,(event.clientX-rect.left)/rect.width*size));
    const y=Math.max(-size,Math.min(size*2,(event.clientY-rect.top)/rect.height*size));
    const nodes=drag.nodes.map(node=>({ ...node, inHandle:{...node.inHandle}, outHandle:{...node.outHandle} }));
    const node=nodes[drag.index];
    if(!node)return;
    if(drag.handle==="node"){
      const dx=x-node.x,dy=y-node.y;
      node.x=x;node.y=y;
      node.inHandle.x+=dx;node.inHandle.y+=dy;
      node.outHandle.x+=dx;node.outHandle.y+=dy;
    }else{
      const moved=moveBezierHandle(drag.nodes,drag.index,drag.handle,{x,y});
      nodes.splice(0,nodes.length,...moved);
    }
    const next=clone(documentRef.current);
    if(next.selected===null || !next.layers[next.selected]) return;
    const base=next.layers[next.selected].base;
    base.custom_path=replaceSubpath(base.custom_path,activeSubpath,formatBezierPath(nodes,drag.closed));
    drag.moved=true;
    documentRef.current=next;setDocument(next);setPreview(localPreview(next));
  };
  const finishPathNodeDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag=pathDragRef.current;
    if(!drag || drag.pointerId!==event.pointerId) return;
    pathDragRef.current=null;
    if(!drag.moved) return;
    undoStack.current.push(drag.before);
    if(undoStack.current.length>150)undoStack.current.shift();
    redoStack.current=[];
    commit(clone(documentRef.current),"Moved vector node",false,drag.before);
  };

  const startGradientHandleDrag = (event: ReactPointerEvent<SVGCircleElement>, handle: GradientDragState["handle"]) => {
    const group=selectedLayer?.group_id ? documentRef.current.groups.find(item=>item.id===selectedLayer.group_id) : null;
    if (!selectedLayer || selectedLayer.locked || group?.locked || !selectedLayer.base.fill.gradient || event.button!==0) return;
    const expectedKind = handle === "center" || handle === "radius" ? "radial" : "linear";
    if (selectedLayer.base.fill.gradient.kind !== expectedKind) return;
    event.preventDefault();event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gradientDragRef.current={
      pointerId:event.pointerId,handle,start:clone(selectedLayer.base.fill.gradient),
      before:clone(documentRef.current),moved:false,
    };
  };
  const moveGradientHandleDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag=gradientDragRef.current;
    if(!drag || drag.pointerId!==event.pointerId) return;
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width || !rect.height) return;
    const next=clone(documentRef.current);
    if(next.selected===null || !next.layers[next.selected]) return;
    const layer=next.layers[next.selected];
    const gradient=layer.base.fill.gradient;
    if(!gradient) return;
    const size=next.document.canvas_size;
    const padding=layer.base.padding.amount;
    const objectSize=size*(1-padding*2);
    const x=(event.clientX-rect.left)/rect.width*size;
    const y=(event.clientY-rect.top)/rect.height*size;
    if(gradient.kind==="radial"){
      if(drag.handle==="center"){
        gradient.center_x=Math.max(0,Math.min(1,(x-padding*size)/objectSize));
        gradient.center_y=Math.max(0,Math.min(1,(y-padding*size)/objectSize));
      }else if(drag.handle==="radius"){
        const centerX=padding*size+drag.start.center_x*objectSize;
        gradient.radius=Math.max(.01,Math.min(1,Math.abs(x-centerX)/objectSize));
      }else return;
    }else{
      if(drag.handle!=="linear-start" && drag.handle!=="linear-end") return;
      const angle=linearGradientAngleFromHandle(drag.handle,{x,y},size,padding);
      if(angle===null) return;
      gradient.angle=angle;
    }
    drag.moved=true;
    documentRef.current=next;setDocument(next);setPreview(localPreview(next));
  };
  const finishGradientHandleDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag=gradientDragRef.current;
    if(!drag || drag.pointerId!==event.pointerId) return;
    gradientDragRef.current=null;
    if(!drag.moved) return;
    undoStack.current.push(drag.before);
    if(undoStack.current.length>150)undoStack.current.shift();
    redoStack.current=[];
    const label = drag.handle === "center" ? "Moved radial gradient center"
      : drag.handle === "radius" ? "Changed radial gradient radius" : "Adjusted linear gradient angle";
    commit(clone(documentRef.current),label,false,drag.before);
  };

  const nudgeSelection = (dx: number, dy: number) => {
    const current = documentRef.current, ids = new Set(selectedLayerIds);
    if (!ids.size) return;
    const next = clone(current), movedGroups = new Set<string>();
    let changed = false;
    for (const layer of next.layers) {
      if (!ids.has(layer.id) || layer.locked) continue;
      if (layer.group_id) {
        if (movedGroups.has(layer.group_id)) continue;
        const group = next.groups.find(item => item.id === layer.group_id);
        if (!group || group.locked) continue;
        group.transform.offset_x = group.transform.offset_x + dx;
        group.transform.offset_y = group.transform.offset_y + dy;
        movedGroups.add(group.id);
      } else {
        layer.effects.transform.offset_x = layer.effects.transform.offset_x + dx;
        layer.effects.transform.offset_y = layer.effects.transform.offset_y + dy;
      }
      changed = true;
    }
    if (changed) commit(next, "Nudged selection");
  };

  const handleStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest(".canvas-guide")) return;
    if (event.button === 0) {
      const stage=event.currentTarget, rect=stage.getBoundingClientRect();
      if(event.shiftKey && !(event.target as Element).closest(".resize-handle")) {
        event.preventDefault();stage.setPointerCapture(event.pointerId);
        const x=event.clientX-rect.left,y=event.clientY-rect.top;
        marqueeRef.current={pointerId:event.pointerId,x,y,add:event.metaKey||event.ctrlKey};
        setMarquee({left:x,top:y,width:0,height:0});return;
      }
      const board=stage.querySelector(".artboard")?.getBoundingClientRect();
      if(board?.width && !(event.target as Element).closest(".resize-handle")) {
        const current=documentRef.current,size=current.document.canvas_size;
        const x=(event.clientX-board.left)/board.width*size,y=(event.clientY-board.top)/board.height*size;
        for(let i=current.layers.length-1;i>=0;i--){
          const layer=current.layers[i];
          const group=layer.group_id?current.groups.find(item=>item.id===layer.group_id):null;
          if(!layer.visible||group?.visible===false)continue;
          try {
            const bounds=layerBounds(layer,current.groups,size);
            if(bounds && x>=bounds.left && x<=bounds.right && y>=bounds.top && y<=bounds.bottom) {
              if(!selectedLayerIds.includes(layer.id)) {
                const next=clone(current);next.selected=i;documentRef.current=next;setDocument(next);
                setSelectedLayerIds([layer.id]);
              }
              break;
            }
          } catch { /* Complex paths remain selectable in the layer list. */ }
        }
      }
      handleCanvasPointerDown(event);
      return;
    }
    if (event.button !== 1) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    panRef.current = {
      pointerId:event.pointerId,lastX:event.clientX,lastY:event.clientY,
      offsetX:canvasOffset.x,offsetY:canvasOffset.y,
    };
    setIsPanning(true);
  };
  const handleStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if(guideDragRef.current){moveCanvasGuideDrag(event);return;}
    const box=marqueeRef.current;
    if(box && box.pointerId===event.pointerId) {
      const rect=event.currentTarget.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
      setMarquee({left:Math.min(x,box.x),top:Math.min(y,box.y),width:Math.abs(x-box.x),height:Math.abs(y-box.y)});return;
    }
    if (dragRef.current) handleCanvasPointerMove(event);
    const pan=panRef.current;
    if(!pan || pan.pointerId!==event.pointerId) return;
    setCanvasOffset({
      x:pan.offsetX+event.clientX-pan.lastX,
      y:pan.offsetY+event.clientY-pan.lastY,
    });
  };
  const finishStagePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if(guideDragRef.current){finishCanvasGuideDrag(event);return;}
    const box=marqueeRef.current;
    if(box && box.pointerId===event.pointerId) {
      const stage=event.currentTarget.getBoundingClientRect(),board=event.currentTarget.querySelector(".artboard")?.getBoundingClientRect();
      if(board?.width) {
        const current=documentRef.current,size=current.document.canvas_size;
        const x=event.clientX-stage.left,y=event.clientY-stage.top;
        const left=(Math.min(x,box.x)+stage.left-board.left)/board.width*size;
        const right=(Math.max(x,box.x)+stage.left-board.left)/board.width*size;
        const top=(Math.min(y,box.y)+stage.top-board.top)/board.height*size;
        const bottom=(Math.max(y,box.y)+stage.top-board.top)/board.height*size;
        const hits=current.layers.filter(layer=>{
          const group=layer.group_id?current.groups.find(item=>item.id===layer.group_id):null;
          if(!layer.visible||layer.locked||group?.visible===false||group?.locked)return false;
          try {const b=layerBounds(layer,current.groups,size);return b&&b.right>=left&&b.left<=right&&b.bottom>=top&&b.top<=bottom;}
          catch {return false;}
        }).map(l=>l.id);
        const ids=box.add?[...new Set([...selectedLayerIds,...hits])]:hits;
        const next=clone(current);next.selected=ids.length?next.layers.findIndex(l=>l.id===ids[ids.length-1]):null;
        documentRef.current=next;setDocument(next);setSelectedLayerIds(ids);
      }
      marqueeRef.current=null;setMarquee(null);return;
    }
    if (dragRef.current) finishCanvasPointer(event);
    const pan=panRef.current;
    if(!pan || pan.pointerId!==event.pointerId) return;
    panRef.current=null;
    setIsPanning(false);
  };
  const startCanvasGuideDrag = (event:ReactPointerEvent<HTMLDivElement>,guide:CanvasGuide) => {
    if(event.button!==0||guide.locked)return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    guideDragRef.current={pointerId:event.pointerId,guideId:guide.id,before:clone(documentRef.current)};
  };
  const moveCanvasGuideDrag = (event:ReactPointerEvent<HTMLDivElement>) => {
    const drag=guideDragRef.current;
    if(!drag||drag.pointerId!==event.pointerId)return;
    const board=event.currentTarget.querySelector(".artboard")?.getBoundingClientRect();
    if(!board?.width||!board.height)return;
    const guide=documentRef.current.guides?.find(item=>item.id===drag.guideId);
    if(!guide||guide.locked)return;
    const position=guide.axis==="vertical"?(event.clientX-board.left)/board.width:(event.clientY-board.top)/board.height;
    const next=moveCanvasGuide(documentRef.current,guide.id,position);
    documentRef.current=next;setDocument(next);
  };
  const finishCanvasGuideDrag = (event:ReactPointerEvent<HTMLDivElement>) => {
    const drag=guideDragRef.current;
    if(!drag||drag.pointerId!==event.pointerId)return;
    guideDragRef.current=null;
    commit(clone(documentRef.current),"Moved canvas guide",true,drag.before);
  };
  const addGuide = (axis:CanvasGuide["axis"]) => {
    try { commit(addCanvasGuide(documentRef.current,axis),"Added "+axis+" guide"); }
    catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
  };
  const toggleGuideLock = (guide:CanvasGuide) => {
    try { commit(setCanvasGuideLocked(documentRef.current,guide.id,!guide.locked),guide.locked?"Unlocked guide":"Locked guide"); }
    catch(reason) { setError(reason instanceof Error?reason.message:String(reason)); }
  };
  const deleteGuide = (guide:CanvasGuide) => {
    commit(removeCanvasGuide(documentRef.current,guide.id),"Removed guide");
  };
  const handleStageWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width || !rect.height) return;
    const previous=zoom;
    const next=Math.max(.25,Math.min(2.5,previous*Math.exp(-event.deltaY*.0015)));
    if(next===previous) return;
    const anchorX=event.clientX-(rect.left+rect.width/2);
    const anchorY=event.clientY-(rect.top+rect.height/2);
    const ratio=next/previous;
    setCanvasOffset({
      x:anchorX+(canvasOffset.x-anchorX)*ratio,
      y:anchorY+(canvasOffset.y-anchorY)*ratio,
    });
    setZoom(next);
  };

  const handleCanvasPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = documentRef.current;
    if (current.selected === null || !current.layers[current.selected] || event.button !== 0) return;
    const layer = current.layers[current.selected];
    const group = layer.group_id ? current.groups.find(item => item.id === layer.group_id) ?? null : null;
    if (layer.locked || group?.locked) return;
    const transform = group?.transform ?? layer.effects.transform;
    const mode = (event.target as HTMLElement).closest(".resize-handle") ? "resize" : "move";
    const bounds = event.currentTarget.querySelector(".artboard")?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      offsetX: transform.offset_x, offsetY: transform.offset_y,
      scale: transform.scale, layerIds:selectedLayerIds.includes(layer.id)?[...selectedLayerIds]:[layer.id],
      canvasWidth: bounds.width, canvasHeight: bounds.height,
      mode, before: clone(current), groupId: group?.id ?? null };
    event.preventDefault();
  };
  const handleCanvasPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = clone(documentRef.current);
    if (next.selected === null) return;
    const layer = next.layers[next.selected];
    const transform = drag.groupId
      ? next.groups.find(item => item.id === drag.groupId)?.transform
      : layer.effects.transform;
    if (!transform) return;
    const dx = (event.clientX - drag.startX) / drag.canvasWidth;
    const dy = (event.clientY - drag.startY) / drag.canvasHeight;
    if (drag.mode === "move") {
      const rawX = drag.offsetX + dx;
      const rawY = drag.offsetY + dy;
      const centerSnapX = snapToCenter && !event.altKey && Math.abs(rawX) < 0.025;
      const centerSnapY = snapToCenter && !event.altKey && Math.abs(rawY) < 0.025;
      let moveX=(centerSnapX?0:rawX)-drag.offsetX,moveY=(centerSnapY?0:rawY)-drag.offsetY;
      let guideSnapX=false,guideSnapY=false;
      if(snapToGuides&&!event.altKey&&(drag.before.guides?.length??0)>0) {
        const size=drag.before.document.canvas_size;
        const bounds=drag.layerIds.map(id=>{
          const layer=drag.before.layers.find(item=>item.id===id);
          return layer?layerBounds(layer,drag.before.groups,size):null;
        }).filter((item):item is NonNullable<typeof item>=>Boolean(item));
        if(bounds.length){
          const combined={left:Math.min(...bounds.map(item=>item.left)),right:Math.max(...bounds.map(item=>item.right)),
            top:Math.min(...bounds.map(item=>item.top)),bottom:Math.max(...bounds.map(item=>item.bottom))};
          const snapped=snapBoundsToGuides(combined,drag.before.guides??[],dx,dy,size,8/Math.max(.25,zoom));
          if(snapped.snappedX){moveX=snapped.deltaX;guideSnapX=true;}
          if(snapped.snappedY){moveY=snapped.deltaY;guideSnapY=true;}
        }
      }
      const snapX=centerSnapX||guideSnapX,snapY=centerSnapY||guideSnapY;
      const groups=new Set<string>();
      for(const id of drag.layerIds) {
        const target=next.layers.find(l=>l.id===id),original=drag.before.layers.find(l=>l.id===id);
        if(!target||!original||target.locked) continue;
        if(target.group_id) {
          if(groups.has(target.group_id)) continue;
          const group=next.groups.find(g=>g.id===target.group_id),before=drag.before.groups.find(g=>g.id===target.group_id);
          if(group&&before&&!group.locked){group.transform.offset_x=before.transform.offset_x+moveX;group.transform.offset_y=before.transform.offset_y+moveY;groups.add(group.id);}
        } else {
          target.effects.transform.offset_x=original.effects.transform.offset_x+moveX;
          target.effects.transform.offset_y=original.effects.transform.offset_y+moveY;
        }
      }
      setSnapGuides({x:snapX,y:snapY});
    } else {
      setSnapGuides({x:false,y:false});
      transform.scale = Math.max(.1, Math.min(2, drag.scale + dx + dy));
    }
    documentRef.current = next; setDocument(next); setPreview(localPreview(next));
  };
  const finishCanvasPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null; setSnapGuides({x:false,y:false});
    commit(clone(documentRef.current), "Moved canvas object", true, drag.before);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (showStudio || showPreferences || showCommandPalette || browserRecoveryCandidate || event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      const editing = Boolean(target && (["INPUT","TEXTAREA","SELECT"].includes(target.tagName) || target.isContentEditable));
      const action = matchShortcut(event,activeShortcuts);
      if (!action) return;
      if (action === "escape") {
        setShowRecent(false);
        return;
      }
      if (action === "commandPalette") {
        event.preventDefault();setShowCommandPalette(true);return;
      }
      if (action === "search") {
        event.preventDefault();
        setShowRecent(false);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (editing && action !== "save") return;
      event.preventDefault();
      switch (action) {
        case "new": void newProject(); break;
        case "open": void openProject(); break;
        case "save": void saveProject(); break;
        case "export": void exportProject(); break;
        case "undo": undo(); break;
        case "redo": redo(); break;
        case "copy": copySelectedLayers(); break;
        case "paste": pasteCopiedLayers(); break;
        case "cut": cutSelectedLayers(); break;
        case "duplicate": duplicateSelectedLayers(); break;
        case "delete": removeSelectedLayers(); break;
        case "selectAll": setSelectedLayerIds(documentRef.current.layers.map(layer => layer.id)); break;
        case "group": selectedLayerIds.length > 1 ? groupSelectedLayers() : groupWithPrevious(); break;
        case "ungroup": ungroupSelected(); break;
        case "grid": setShowGrid(value=>!value); break;
        case "settings": setSettingsTab("appearance"); setShowPreferences(true); break;
        case "help": setSettingsTab("shortcuts"); setShowPreferences(true); break;
        case "moveUp": moveLayer(-1); break;
        case "moveDown": moveLayer(1); break;
        case "resetView": setZoom(1); setCanvasOffset({x:0,y:0}); break;
        case "zoomIn": setZoom(value=>Math.min(2.5,Number((value+0.1).toFixed(2)))); break;
        case "zoomOut": setZoom(value=>Math.max(0.25,Number((value-0.1).toFixed(2)))); break;
        case "nudgeLeft": case "nudgeRight": case "nudgeUp": case "nudgeDown":
        case "nudgeLeftLarge": case "nudgeRightLarge": case "nudgeUpLarge": case "nudgeDownLarge": {
          const step = (action.endsWith("Large") ? 10 : 1) / Math.max(1, documentRef.current.document.canvas_size);
          nudgeSelection(action.startsWith("nudgeLeft") ? -step : action.startsWith("nudgeRight") ? step : 0,
            action.startsWith("nudgeUp") ? -step : action.startsWith("nudgeDown") ? step : 0);
          break;
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const filteredPresets = useMemo(() => presets.filter(p => `${p.name} ${p.category} ${p.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [presets, search]);
  const filteredAssets = useMemo(() => filterAndSortAssets(assets,{query:search,category:assetCategoryFilter,kind:assetKindFilter,sort:assetSort}),[assets,search,assetCategoryFilter,assetKindFilter,assetSort]);
  const assetPageResult=useMemo(()=>paginateItems(filteredAssets,assetPage,assetPageSize),[filteredAssets,assetPage,assetPageSize]);
  const visibleAssets=assetPageResult.items;
  useEffect(()=>{setAssetPage(0);},[search,assetCategoryFilter,assetKindFilter,assetSort,assetPageSize]);
  const assetCategories=useMemo(()=>[...new Set(assets.map(asset=>asset.category||"Imported"))].sort((a,b)=>a.localeCompare(b)),[assets]);
  const assetKinds=useMemo(()=>[...new Set(assets.map(asset=>asset.kind.toLowerCase()))].sort((a,b)=>a.localeCompare(b)),[assets]);
  const selectedVisibleAssetCount=visibleAssets.filter(asset=>selectedAssetPaths.includes(asset.path)).length;
  const filteredSymbols = useMemo(() => symbols.filter(s => `${s.name} ${s.category}`.toLowerCase().includes(search.toLowerCase())), [symbols, search]);
  const filteredGlyphs = useMemo(() => glyphs.filter(g => `${g.name} ${g.category} ${g.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [glyphs, search]);
  const allQualityFindings=useMemo(()=>checkIconQuality(document,qualityOptions),[document,qualityOptions]);
  const browserRecoveryPreview=useMemo(()=>browserRecoveryCandidate?
    "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(localPreview(browserRecoveryCandidate.document)):"",[browserRecoveryCandidate]);
  const visibleQualityFindings=allQualityFindings.filter(item=>!dismissedQualityIds.includes(item.id));
  const reviewPins=useMemo(()=> (document.annotations??[])
    .filter(annotation=>annotation.target_artboard_id===document.active_artboard_id)
    .map(annotation=>{
      let x=annotation.x,y=annotation.y;
      if(annotation.target_layer_id){
        const layer=document.layers.find(item=>item.id===annotation.target_layer_id);
        if(layer){
          const bounds=layerBounds(layer,document.groups,document.document.canvas_size);
          if(bounds){
            x=Math.max(0,Math.min(1,(bounds.left+bounds.right)/(2*document.document.canvas_size)));
            y=Math.max(0,Math.min(1,(bounds.top+bounds.bottom)/(2*document.document.canvas_size)));
          }
        }
      }
      return {...annotation,x,y};
    }),[document]);

  const selectedGroup = selectedLayer?.group_id ? document.groups.find(group => group.id === selectedLayer.group_id) ?? null : null;
  const reversedLayers = filterLayers(document.layers, document.groups, search).reverse();
  const exportSizes = exportFormat === "ico"
    ? [16,24,32,48,64,128,256]
    : exportFormat === "icns"
      ? [16,32,64,128,256,512,1024]
      : [16,32,48,64,128,256,512,1024];
  const radialGradient = selectedLayer?.base.fill.gradient?.kind==="radial" ? selectedLayer.base.fill.gradient : null;
  const radialGradientGeometry = radialGradient && selectedLayer ? (() => {
    const size=document.document.canvas_size;
    const padding=selectedLayer.base.padding.amount;
    const objectSize=size*(1-padding*2);
    const cx=padding*size+radialGradient.center_x*objectSize;
    const cy=padding*size+radialGradient.center_y*objectSize;
    return {cx,cy,rx:cx+radialGradient.radius*objectSize};
  })() : null;
  const linearGradient = selectedLayer?.base.fill.gradient?.kind==="linear" ? selectedLayer.base.fill.gradient : null;
  const linearGradientGeometry = linearGradient && selectedLayer ? (() => {
    const size=document.document.canvas_size;
    const padding=selectedLayer.base.padding.amount;
    const endpoints=linearGradientEndpoints(linearGradient,size,padding);
    return {x1:endpoints.start.x,y1:endpoints.start.y,x2:endpoints.end.x,y2:endpoints.end.y};
  })() : null;

  const paletteCommands:PaletteCommand[]=[
    {id:"new",label:"New document",category:"Document",description:"Create a clean icon document",shortcut:shortcutLabel("new",activeShortcuts),run:()=>void newProject()},
    {id:"open",label:"Open project",category:"Document",description:"Open a saved or portable project",shortcut:shortcutLabel("open",activeShortcuts),run:()=>void openProject()},
    {id:"save",label:"Save project",category:"Document",description:"Save the current document",shortcut:shortcutLabel("save",activeShortcuts),run:()=>void saveProject()},
    {id:"export",label:"Export icon",category:"Document",description:"Open export recipes and batch delivery",shortcut:shortcutLabel("export",activeShortcuts),run:()=>{setStudioSection("export");setShowStudio(true);}},
    {id:"undo",label:"Undo",category:"Edit",shortcut:shortcutLabel("undo",activeShortcuts),disabled:undoStack.current.length===0,disabledReason:"Nothing to undo",run:undo},
    {id:"redo",label:"Redo",category:"Edit",shortcut:shortcutLabel("redo",activeShortcuts),disabled:redoStack.current.length===0,disabledReason:"Nothing to redo",run:redo},
    {id:"copy",label:"Copy selection",category:"Edit",shortcut:shortcutLabel("copy",activeShortcuts),disabled:selectedLayerIds.length===0,run:copySelectedLayers},
    {id:"cut",label:"Cut selection",category:"Edit",shortcut:shortcutLabel("cut",activeShortcuts),disabled:selectedLayerIds.length===0,run:cutSelectedLayers},
    {id:"paste",label:"Paste layers",category:"Edit",shortcut:shortcutLabel("paste",activeShortcuts),disabled:!layerClipboard,run:pasteCopiedLayers},
    {id:"duplicate",label:"Duplicate selection",category:"Edit",shortcut:shortcutLabel("duplicate",activeShortcuts),disabled:selectedLayerIds.length===0,run:duplicateSelectedLayers},
    {id:"delete",label:"Delete selection",category:"Edit",shortcut:shortcutLabel("delete",activeShortcuts),disabled:selectedLayerIds.length===0,run:removeSelectedLayers},
    {id:"group",label:"Group selection",category:"Layers",shortcut:shortcutLabel("group",activeShortcuts),disabled:selectedLayerIds.length<2,run:groupSelectedLayers},
    {id:"ungroup",label:"Ungroup selected group",category:"Layers",shortcut:shortcutLabel("ungroup",activeShortcuts),disabled:!selectedGroup,run:ungroupSelected},
    {id:"add-shape",label:"Add shape",category:"Layers",keywords:["rectangle","rounded","object"],run:()=>addLayer("rounded")},
    {id:"add-text",label:"Add text layer",category:"Layers",keywords:["type","label"],run:()=>addLayer("none",true)},
    {id:"grid",label:"Toggle canvas grid",category:"Canvas",shortcut:shortcutLabel("grid",activeShortcuts),run:()=>setShowGrid(value=>!value)},
    {id:"reset-view",label:"Reset canvas view",category:"Canvas",shortcut:shortcutLabel("resetView",activeShortcuts),run:()=>{setZoom(1);setCanvasOffset({x:0,y:0});}},
    {id:"quality",label:"Run quality checks",category:"Canvas",keywords:["contrast","bounds","stroke","tiny detail"],description:"Inspect the document for production issues",run:()=>setPanel("quality")},
    {id:"review",label:"Review annotations",category:"Workspace",keywords:["comments","feedback","notes"],description:"Open layer and artboard review comments",run:()=>{setStudioSection("review");setShowStudio(true);}},
    {id:"studio-vector",label:"Open vector tools",category:"Tools",description:"Boolean operations and family workflows",run:()=>{setStudioSection("vector");setShowStudio(true);}},
    {id:"studio-export",label:"Open export studio",category:"Tools",description:"Batch export and portable delivery",run:()=>{setStudioSection("export");setShowStudio(true);}},
    {id:"artboard-add",label:"Add artboard",category:"Document",disabled:document.artboards.length>=24,disabledReason:"Artboard limit reached",run:addArtboard},
    {id:"settings",label:"Open settings",category:"Workspace",shortcut:shortcutLabel("settings",activeShortcuts),run:()=>{setSettingsTab("appearance");setShowPreferences(true);}},
    {id:"shortcuts",label:"Customize keyboard shortcuts",category:"Workspace",shortcut:shortcutLabel("help",activeShortcuts),run:()=>{setSettingsTab("shortcuts");setShowPreferences(true);}},
  ];
  return (
    <div className={`app-shell ${daylightMode ? "daylight-mode" : "night-mode"}`}
      style={{ "--ui-font-family": uiFontStack(uiFont), "--ui-font-weight": uiWeight } as React.CSSProperties}>
      <input ref={assetInputRef} type="file" accept=".svg,.png,.jpg,.jpeg,.bmp,.ico" hidden onChange={async event=>{
        const file=event.target.files?.[0];event.target.value="";
        if(!file)return;
        try {
          const asset=await importBrowserAsset(file);setAssets(await hydrateBrowserAssets());setStatus(`Imported ${asset.name}`);setPanel("assets");
          if(asset.kind==="svg")openEditableSvg(asset,await file.text());
        }catch(error){setError(error instanceof Error?error.message:String(error));}
      }}/>
      <input ref={projectInputRef} type="file" accept=".icstudio,.json,application/json" hidden onChange={async event=>{
        const file=event.target.files?.[0]; event.target.value="";
        if (!file) return;
        try {
          const parsed=JSON.parse(await file.text());
          if(isDirty && !window.confirm("Replace the current document with this project?")) return;
          const value=(parsed.format==="icon-studio-package"?await unpackBrowserPackage(parsed):parsed) as IconDocument;
          if(parsed.format==="icon-studio-package"){setAssets(await hydrateBrowserAssets());setComponents(await loadComponents());}
          if (value.format!=="icon-studio" || !value.document || !Array.isArray(value.layers) || !Array.isArray(value.groups) || !Array.isArray(value.artboards)) throw new Error("This is not a valid NorthPole Icon Studio project.");
          value.layers=value.layers.map(mergeLayer);
          documentRef.current=value; setDocument(value); setFilePath(file.name); setIsDirty(false);
          undoStack.current=[]; redoStack.current=[]; editVersion.current=0;
          setPreview(localPreview(value)); setStatus(`Opened ${file.name}`); setError(null); setPanel("layers"); setInspectorTab("layer");
        } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}/>
      <header className="titlebar">
        <div className="brand"><div className="brand-mark"><Shapes size={18}/></div><span>NorthPole Icon Studio</span></div>
        <div className="document-tab"><span className="tab-dot"/><span>{document.document.name}</span>{isDirty && <span className="tab-dirty" title="Unsaved changes">●</span>}</div>
        <div className="title-actions">
          <IconButton icon={Undo2} label={`Undo (${shortcutLabel("undo",activeShortcuts)})`} onClick={undo} disabled={!undoStack.current.length}/>
          <IconButton icon={Redo2} label={`Redo (${shortcutLabel("redo",activeShortcuts)})`} onClick={redo} disabled={!redoStack.current.length}/>
          <span className="title-separator"/>
          <div className="recent-menu-host">
            <button className="quiet-button file-menu-trigger" onClick={() => setShowRecent(value => !value)} aria-expanded={showRecent}>File <ChevronDown size={13}/></button>
            {showRecent && <div className="recent-menu">
              <button className="recent-menu-item" onClick={()=>{setShowRecent(false);newProject();}}><Plus size={15}/> New document</button>
              <button className="recent-menu-item" onClick={()=>{setShowRecent(false);void openProject();}}><FolderOpen size={15}/> Open project</button>
              <div className="recent-menu-heading">RECENT PROJECTS <span>{recent.length}</span></div>
              {recent.map(path=><button key={path} className="recent-menu-item" onClick={()=>void openRecentProject(path)} title={path}>
                <FolderOpen size={14}/><span>{path.split(/[\\/]/).pop() || path}</span>
              </button>)}
              {!recent.length && <div className="recent-empty">Saved projects appear here.</div>}
            </div>}
          </div>
          <button className="quiet-button" title={"Command palette · "+shortcutLabel("commandPalette",activeShortcuts)} onClick={()=>setShowCommandPalette(true)}><Command size={15}/> Commands</button>
          <button className="quiet-button" onClick={()=>{setStudioSection("review");setShowStudio(true);}} title="Review annotations"><MessageSquare size={15}/> Review{reviewPins.filter(note=>!note.resolved).length>0&&<small className="review-toolbar-count">{reviewPins.filter(note=>!note.resolved).length}</small>}</button>
          <button className="quiet-button studio-launch" onClick={()=>{setStudioSection("vector");setShowStudio(true);}}><Layers3 size={15}/> Studio tools</button>
          <IconButton icon={Settings2} label="Preferences" onClick={() => {setSettingsTab("appearance"); setShowPreferences(true);}}/>
          <IconButton icon={CircleHelp} label="Keyboard shortcuts" onClick={() => {setSettingsTab("shortcuts"); setShowPreferences(true);}}/>
          <button className="primary-button" onClick={saveProject}><Save size={15}/> Save</button>
          <button className="export-button" onClick={()=>{setStudioSection("export");setShowStudio(true);}}><Download size={15}/> Export</button>
        </div>
      </header>
      <div className="workspace">
        <aside className="left-panel">
          <nav className="library-nav" aria-label="Workspace panels">
            {([["layers", Layers3, "Layers"], ["presets", LayoutGrid, "Presets"], ["assets", BookOpen, "Assets"], ["iconify", CloudDownload, "Iconify"], ["quality", Activity, "Quality"]] as const).map(([key, Icon, label]) =>
              <button key={key} className={panel === key ? "active" : ""} onClick={() => {setPanel(key);setSearch("");}} aria-current={panel === key ? "page" : undefined}><Icon size={15}/><span>{label}</span>{key==="quality"&&visibleQualityFindings.length>0&&<small className="quality-nav-count">{visibleQualityFindings.length}</small>}</button>)}
          </nav>
          <div className="panel-heading">
            <div><div className="eyebrow">WORKSPACE</div><h2>{panel === "layers" ? "Layers" : panel === "presets" ? "Presets" : panel === "iconify" ? "Iconify" : panel==="quality" ? "Quality checks" : "Assets"}</h2></div>
            {panel === "layers" ? <IconButton icon={Plus} label="Add layer" onClick={() => addLayer()}/> :
              panel === "assets" ? <IconButton icon={Upload} label="Import asset" onClick={importAsset}/> :
              panel === "presets" ? <IconButton icon={Save} label="Save current preset" onClick={savePreset}/> :
              panel === "quality" ? <IconButton icon={Activity} label="Restore dismissed findings" onClick={()=>setDismissedQualityIds([])}/> :
              <IconButton icon={CloudDownload} label="Search Iconify" onClick={searchIconify} disabled={iconifyBusy}/>}
          </div>
          <div className="search-box"><Search size={15}/><input ref={searchInputRef} value={search} onChange={e => {setSearch(e.target.value);setAssetPage(0);}} placeholder={panel === "presets" ? "Search presets…" : panel === "assets" ? "Search assets…" : panel === "iconify" ? "Search Iconify collections…" : panel==="quality" ? "Find a quality issue…" : "Find a layer…"}/><kbd>{shortcutLabel("search",activeShortcuts)}</kbd></div>
          {panel === "layers" && <div className="panel-content layer-list">
            <div className="insert-tools">
              <div className="section-caption">ADD TO CANVAS</div>
              <div className="insert-tool-grid">
                {([["rounded", Square, "Shape"], ["circle", Circle, "Circle"], ["path", PenTool, "Path"]] as const).map(([shape,Icon,label])=><button key={shape} onClick={()=>addLayer(shape)}><Icon size={17}/><span>{label}</span></button>)}
                <button onClick={()=>addLayer("none",true)}><Type size={17}/><span>Text</span></button>
              </div>
            </div>
            <div className="section-caption">OBJECTS <span>{search.trim() ? `${reversedLayers.length}/${document.layers.length}` : document.layers.length}</span></div>
            {reversedLayers.map(({layer,index}) => <button key={layer.id} className={`layer-row ${selectedLayerIds.includes(layer.id) ? "selected" : ""}`} aria-pressed={selectedLayerIds.includes(layer.id)} onClick={event => selectLayer(index,event)}>
              <span className="layer-thumb"><span style={{ background: layer.base.fill.color, borderRadius: layer.base.shape === "circle" ? "50%" : "5px" }}/></span>
              <span className="layer-label">{layer.group_id ? "↳ " : ""}{layer.name}</span>{layer.locked && <span className="layer-state">L</span>}
              <span className="layer-eye" onClick={e => {
                e.stopPropagation(); const next=clone(documentRef.current);
                const currentLayer=next.layers[index];
                if(currentLayer.group_id){const group=next.groups.find(item=>item.id===currentLayer.group_id);if(group)group.visible=!group.visible;}
                else currentLayer.visible=!currentLayer.visible;
                commit(next,"Changed visibility");
              }}>{(layer.group_id ? document.groups.find(item=>item.id===layer.group_id)?.visible : layer.visible) === false ? <EyeOff size={14}/> : <Eye size={14}/>}</span>
            </button>)}
            {document.layers.length === 0 && <div className="empty-note">Your document is empty.<br/>Add a layer to begin.</div>}
            {document.layers.length > 0 && reversedLayers.length === 0 && <div className="empty-note">No layers match "{search}".<br/>Try another name, shape or overlay.</div>}
            <div className="layer-actions">
              <IconButton icon={Plus} label="Add layer" onClick={() => addLayer()}/>
              <IconButton icon={ClipboardCopy} label={`Copy layer or group (${shortcutLabel("copy",activeShortcuts)})`} onClick={copySelectedLayers} disabled={!selectedLayer}/>
              <IconButton icon={ClipboardPaste} label={`Paste layer or group (${shortcutLabel("paste",activeShortcuts)})`} onClick={pasteCopiedLayers} disabled={!layerClipboard}/>
              <IconButton icon={Copy} label={selectedLayerIds.length > 1 ? "Duplicate selected layers" : "Duplicate layer or group"} onClick={duplicateSelectedLayers} disabled={!selectedLayer}/>
              <IconButton icon={selectedLayer?.locked ? Unlock : Lock} label={selectedLayer?.locked ? "Unlock layer" : "Lock layer"} onClick={toggleLayerLock} disabled={!selectedLayer}/>
              <IconButton icon={Layers2} label={selectedLayerIds.length > 1 ? "Group selected layers" : "Group with previous layer"} onClick={selectedLayerIds.length > 1 ? groupSelectedLayers : groupWithPrevious} disabled={!selectedLayer || (selectedLayerIds.length < 2 && (document.selected === null || document.selected < 1 || Boolean(selectedLayer?.group_id) || Boolean(selectedLayer?.locked) || Boolean(document.layers[(document.selected ?? 0)-1]?.group_id) || Boolean(document.layers[(document.selected ?? 0)-1]?.locked)))}/>
              <IconButton icon={Layers3} label="Ungroup" onClick={ungroupSelected} disabled={!selectedGroup}/>
              <IconButton icon={ArrowUp} label="Move up" onClick={() => moveLayer(-1)} disabled={!selectedLayer}/>
              <IconButton icon={ArrowDown} label="Move down" onClick={() => moveLayer(1)} disabled={!selectedLayer}/>
              <IconButton icon={Trash2} label={selectedLayerIds.length > 1 ? "Delete selected layers" : "Delete layer"} onClick={removeSelectedLayers} disabled={!selectedLayer}/>
            </div>
          </div>}
          {panel === "presets" && <div className="panel-content preset-list">
            <div className="section-caption">DESIGN STARTERS <span>{filteredPresets.length}</span></div>
            <div className="preset-grid">{filteredPresets.map(preset => <button className="preset-card" key={preset.id} onClick={() => {applyPreset(preset);setInspectorTab("layer");}}>
              <span className="preset-art"><PresetThumbnail preset={preset}/></span>
              <b>{preset.name}</b><small>{preset.category}</small>
            </button>)}</div>
            {!filteredPresets.length && <div className="empty-note">{desktop ? "No matching presets found." : "No matching presets found."}</div>}
            <div className="section-caption asset-section-caption">REUSABLE COMPONENTS <span>{components.length}</span></div>
            {components.map(component=><div className="component-row" key={component.id}><button className="component-insert" onClick={()=>insertComponent(component)}><Layers2 size={16}/><span><b>{component.name}</b><small>{component.layers.length} layers</small></span></button><IconButton icon={Trash2} label={`Delete ${component.name}`} onClick={()=>void removeComponent(component)}/></div>)}
            {!components.length && <div className="empty-note">Save a layer or group from the inspector to reuse it here.</div>}
          </div>}
          {panel === "assets" && <div className="panel-content asset-list">
            <div className="section-caption">YOUR LIBRARY <span>{filteredAssets.length} / {assets.length}</span></div>
            <button className="import-card" onClick={importAsset}><Upload size={17}/><span><b>Import asset</b><small>SVG, PNG, JPEG, BMP or ICO</small></span><Plus size={15}/></button>
            <div className="asset-library-filters">
              <label>Category<select value={assetCategoryFilter} onChange={event=>{setAssetCategoryFilter(event.target.value);setAssetPage(0);}}>
                <option value="all">All categories</option>{assetCategories.map(category=><option value={category} key={category}>{category}</option>)}
              </select></label>
              <label>Type<select value={assetKindFilter} onChange={event=>{setAssetKindFilter(event.target.value);setAssetPage(0);}}>
                <option value="all">All types</option>{assetKinds.map(kind=><option value={kind} key={kind}>{kind.toUpperCase()}</option>)}
              </select></label>
              <label>Sort<select value={assetSort} onChange={event=>{setAssetSort(event.target.value as AssetSort);setAssetPage(0);}}>
                <option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option><option value="size-asc">Smallest</option><option value="size-desc">Largest</option><option value="kind">File type</option>
              </select></label>
            </div>
            <div className="asset-bulk-toolbar">
              <label><input type="checkbox" checked={visibleAssets.length>0&&selectedVisibleAssetCount===visibleAssets.length} onChange={event=>selectVisibleAssets(event.target.checked)}/> Select this page</label>
              <span>{selectedAssetPaths.length} selected</span>
              <button className="quiet-button" disabled={!selectedAssetPaths.length} onClick={()=>void editSelectedAssetMetadata()}>Bulk edit metadata</button>
              <button className="quiet-button" disabled={!selectedAssetPaths.length} onClick={()=>setSelectedAssetPaths([])}>Clear</button>
            </div>
            {visibleAssets.map(asset => <div className="asset-row asset-row-managed" key={asset.path}>
              <input className="asset-select-checkbox" type="checkbox" aria-label={"Select "+asset.name} checked={selectedAssetPaths.includes(asset.path)} onChange={event=>toggleAssetSelection(asset.path,event.target.checked)}/>
              <button className="asset-row-button" onClick={() => applyAsset(asset)}><FileImage size={17}/><span><b>{asset.name}</b><small>{asset.kind.toUpperCase()} · {Math.ceil(asset.size_bytes/1024)} KB · {asset.category||"Imported"}</small></span></button>
              <button className="quiet-button" onClick={()=>void editAssetMetadata(asset)} aria-label={`Edit details for ${asset.name}`}>Edit</button>
              <IconButton icon={Trash2} label={`Delete ${asset.name}`} onClick={()=>void deleteAsset(asset)}/>
            </div>)}
            <div className="asset-pagination" role="navigation" aria-label="Asset library pages">
              <span>Showing {assetPageResult.total===0?0:assetPageResult.start+1}–{assetPageResult.end} of {assetPageResult.total}</span>
              <button className="quiet-button" disabled={assetPageResult.page===0} onClick={()=>setAssetPage(Math.max(0,assetPageResult.page-1))}>Previous</button>
              <span>Page {assetPageResult.pageCount===0?0:assetPageResult.page+1} of {assetPageResult.pageCount}</span>
              <button className="quiet-button" disabled={assetPageResult.page+1>=assetPageResult.pageCount} onClick={()=>setAssetPage(assetPageResult.page+1)}>Next</button>
              <label>Rows<select value={assetPageSize} onChange={event=>{setAssetPageSize(Number(event.target.value));setAssetPage(0);}}>
                <option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
              </select></label>
            </div>
            <div className="section-caption asset-section-caption">BUNDLED SYMBOLS <span>{filteredSymbols.length}</span></div>
            {filteredSymbols.map(symbol => <button className="asset-row asset-row-button" key={symbol.path} onClick={() => applySymbol(symbol)}><Shapes size={17}/><span><b>{symbol.name}</b><small>SVG · {symbol.category}</small></span></button>)}
            <div className="section-caption asset-section-caption">GLYPH CATALOG <span>{filteredGlyphs.length}</span></div>
            <div className="glyph-grid">{filteredGlyphs.slice(0,120).map(glyph=><button key={glyph.character} title={glyph.name} onClick={()=>applyGlyph(glyph)}>{glyph.character}</button>)}</div>
            {assets.length>0&&filteredAssets.length===0&&<div className="empty-note">No imported assets match the current search and filters.</div>}
            {!assets.length && !filteredSymbols.length && !filteredGlyphs.length && <div className="empty-note">Imported assets and bundled catalogs will appear here.</div>}
            <div className="section-caption asset-section-caption">ICONIFY ATTRIBUTION RECORDS <span>{iconifyAttributions.length}</span></div>
            {iconifyAttributions.slice(-8).reverse().map(record=><div className="attribution-row" key={record.icon_id}><b>{record.icon_id}</b><small>{record.author_name} · {record.license_spdx}</small></div>)}
          </div>}
          {panel === "iconify" && <div className="panel-content iconify-list">
            <div className="section-caption">OPEN SOURCE ICON COLLECTIONS <span>{iconifyResults.length}</span></div>
            <div className="iconify-search"><input value={iconifyQuery} onChange={e=>setIconifyQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void searchIconify();}} placeholder="Search icons, e.g. home, camera…"/><button className="primary-button" onClick={searchIconify} disabled={iconifyBusy}>{iconifyBusy?"Searching…":"Search"}</button></div>
            <div className="field-help">Searches the Iconify public API. Imported SVGs are stored locally and their collection license/author metadata is recorded.</div>
            {iconifyResults.map(item=><div className="iconify-result" key={item.id}><div className="iconify-result-copy"><b>{item.name}</b><small>{item.collection_name} · {item.author_name}</small><small>{item.license_spdx} · {item.license_title}</small></div><button className="quiet-button" onClick={()=>void importIconify(item)} disabled={iconifyBusy}>Import</button></div>)}
            {!iconifyResults.length && <div className="empty-note">Search across the Iconify collection catalog.</div>}
          </div>}
          {panel === "quality" && <div className="panel-content quality-list">
            <div className="quality-summary"><b>{visibleQualityFindings.length} active findings</b><small>Advisory checks only. Artwork is never changed automatically. Thresholds are stored per project.</small></div>
            <section className="quality-controls">
              <div className="section-caption">CHECK THRESHOLDS</div>
              <label>Contrast warning <b>{qualityOptions.contrastThreshold.toFixed(1)}:1</b>
                <input type="range" min="1" max="7" step=".5" value={qualityOptions.contrastThreshold} onChange={event=>setQualityOptions(current=>({...current,contrastThreshold:Number(event.target.value)}))}/>
              </label>
              <label>Small-detail cutoff <b>{(qualityOptions.minimumFeatureRatio*100).toFixed(1)}%</b>
                <input type="range" min=".5" max="20" step=".5" value={qualityOptions.minimumFeatureRatio*100} onChange={event=>setQualityOptions(current=>({...current,minimumFeatureRatio:Number(event.target.value)/100}))}/>
              </label>
              <label>Canvas tolerance <b>{qualityOptions.boundsTolerance.toFixed(1)} px</b>
                <input type="range" min="0" max="5" step=".25" value={qualityOptions.boundsTolerance} onChange={event=>setQualityOptions(current=>({...current,boundsTolerance:Number(event.target.value)}))}/>
              </label>
              <label>Stroke variance warning <b>{qualityOptions.strokeOutlierRatio.toFixed(1)}×</b>
                <input type="range" min="1.1" max="5" step=".1" value={qualityOptions.strokeOutlierRatio} onChange={event=>setQualityOptions(current=>({...current,strokeOutlierRatio:Number(event.target.value)}))}/>
              </label>
              <button className="quality-reset" onClick={()=>setQualityOptions(DEFAULT_QUALITY_OPTIONS)}>Reset thresholds</button>
            </section>
            {visibleQualityFindings.filter(item=>(item.title+" "+item.description+" "+(item.layerName??"")).toLowerCase().includes(search.toLowerCase())).map(item=><article className={"quality-finding severity-"+item.severity} key={item.id}>
              <button className="quality-finding-main" onClick={()=>{
                const index=item.layerId?documentRef.current.layers.findIndex(layer=>layer.id===item.layerId):-1;
                if(index>=0){selectLayer(index);setPanel("layers");}
              }} disabled={!item.layerId}>
                <b>{item.title}</b><small>{item.layerName??item.severity.toUpperCase()}</small><span>{item.description}</span>
              </button>
              <button className="quality-dismiss" aria-label={"Dismiss "+item.title} onClick={()=>setDismissedQualityIds(ids=>[...ids,item.id])}>Dismiss</button>
            </article>)}
            {visibleQualityFindings.length===0&&<div className="empty-note"><b>No active findings.</b><br/>The current document passes the enabled advisory checks. New edits are inspected automatically.</div>}
            {visibleQualityFindings.length>0&&visibleQualityFindings.every(item=>!(item.title+" "+item.description+" "+(item.layerName??"")).toLowerCase().includes(search.toLowerCase()))&&<div className="empty-note">No quality findings match “{search}”.</div>}
          </div>}
          <div className="panel-footer"><span className="status-dot"/><span>{desktop ? "Local workspace" : "Browser preview"}</span><span className="panel-footer-right">{document.artboards.length + 1} artboards</span></div>
        </aside>

        <main className="canvas-workspace">
          <div className="canvas-toolbar">
            <div className="canvas-breadcrumb"><span className="canvas-indicator"/><span className="canvas-heading"><span className="eyebrow">CANVAS</span><b>Live preview</b></span></div>
            <div className="canvas-tools"><span className="canvas-dimensions">{document.document.canvas_size} × {document.document.canvas_size}</span><select className="platform-preview-select" value={platformPreview} onChange={e=>setPlatformPreview(e.target.value as typeof platformPreview)}><option value="neutral">Preview</option><option value="ios">iOS mask</option><option value="android">Android mask</option><option value="windows">Windows tile</option></select><button className={`grid-toggle ${showGrid ? "active" : ""}`} title="Toggle grid" aria-label="Toggle grid" aria-pressed={showGrid} onClick={()=>setShowGrid(v=>!v)}><Grid2X2 size={15}/></button><span className="toolbar-divider"/><button className="zoom-control" onClick={() => setZoom(v => Math.max(.25, Number((v-.1).toFixed(2))))}>−</button><button className="zoom-control zoom-readout" title="Reset canvas view" onClick={()=>{setZoom(1);setCanvasOffset({x:0,y:0});}}>{Math.round(zoom*100)}%</button><button className="zoom-control" onClick={() => setZoom(v => Math.min(2.5, Number((v+.1).toFixed(2))))}>+</button></div>
          </div>
          <div className="canvas-guides-bar">
            <span className="section-caption">GUIDES <small>{document.guides?.length??0}/100</small></span>
            <button className="quiet-button" onClick={()=>addGuide("vertical")} disabled={(document.guides?.length??0)>=100}>+ Vertical</button>
            <button className="quiet-button" onClick={()=>addGuide("horizontal")} disabled={(document.guides?.length??0)>=100}>+ Horizontal</button>
            {(document.guides??[]).map(guide=><span className="canvas-guide-chip" key={guide.id}>
              <button title={guide.locked?"Unlock guide":"Lock guide"} onClick={()=>toggleGuideLock(guide)}>{guide.axis==="vertical"?"V":"H"} {Math.round(guide.position*100)}% {guide.locked?"Locked":"Move"}</button>
              <button aria-label="Remove guide" title="Remove guide" onClick={()=>deleteGuide(guide)}>×</button>
            </span>)}
          </div>
          <div className="artboard-tabs">
            {document.artboards.map(board=><button key={board.id} className={`artboard-tab ${board.id===document.active_artboard_id?"active":""}`} onClick={()=>switchArtboard(board.id)}>{board.name}</button>)}
            <button className="artboard-tab active" onClick={renameArtboard} title="Click to rename">{document.active_artboard_name}</button>
            <IconButton icon={Plus} label="Add artboard" onClick={addArtboard} disabled={document.artboards.length>=24}/>
            <IconButton icon={Trash2} label="Delete active artboard" onClick={deleteArtboard} disabled={!document.artboards.length}/>
          </div>
          <div className={`canvas-stage ${showGrid ? "with-grid" : ""} ${isPanning ? "panning" : ""}`}
            onPointerDown={handleStagePointerDown} onPointerMove={handleStagePointerMove}
            onPointerUp={finishStagePan} onPointerCancel={finishStagePan} onWheel={handleStageWheel}
            onAuxClick={event=>event.preventDefault()}>
            <div className="canvas-ruler ruler-top"><span>0</span><span>{Math.round(document.document.canvas_size*.25)}</span><span>{Math.round(document.document.canvas_size*.5)}</span><span>{Math.round(document.document.canvas_size*.75)}</span><span>{document.document.canvas_size}</span></div>
            <div className="canvas-ruler ruler-left"><span>0</span><span>{Math.round(document.document.canvas_size*.25)}</span><span>{Math.round(document.document.canvas_size*.5)}</span><span>{Math.round(document.document.canvas_size*.75)}</span><span>{document.document.canvas_size}</span></div>
            <div className="artboard-wrap" style={{ transform: `translate3d(${canvasOffset.x}px,${canvasOffset.y}px,0) scale(${zoom})` }}>
              <div className="artboard" style={{ borderRadius: platformPreview === "ios" ? "22%" : platformPreview === "android" ? "50%" : platformPreview === "windows" ? "3%" : "0" }}
                >
                {(document.guides??[]).map(guide=><div key={guide.id} className={"canvas-guide "+guide.axis+(guide.locked?" locked":"")}
                  role="slider" tabIndex={0} aria-label={(guide.axis==="vertical"?"Vertical":"Horizontal")+" guide"}
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(guide.position*100)}
                  style={guide.axis==="vertical"?{left:(guide.position*100)+"%"}:{top:(guide.position*100)+"%"}}
                  onPointerDown={event=>startCanvasGuideDrag(event,guide)}
                  onDoubleClick={()=>toggleGuideLock(guide)}
                  onKeyDown={event=>{
                    const positive=guide.axis==="vertical"?(event.key==="ArrowRight"):(event.key==="ArrowDown");
                    const negative=guide.axis==="vertical"?(event.key==="ArrowLeft"):(event.key==="ArrowUp");
                    if(!positive&&!negative)return;event.preventDefault();
                    if(!guide.locked)commit(moveCanvasGuide(documentRef.current,guide.id,guide.position+(positive?1:-1)/documentRef.current.document.canvas_size),"Moved guide");
                  }}
                  title={guide.locked?"Locked guide · double-click to unlock":"Drag to move · double-click to lock · use the guide bar to remove"}/>)}
                {preview ? <div className="artboard-svg" dangerouslySetInnerHTML={{ __html: preview }}/> : <div className="loading-canvas"><Activity size={20}/> Rendering…</div>}
                {showGrid && <div className="pixel-grid"/>}
                {reviewPins.length>0&&<div className="review-pins" aria-label="Review annotation markers">
                  {reviewPins.map((note,index)=><button type="button" key={note.id}
                    className={"review-pin"+(note.resolved?" resolved":"")}
                    style={{left:(note.x*100)+"%",top:(note.y*100)+"%"}}
                    title={note.body}
                    aria-label={"Review comment "+(index+1)+": "+note.body}
                    onPointerDown={event=>event.stopPropagation()}
                    onClick={event=>{
                      event.stopPropagation();
                      if(note.target_layer_id){
                        const targetIndex=documentRef.current.layers.findIndex(layer=>layer.id===note.target_layer_id);
                        if(targetIndex>=0)selectLayer(targetIndex);
                      }
                      setStudioSection("review");setShowStudio(true);
                    }}>{index+1}</button>)}
                </div>}

                {snapGuides.x && <div className="snap-guide snap-guide-vertical"/>}
                {snapGuides.y && <div className="snap-guide snap-guide-horizontal"/>}
                {editingGradient && (radialGradientGeometry || linearGradientGeometry) && <svg
                  className="gradient-handle-overlay"
                  viewBox={`0 0 ${document.document.canvas_size} ${document.document.canvas_size}`}
                  onPointerMove={moveGradientHandleDrag}
                  onPointerUp={finishGradientHandleDrag}
                  onPointerCancel={finishGradientHandleDrag}
                  aria-label={radialGradientGeometry ? "Radial gradient handles" : "Linear gradient handles"}
                >
                  {radialGradientGeometry && <>
                    <line x1={radialGradientGeometry.cx} y1={radialGradientGeometry.cy} x2={radialGradientGeometry.rx} y2={radialGradientGeometry.cy} className="gradient-handle-line"/>
                    <circle cx={radialGradientGeometry.cx} cy={radialGradientGeometry.cy} r={Math.max(7,document.document.canvas_size/55)} className="gradient-handle-center" onPointerDown={event=>startGradientHandleDrag(event,"center")}/>
                    <circle cx={radialGradientGeometry.rx} cy={radialGradientGeometry.cy} r={Math.max(6,document.document.canvas_size/65)} className="gradient-handle-radius" onPointerDown={event=>startGradientHandleDrag(event,"radius")}/>
                  </>}
                  {linearGradientGeometry && <>
                    <line x1={linearGradientGeometry.x1} y1={linearGradientGeometry.y1} x2={linearGradientGeometry.x2} y2={linearGradientGeometry.y2} className="gradient-handle-line"/>
                    <circle cx={linearGradientGeometry.x1} cy={linearGradientGeometry.y1} r={Math.max(7,document.document.canvas_size/55)} className="gradient-handle-center" onPointerDown={event=>startGradientHandleDrag(event,"linear-start")}/>
                    <circle cx={linearGradientGeometry.x2} cy={linearGradientGeometry.y2} r={Math.max(7,document.document.canvas_size/55)} className="gradient-handle-radius" onPointerDown={event=>startGradientHandleDrag(event,"linear-end")}/>
                  </>}
                </svg>}
                {editableBezierPath && selectedLayer?.base.shape==="path" && <svg
                  className="path-node-overlay"
                  viewBox={`0 0 ${document.document.canvas_size} ${document.document.canvas_size}`}
                  onPointerMove={movePathNodeDrag}
                  onPointerUp={finishPathNodeDrag}
                  onPointerCancel={finishPathNodeDrag}
                  aria-label="Cubic Bezier path anchors and control handles"
                >
                  {editableBezierPath.nodes.map((node,index)=><g key={index}>
                    <line x1={node.x} y1={node.y} x2={node.inHandle.x} y2={node.inHandle.y} className="path-handle-line"/>
                    <line x1={node.x} y1={node.y} x2={node.outHandle.x} y2={node.outHandle.y} className="path-handle-line"/>
                    <circle cx={node.inHandle.x} cy={node.inHandle.y} r={Math.max(3,document.document.canvas_size/110)} className="path-control-handle" onPointerDown={event=>startPathNodeDrag(event,index,"in")}/>
                    <circle cx={node.outHandle.x} cy={node.outHandle.y} r={Math.max(3,document.document.canvas_size/110)} className="path-control-handle" onPointerDown={event=>startPathNodeDrag(event,index,"out")}/>
                    <circle cx={node.x} cy={node.y} r={Math.max(5,document.document.canvas_size/70)} className="path-node-handle" onPointerDown={event=>startPathNodeDrag(event,index)}/>
                  </g>)}
                </svg>}
                {selectedLayer && (() => {
                  const transform = selectedGroup?.transform ?? selectedLayer.effects.transform;
                  const padding = selectedLayer.base.padding.amount;
                  const span = Math.max(.01, 1 - 2 * padding);
                  return <div className="selection-outline" style={{
                    inset: `${padding * 100}%`,
                    transform: `translate(${transform.offset_x / span * 100}%, ${transform.offset_y / span * 100}%) rotate(${transform.rotation}deg) scale(${transform.scale})`
                  }}><i/><i/><i/><i className="resize-handle"/></div>;
                })()}
              </div>

            </div>
            {marquee && <div className="canvas-marquee" style={marquee}/>}
            <div className="canvas-hint"><MousePointer2 size={13}/> Drag to move · Shift-drag to select · scroll to zoom</div>
          </div>
          <footer className="canvas-status"><span><span className="status-dot"/> All changes local</span><span>{document.layers.length} objects</span><span>RGB · 8 bit</span><span className="canvas-status-spacer"/><span>Zoom {Math.round(zoom*100)}%</span></footer>
        </main>

        <aside className="right-panel">
          <div className="panel-heading right-panel-heading"><div><div className="eyebrow">DESIGN CONTROLS</div><h2>Properties</h2></div><SlidersHorizontal size={17}/></div>
          <nav className="inspector-tabs" aria-label="Inspector sections">
            {(["layer","document","export"] as const).map(tab=><button key={tab} className={inspectorTab===tab?"active":""} onClick={()=>setInspectorTab(tab)}>{tab[0].toUpperCase()+tab.slice(1)}</button>)}
          </nav>
          <div className="right-panel-scroll">
            {inspectorTab === "document" && <section className="inspector-section">
              <div className="inspector-section-title">Document <ChevronDown size={14}/></div>
              <label className="field-label">Name<input value={document.document.name} onChange={e => {const next=clone(documentRef.current); next.document.name=e.target.value; commit(next,"Renamed document");}}/></label>
              <label className="field-label">Author<input value={document.document.author} onChange={e => {const next=clone(documentRef.current); next.document.author=e.target.value; commit(next,"Changed author");}} placeholder="Optional creator name"/></label>
              <label className="field-label">Canvas size<select value={document.document.canvas_size} onChange={e => {const next=clone(documentRef.current); next.document.canvas_size=Number(e.target.value); commit(next,"Changed canvas");}}>{[64,128,256,512,1024,2048].map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>
              <label className="field-label">Canvas background<select value={document.document.background ? "solid" : "transparent"} onChange={e=>{const next=clone(documentRef.current);next.document.background=e.target.value==="solid"?{color:"#FFFFFF",gradient:null}:null;commit(next,"Changed canvas background");}}><option value="transparent">Transparent</option><option value="solid">Solid color</option></select></label>
              {document.document.background && <label className="field-label color-field">Background color <span className="color-control"><input type="color" value={document.document.background.color.slice(0,7)} onChange={e=>{const next=clone(documentRef.current);if(next.document.background){next.document.background.color=e.target.value;next.document.background.gradient=null;}commit(next,"Changed background color");}}/><input value={document.document.background.color} onChange={e=>{const next=clone(documentRef.current);if(next.document.background){next.document.background.color=e.target.value;next.document.background.gradient=null;}commit(next,"Changed background color");}}/></span></label>}
            </section>
            }
            {inspectorTab === "layer" && selectedLayer && <>
              <InspectorSection title="Appearance" initialOpen>
                <label className="field-label">Layer name<input value={selectedLayer.name} onChange={e => changeLayer(l => l.name=e.target.value,"Renamed layer")}/></label>
                <label className="field-label">Shape<select value={selectedLayer.base.shape} onChange={e => changeLayer(l => {l.base.shape=e.target.value as Shape;if(l.base.shape==="path"&&!l.base.custom_path)l.base.custom_path="M 72 72 L 440 72 L 256 440 Z";},"Changed shape")}>{SHAPES.map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></label>
                {selectedLayer.base.shape === "path" && <>
                  <label className="field-label path-field">SVG path data<textarea rows={4} value={selectedLayer.base.custom_path} onChange={e=>changeLayer(l=>l.base.custom_path=e.target.value,"Edited vector path")} placeholder="M 72 72 L 440 72 L 256 440 Z"/></label>
                  {subpaths.length>1 && <label className="field-label">Subpath<select value={activeSubpath} onChange={e=>setSubpathIndex(Number(e.target.value))}>
                    {subpaths.map((_,i)=><option key={i} value={i}>Subpath {i+1}</option>)}</select></label>}
                  {editableBezierPath ? <div className="path-node-editor">
                    <div className="section-caption">BEZIER NODES <span>{editableBezierPath.nodes.length}/512</span></div>
                    <div className="field-help">Drag blue anchors to move points. Drag orange handles to bend curves; the opposite handle mirrors automatically.</div>
                    {editableBezierPath.nodes.map((node,index)=><div className="path-node-row" key={index}>
                      <b>{index+1}</b>
                      <label>X<input type="number" min={-document.document.canvas_size} max={document.document.canvas_size*2} step="1" value={Number(node.x.toFixed(2))} onChange={event=>updatePathNode(index,"x",Number(event.target.value))}/></label>
                      <label>Y<input type="number" min={-document.document.canvas_size} max={document.document.canvas_size*2} step="1" value={Number(node.y.toFixed(2))} onChange={event=>updatePathNode(index,"y",Number(event.target.value))}/></label>
                      <label>Type<select aria-label={`Node ${index+1} type`} value={bezierNodeMode(node)} onChange={event=>changePathNodeMode(index,event.target.value as BezierNodeMode)}><option value="corner">Corner</option><option value="smooth">Smooth</option><option value="symmetric">Symmetric</option></select></label>
                      <IconButton icon={Trash2} label={`Remove node ${index+1}`} onClick={()=>removePathNode(index)} disabled={editableBezierPath.nodes.length<=(editableBezierPath.closed?3:2)}/>
                    </div>)}
                    <label className="field-label">Segment to split<select value={Math.min(splitSegmentIndex,Math.max(0,editableBezierPath.closed?editableBezierPath.nodes.length-1:editableBezierPath.nodes.length-2))} onChange={event=>setSplitSegmentIndex(Number(event.target.value))}>
                      {Array.from({length:editableBezierPath.closed?editableBezierPath.nodes.length:Math.max(1,editableBezierPath.nodes.length-1)},(_,index)=><option key={index} value={index}>Segment {index+1} → {(index+1)%editableBezierPath.nodes.length+1}</option>)}
                    </select></label>
                    <div className="path-node-actions">
                      <button className="quiet-button" onClick={addPathNode} disabled={editableBezierPath.nodes.length>=512}><Plus size={13}/> Split segment</button>
                      <button className="quiet-button" onClick={togglePathClosure}>{editableBezierPath.closed?"Open path":"Close path"}</button>
                      <button className="quiet-button" onClick={reversePathDirection}>Reverse direction</button>
                    </div>
                  </div> : <div className="field-help">Interactive editing supports absolute SVG M, L, C and Z commands. Other path commands remain editable through the SVG path data field.</div>}
                </>}
                <label className="field-label color-field">Solid fill <span className="color-control"><input type="color" value={selectedLayer.base.fill.color.slice(0,7)} onChange={e => changeLayer(l => {l.base.fill.color=e.target.value;l.base.fill.gradient=null;},"Changed fill")}/><input value={selectedLayer.base.fill.color} onChange={e => changeLayer(l => {l.base.fill.color=e.target.value;l.base.fill.gradient=null;},"Changed fill")}/></span></label>
                <label className="field-label">Fill type<select value={selectedLayer.base.fill.gradient?.kind ?? "solid"} onChange={e=>setGradientKind(e.target.value as "solid"|"linear"|"radial")}><option value="solid">Solid</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option></select></label>
                {selectedLayer.base.fill.gradient && <button className={`quiet-button gradient-edit-button ${editingGradient ? "active" : ""}`} onClick={()=>setEditingGradient(value=>!value)} aria-pressed={editingGradient}><PenTool size={13}/> {editingGradient ? "Finish editing gradient" : "Edit gradient on canvas"}</button>}
                {selectedLayer.base.fill.gradient && <>
                  {selectedLayer.base.fill.gradient.kind==="linear" && <label className="field-label">Gradient angle <span className="field-value">{Math.round(selectedLayer.base.fill.gradient.angle)}°</span><input type="range" min="0" max="360" value={selectedLayer.base.fill.gradient.angle} onChange={e=>changeLayer(l=>{if(l.base.fill.gradient)l.base.fill.gradient.angle=Number(e.target.value);},"Changed gradient angle")}/></label>}
                  {selectedLayer.base.fill.gradient.kind==="radial" && <>
                    <label className="field-label">Center X <span className="field-value">{Math.round(selectedLayer.base.fill.gradient.center_x*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.base.fill.gradient.center_x*100} onChange={e=>changeLayer(l=>{if(l.base.fill.gradient)l.base.fill.gradient.center_x=Number(e.target.value)/100;},"Moved radial center")}/></label>
                    <label className="field-label">Center Y <span className="field-value">{Math.round(selectedLayer.base.fill.gradient.center_y*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.base.fill.gradient.center_y*100} onChange={e=>changeLayer(l=>{if(l.base.fill.gradient)l.base.fill.gradient.center_y=Number(e.target.value)/100;},"Moved radial center")}/></label>
                    <label className="field-label">Radius <span className="field-value">{Math.round(selectedLayer.base.fill.gradient.radius*100)}%</span><input type="range" min="1" max="100" value={selectedLayer.base.fill.gradient.radius*100} onChange={e=>changeLayer(l=>{if(l.base.fill.gradient)l.base.fill.gradient.radius=Number(e.target.value)/100;},"Changed radial radius")}/></label>
                  </>}
                  <div className="section-caption gradient-caption">GRADIENT STOPS <span>{selectedLayer.base.fill.gradient.stops.length}/16</span></div>
                  {selectedLayer.base.fill.gradient.stops.map((stop,index)=><div className="gradient-stop-row" key={index}><input type="color" value={stop.color.slice(0,7)} onChange={e=>updateGradientStop(index,s=>s.color=e.target.value)}/><input type="range" min="0" max="100" value={stop.position*100} onChange={e=>updateGradientStop(index,s=>s.position=Number(e.target.value)/100)}/><span className="field-value">{Math.round(stop.position*100)}%</span><IconButton icon={Trash2} label="Remove gradient stop" onClick={()=>removeGradientStop(index)} disabled={selectedLayer.base.fill.gradient!.stops.length<=2}/></div>)}
                  <button className="quiet-button add-stop-button" onClick={addGradientStop} disabled={selectedLayer.base.fill.gradient.stops.length>=16}><Plus size={13}/> Add stop</button>
                </>}
                <label className="field-label">Opacity <span className="field-value">{Math.round(selectedLayer.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.opacity*100} onChange={e => changeLayer(l => l.opacity=Number(e.target.value)/100,"Changed opacity")}/></label>
              </InspectorSection>
              <InspectorSection title="Stroke">
                <label className="field-label">Color <span className="color-control"><input type="color" value={selectedLayer.base.border.color.slice(0,7)} onChange={e => changeLayer(l => l.base.border.color=e.target.value,"Changed stroke")}/><input value={selectedLayer.base.border.color} onChange={e => changeLayer(l => l.base.border.color=e.target.value,"Changed stroke")}/></span></label>
                <label className="field-label">Width <span className="field-value">{(selectedLayer.base.border.width*100).toFixed(1)}%</span><input type="range" min="0" max="25" step=".5" value={selectedLayer.base.border.width*100} onChange={e => changeLayer(l => l.base.border.width=Number(e.target.value)/100,"Changed stroke width")}/></label>
                <label className="field-label">Line cap<select value={selectedLayer.base.border.line_cap} onChange={e=>changeLayer(l=>l.base.border.line_cap=e.target.value as Layer["base"]["border"]["line_cap"],"Changed line cap")}><option value="butt">Butt</option><option value="round">Round</option><option value="square">Square</option></select></label>
                <label className="field-label">Line join<select value={selectedLayer.base.border.line_join} onChange={e=>changeLayer(l=>l.base.border.line_join=e.target.value as Layer["base"]["border"]["line_join"],"Changed line join")}><option value="miter">Miter</option><option value="round">Round</option><option value="bevel">Bevel</option></select></label>
                <label className="field-label">Miter limit <span className="field-value">{selectedLayer.base.border.miter_limit??4}</span><input type="number" min="1" max="20" step="0.5" value={selectedLayer.base.border.miter_limit??4} onChange={e=>{const value=Number(e.target.value);if(Number.isFinite(value))changeLayer(l=>l.base.border.miter_limit=Math.max(1,Math.min(20,value)),"Changed miter limit");}}/></label>
                <label className="field-label">Dash pattern<input value={selectedLayer.base.border.dash_array} onChange={e=>changeLayer(l=>l.base.border.dash_array=e.target.value,"Changed dash pattern")} placeholder="e.g. 8 4"/></label>
              </InspectorSection>
              <InspectorSection title="Geometry" initialOpen>
                <div className="field-help">Numeric controls use canvas-relative percentages. Width and height stay linked to preserve aspect ratio.</div>
                <div className="precision-transform-grid">
                  <label className="field-label">X (%)<input type="number" step="0.1" min="-200" max="200" value={Number((selectedLayer.effects.transform.offset_x*100).toFixed(2))} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))changeLayer(l=>l.effects.transform.offset_x=Math.max(-2,Math.min(2,v/100)),"Set precise X position");}}/></label>
                  <label className="field-label">Y (%)<input type="number" step="0.1" min="-200" max="200" value={Number((selectedLayer.effects.transform.offset_y*100).toFixed(2))} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))changeLayer(l=>l.effects.transform.offset_y=Math.max(-2,Math.min(2,v/100)),"Set precise Y position");}}/></label>
                </div>
                <div className="precision-transform-grid">
                  <label className="field-label">Width (px)<input type="number" min="1" max={document.document.canvas_size*2} step="1" value={Math.round(document.document.canvas_size*(1-2*selectedLayer.base.padding.amount)*selectedLayer.effects.transform.scale)} onChange={e=>{const v=Number(e.target.value),base=documentRef.current.document.canvas_size*(1-2*selectedLayer.base.padding.amount);if(Number.isFinite(v)&&v>0&&base>0)changeLayer(l=>l.effects.transform.scale=Math.max(.1,Math.min(2,v/base)),"Set precise object width");}}/></label>
                  <label className="field-label">Height (px)<input type="number" min="1" max={document.document.canvas_size*2} step="1" value={Math.round(document.document.canvas_size*(1-2*selectedLayer.base.padding.amount)*selectedLayer.effects.transform.scale)} onChange={e=>{const v=Number(e.target.value),base=documentRef.current.document.canvas_size*(1-2*selectedLayer.base.padding.amount);if(Number.isFinite(v)&&v>0&&base>0)changeLayer(l=>l.effects.transform.scale=Math.max(.1,Math.min(2,v/base)),"Set precise object height");}}/></label>
                </div>
                <label className="field-label">Padding <span className="field-value">{Math.round(selectedLayer.base.padding.amount*100)}%</span><input type="range" min="0" max="45" value={selectedLayer.base.padding.amount*100} onChange={e => changeLayer(l => l.base.padding.amount=Number(e.target.value)/100,"Changed padding")}/></label>
                <label className="field-label">Rotation <span className="field-value">{Math.round(selectedLayer.effects.transform.rotation)}°</span><input type="range" min="-180" max="180" value={selectedLayer.effects.transform.rotation} onChange={e => changeLayer(l => l.effects.transform.rotation=Number(e.target.value),"Rotated layer")}/></label>
                <label className="field-label">Scale <span className="field-value">{Math.round(selectedLayer.effects.transform.scale*100)}%</span><input type="range" min="10" max="200" value={selectedLayer.effects.transform.scale*100} onChange={e => changeLayer(l => l.effects.transform.scale=Number(e.target.value)/100,"Scaled layer")}/></label>
                <label className="field-label">Horizontal position <span className="field-value">{Math.round(selectedLayer.effects.transform.offset_x*100)}%</span><input type="range" min="-200" max="200" value={selectedLayer.effects.transform.offset_x*100} onChange={e=>changeLayer(l=>l.effects.transform.offset_x=Number(e.target.value)/100,"Moved layer horizontally")}/></label>
                <label className="field-label">Vertical position <span className="field-value">{Math.round(selectedLayer.effects.transform.offset_y*100)}%</span><input type="range" min="-200" max="200" value={selectedLayer.effects.transform.offset_y*100} onChange={e=>changeLayer(l=>l.effects.transform.offset_y=Number(e.target.value)/100,"Moved layer vertically")}/></label>
              </InspectorSection>
              <InspectorSection title="Overlay">
                <label className="field-label">Content type<select value={selectedLayer.overlay.kind} onChange={e => changeLayer(l => l.overlay.kind=e.target.value as Layer["overlay"]["kind"],"Changed overlay")}>{["none","text","glyph","symbol","file"].map(k=><option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}</select></label>
                {selectedLayer.overlay.kind === "text" && <>
                  <label className="field-label">Text<input maxLength={128} value={selectedLayer.overlay.text} onChange={e => changeLayer(l => l.overlay.text=e.target.value,"Edited text")}/></label>
                  <label className="field-label">Font family<input list="icon-studio-font-families" value={selectedLayer.overlay.font_family} onChange={e=>changeLayer(l=>l.overlay.font_family=e.target.value,"Changed font")}/><datalist id="icon-studio-font-families">{fontFamilies.map(family=><option key={family} value={family}/>)}</datalist></label>
                  <label className="field-label">Font size <span className="field-value">{Math.round(selectedLayer.overlay.font_size)} px</span><input type="range" min="8" max="512" value={selectedLayer.overlay.font_size} onChange={e=>changeLayer(l=>l.overlay.font_size=Number(e.target.value),"Changed font size")}/></label>
                  <label className="field-label">Font weight <span className="field-value">{selectedLayer.overlay.font_weight}</span><input type="range" min="100" max="900" step="100" value={selectedLayer.overlay.font_weight} onChange={e=>changeLayer(l=>l.overlay.font_weight=Number(e.target.value),"Changed font weight")}/></label>
                  <label className="field-label">Alignment<select value={selectedLayer.overlay.alignment} onChange={e=>changeLayer(l=>l.overlay.alignment=e.target.value as Layer["overlay"]["alignment"],"Changed text alignment")}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                  <label className="field-label">Letter spacing <span className="field-value">{selectedLayer.overlay.letter_spacing.toFixed(1)} px</span><input type="range" min="-40" max="100" value={selectedLayer.overlay.letter_spacing} onChange={e=>changeLayer(l=>l.overlay.letter_spacing=Number(e.target.value),"Changed letter spacing")}/></label>
                  <label className="switch-row"><span>Italic</span><input type="checkbox" checked={selectedLayer.overlay.italic} onChange={e=>changeLayer(l=>l.overlay.italic=e.target.checked,"Toggled italic")}/></label>
                  <label className="switch-row"><span>Bold</span><input type="checkbox" checked={selectedLayer.overlay.bold} onChange={e=>changeLayer(l=>l.overlay.bold=e.target.checked,"Toggled bold")}/></label>
                </>}
                {selectedLayer.overlay.kind === "glyph" && <label className="field-label">Glyph<input maxLength={2} value={selectedLayer.overlay.glyph} onChange={e => changeLayer(l => l.overlay.glyph=e.target.value,"Changed glyph")}/></label>}
                {selectedLayer.overlay.kind !== "none" && <>
                  <label className="field-label color-field">Overlay color <span className="color-control"><input type="color" value={selectedLayer.overlay.color.slice(0,7)} onChange={e=>changeLayer(l=>l.overlay.color=e.target.value,"Changed overlay color")}/><input value={selectedLayer.overlay.color} onChange={e=>changeLayer(l=>l.overlay.color=e.target.value,"Changed overlay color")}/></span></label>
                  <label className="field-label">Overlay opacity <span className="field-value">{Math.round(selectedLayer.overlay.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.overlay.opacity*100} onChange={e=>changeLayer(l=>l.overlay.opacity=Number(e.target.value)/100,"Changed overlay opacity")}/></label>
                  <label className="field-label">Overlay size <span className="field-value">{Math.round(selectedLayer.overlay.scale*100)}%</span><input type="range" min="5" max="100" value={selectedLayer.overlay.scale*100} onChange={e=>changeLayer(l=>l.overlay.scale=Number(e.target.value)/100,"Changed overlay size")}/></label>
                  <label className="field-label">Overlay X <span className="field-value">{Math.round(selectedLayer.overlay.offset_x*100)}%</span><input type="range" min="-200" max="200" value={selectedLayer.overlay.offset_x*100} onChange={e=>changeLayer(l=>l.overlay.offset_x=Number(e.target.value)/100,"Moved overlay horizontally")}/></label>
                  <label className="field-label">Overlay Y <span className="field-value">{Math.round(selectedLayer.overlay.offset_y*100)}%</span><input type="range" min="-200" max="200" value={selectedLayer.overlay.offset_y*100} onChange={e=>changeLayer(l=>l.overlay.offset_y=Number(e.target.value)/100,"Moved overlay vertically")}/></label>
                </>}
                {selectedLayer.overlay.kind === "symbol" && <label className="field-label">Symbol<select value={selectedLayer.overlay.symbol} onChange={e => changeLayer(l => l.overlay.symbol=e.target.value,"Changed symbol")}>{["sparkle","check","plus","minus","cross","dot"].map(k=><option key={k}>{k}</option>)}</select></label>}
              </InspectorSection>
              {selectedGroup && <section className="inspector-section">
                <div className="inspector-section-title">Group <ChevronDown size={14}/></div>
                <label className="field-label">Group name<input value={selectedGroup.name} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.name=e.target.value;commit(next,"Renamed group");}}/></label>
                <label className="field-label">Group opacity <span className="field-value">{Math.round(selectedGroup.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedGroup.opacity*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.opacity=Number(e.target.value)/100;commit(next,"Changed group opacity");}}/></label>
                <label className="field-label">Group rotation <span className="field-value">{Math.round(selectedGroup.transform.rotation)}°</span><input type="range" min="-180" max="180" value={selectedGroup.transform.rotation} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.rotation=Number(e.target.value);commit(next,"Rotated group");}}/></label>
                <label className="field-label">Group scale <span className="field-value">{Math.round(selectedGroup.transform.scale*100)}%</span><input type="range" min="10" max="200" value={selectedGroup.transform.scale*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.scale=Number(e.target.value)/100;commit(next,"Scaled group");}}/></label>
                <label className="field-label">Group X <span className="field-value">{Math.round(selectedGroup.transform.offset_x*100)}%</span><input type="range" min="-200" max="200" value={selectedGroup.transform.offset_x*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.offset_x=Number(e.target.value)/100;commit(next,"Moved group horizontally");}}/></label>
                <label className="field-label">Group Y <span className="field-value">{Math.round(selectedGroup.transform.offset_y*100)}%</span><input type="range" min="-200" max="200" value={selectedGroup.transform.offset_y*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.offset_y=Number(e.target.value)/100;commit(next,"Moved group vertically");}}/></label>
                <label className="switch-row"><span>Group visible</span><input type="checkbox" checked={selectedGroup.visible} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.visible=e.target.checked;commit(next,"Changed group visibility");}}/></label>
                <label className="switch-row"><span>Group locked</span><input type="checkbox" checked={selectedGroup.locked} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.locked=e.target.checked;commit(next,"Changed group lock");}}/></label>
                <div className="component-actions"><button className="quiet-button" onClick={ungroupSelected}><Layers3 size={13}/> Ungroup layers</button><button className="quiet-button" onClick={()=>void saveReusableComponent()}><Save size={13}/> Save component</button></div>
              </section>}
              <InspectorSection title="Effects">
                <label className="switch-row"><span>Drop shadow</span><input type="checkbox" checked={selectedLayer.effects.shadow.enabled} onChange={e => changeLayer(l => l.effects.shadow.enabled=e.target.checked,"Toggled shadow")}/></label>
                <label className="field-label">Shadow blur <span className="field-value">{Math.round(selectedLayer.effects.shadow.blur*100)}%</span><input type="range" min="0" max="50" value={selectedLayer.effects.shadow.blur*100} onChange={e => changeLayer(l => l.effects.shadow.blur=Number(e.target.value)/100,"Changed shadow")}/></label>
                <label className="field-label color-field">Shadow color <span className="color-control"><input type="color" value={selectedLayer.effects.shadow.color.slice(0,7)} onChange={e=>changeLayer(l=>l.effects.shadow.color=e.target.value,"Changed shadow color")}/><input value={selectedLayer.effects.shadow.color} onChange={e=>changeLayer(l=>l.effects.shadow.color=e.target.value,"Changed shadow color")}/></span></label>
                <label className="field-label">Shadow opacity <span className="field-value">{Math.round(selectedLayer.effects.shadow.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.effects.shadow.opacity*100} onChange={e=>changeLayer(l=>l.effects.shadow.opacity=Number(e.target.value)/100,"Changed shadow opacity")}/></label>
                <label className="field-label">Shadow X <span className="field-value">{Math.round(selectedLayer.effects.shadow.offset_x*100)}%</span><input type="range" min="-200" max="200" value={selectedLayer.effects.shadow.offset_x*100} onChange={e=>changeLayer(l=>l.effects.shadow.offset_x=Number(e.target.value)/100,"Moved shadow horizontally")}/></label>
                <label className="field-label">Shadow Y <span className="field-value">{Math.round(selectedLayer.effects.shadow.offset_y*100)}%</span><input type="range" min="-200" max="200" value={selectedLayer.effects.shadow.offset_y*100} onChange={e=>changeLayer(l=>l.effects.shadow.offset_y*Number(e.target.value)/100,"Moved shadow vertically")}/></label>
              </InspectorSection>
            </>}
            {inspectorTab === "layer" && selectedLayerIds.length > 1 && <section className="inspector-section multi-selection-section">
              <div className="inspector-section-title">Selection <span className="field-value">{selectedLayerIds.length} layers</span></div>
              <div className="field-help">Shift-click to extend a range. Command/Ctrl-click to toggle layers. Arrow keys move the selection; hold Shift for 10 px.</div>
              <div className="component-actions">
                <button className="quiet-button" onClick={groupSelectedLayers}><Layers2 size={13}/> Group selection</button>
                <button className="quiet-button" onClick={alignSelectionCenters}>Align centers</button>
                <button className="quiet-button" onClick={()=>distributeSelection("horizontal")}>Distribute X</button>
                <button className="quiet-button" onClick={()=>distributeSelection("vertical")}>Distribute Y</button>
                <button className="quiet-button" onClick={duplicateSelectedLayers}><Copy size={13}/> Duplicate</button>
                <button className="quiet-button" onClick={removeSelectedLayers}><Trash2 size={13}/> Delete</button>
              </div>
            </section>}
            {inspectorTab === "export" && <section className="inspector-section">
              <div className="inspector-section-title">Export target <ChevronDown size={14}/></div>
              <label className="field-label">Format<select value={exportFormat} onChange={e => {
                const format=e.target.value as ExportFormat;
                setExportFormat(format);
                const allowed=format==="ico"?[16,24,32,48,64,128,256]:format==="icns"?[16,32,64,128,256,512,1024]:[16,32,48,64,128,256,512,1024];
                setExportSize(current=>allowed.includes(current)?current:allowed[allowed.length-1]);
              }}>{["png","svg","ico","icns"].map(f=><option key={f} disabled={!desktop && (f==="ico" || f==="icns")}>{f}</option>)}</select></label>
              {exportFormat !== "svg" && <label className="field-label">Size<select value={exportSize} onChange={e => setExportSize(Number(e.target.value))}>{exportSizes.map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>}
              <button className="export-button export-wide" onClick={exportProject}><Download size={14}/> Export {exportFormat.toUpperCase()}</button>
            </section>
            }
            {inspectorTab === "layer" && !selectedLayer && <div className="empty-inspector">Select a layer to edit its appearance, geometry and effects.</div>}
          </div>
          <div className="right-panel-footer"><span className="status-dot"/>{status}</div>
        </aside>
      </div>
      {browserRecoveryCandidate && <div className="browser-recovery-backdrop">
        <section className="browser-recovery-dialog" role="dialog" aria-modal="true" aria-labelledby="browser-recovery-title">
          <div className="eyebrow">RECOVERY AVAILABLE</div>
          <h2 id="browser-recovery-title">Recover unsaved work?</h2>
          <p>Icon Studio found a browser recovery snapshot from a previous editing session. Review it before restoring.</p>
          <div className="browser-recovery-preview">
            {browserRecoveryPreview&&<img src={browserRecoveryPreview} alt="Preview of recovered icon artwork"/>}
            <div><b>{browserRecoveryCandidate.document.document.name||"Untitled icon"}</b>
              <small>Saved {new Date(browserRecoveryCandidate.savedAt).toLocaleString()}</small>
              <small>{browserRecoveryCandidate.document.layers.length} layers · {browserRecoveryCandidate.document.artboards.length+1} artboards</small>
            </div>
          </div>
          <div className="browser-recovery-actions">
            <button className="quiet-button" onClick={()=>void discardBrowserRecovery()}>Discard recovery</button>
            <button className="primary-button" onClick={restoreBrowserRecovery}>Restore snapshot</button>
          </div>
        </section>
      </div>}
      {showCommandPalette && <CommandPalette commands={paletteCommands} close={()=>setShowCommandPalette(false)}/>}
      {showPreferences && <SettingsPage initialTab={settingsTab} info={appInfo} desktop={desktop}
        shortcutOverrides={shortcutOverrides} setShortcutOverrides={setShortcutOverrides}
        snapGuides={snapToGuides} setSnapGuides={setSnapToGuides}
        uiFont={uiFont} setUiFont={setUiFont} uiWeight={uiWeight} setUiWeight={setUiWeight} fontFamilies={fontFamilies}
        daylight={daylightMode} setDaylight={setDaylightMode} grid={showGrid} setGrid={setShowGrid}
        snap={snapToCenter} setSnap={setSnapToCenter} interval={autosaveIntervalMinutes} setInterval={setAutosaveIntervalMinutes}
        recovery={askBeforeRecovery} setRecovery={setAskBeforeRecovery} confirmNew={confirmBeforeNew} setConfirmNew={setConfirmBeforeNew}
        close={()=>setShowPreferences(false)}/>}
      {showStudio && <StudioWorkbench initialSection={studioSection} presetThumbnail={preset=><PresetThumbnail preset={preset}/>} doc={document} selectedIds={selectedLayerIds} components={components}
        presets={presets} assets={assets} symbols={symbols} close={()=>setShowStudio(false)}
        update={(next,label)=>commit(next,label)} combine={combineSelection}
        switchBoard={switchArtboard} insertComponent={insertComponent} saveComponent={()=>void saveReusableComponent()}
        refreshComponents={()=>void refreshComponents()} applyPreset={applyPreset} applyAsset={applyAsset}
        applySymbol={applySymbol} importAsset={()=>void importAsset()} report={(message,error)=>{if(error)setError(message);else setStatus(message);}}/>}
      <footer className="app-footer">
        <div className="footer-left"><span className="status-dot"/><span>{error ? "Needs attention" : status}</span>{error && <span className="error-inline" title={error}>{error}</span>}</div>
        <div className="footer-right"><span>{filePath ? filePath.split(/[\\/]/).pop() : "Unsaved project"}</span></div>
      </footer>
    </div>
  );
}
export default App;