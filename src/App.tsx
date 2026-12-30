import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Activity, ArrowDown, ArrowUp, CircleHelp, CloudDownload, Copy, ClipboardCopy, ClipboardPaste, Download, Eye, EyeOff, FileImage, History, Lock, PenTool, Unlock,
  FolderOpen, Grid2X2, Layers2, Layers3, MousePointer2, Plus, Redo2, Save, Search,
  Settings2, Shapes, Sparkles, Square, Trash2, Type, Undo2, Upload, WandSparkles, ChevronDown,
} from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, isDesktop } from "./lib/bridge";
import { localPreview } from "./lib/preview";
import BatchExportWidget from "./features/export/BatchExportWidget";
import { formatBezierPath, insertBezierNode, parseBezierPath, type BezierNode } from "./lib/path-editor";
import { linearGradientAngleFromHandle, linearGradientEndpoints } from "./lib/gradient-editor";
import type { PathNode } from "./lib/path-editor";
import { createLayer, starterDocument } from "./contracts";
import { filterLayers } from "./lib/layer-filter";
import type { AppInfo, Artboard, AssetEntry, GlyphEntry, Gradient, Group, IconDocument, IconifyAttribution, IconifySearchResult, Layer, PresetEntry, Shape, SymbolEntry, UserComponent } from "./contracts";

type Panel = "layers" | "presets" | "assets" | "iconify";
type ExportFormat = "png" | "svg" | "ico" | "icns";
type DragState = { pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number; scale: number; mode: "move" | "resize"; before: IconDocument; groupId: string | null };
type PathDragState = { pointerId: number; index: number; handle: "node" | "in" | "out"; nodes: BezierNode[]; closed: boolean; before: IconDocument; moved: boolean };
type GradientDragState = { pointerId: number; handle: "center" | "radius" | "linear-start" | "linear-end"; start: Gradient; before: IconDocument; moved: boolean };
const SHAPES: Shape[] = ["rounded", "squircle", "square", "circle", "diamond", "hexagon", "star", "badge", "path", "none"];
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
  const [glyphs, setGlyphs] = useState<GlyphEntry[]>([]);
  const [fontFamilies, setFontFamilies] = useState<string[]>([]);
  const [symbols, setSymbols] = useState<SymbolEntry[]>([]);
  const [iconifyQuery, setIconifyQuery] = useState("");
  const [iconifyResults, setIconifyResults] = useState<IconifySearchResult[]>([]);
  const [iconifyAttributions, setIconifyAttributions] = useState<IconifyAttribution[]>([]);
  const [components, setComponents] = useState<UserComponent[]>([]);
  const [layerClipboard, setLayerClipboard] = useState<{layers:Layer[];group:Group|null}|null>(null);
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
  const [snapGuides, setSnapGuides] = useState({x:false,y:false});
  const [autosaveIntervalMinutes, setAutosaveIntervalMinutes] = useState(2);
  const [confirmBeforeNew, setConfirmBeforeNew] = useState(true);
  const [askBeforeRecovery, setAskBeforeRecovery] = useState(true);
  const [showPreferences, setShowPreferences] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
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
  const pathDragRef = useRef<PathDragState | null>(null);
  const gradientDragRef = useRef<GradientDragState | null>(null);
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
  const editableBezierPath = selectedLayer?.base.shape === "path" ? parseBezierPath(selectedLayer.base.custom_path) : null;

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
      setPreview(localPreview(document));
      setStatus("Preview mode · launch the Tauri desktop app for native file operations");
      return;
    }
    let alive = true;
    (async () => {
      try {
        const storedSettings = await api.getSettings();
        let doc = await api.getDocument();
        const recovery = await api.restoreAutosave();
        if (recovery) {
          if (storedSettings.askBeforeRecovery === false || window.confirm("Icon Studio found a recovery copy from an earlier session. Restore it?")) {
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
        if (typeof storedSettings.autosaveIntervalMinutes === "number") setAutosaveIntervalMinutes(Math.min(30,Math.max(1,storedSettings.autosaveIntervalMinutes)));
        if (typeof storedSettings.confirmBeforeNew === "boolean") setConfirmBeforeNew(storedSettings.confirmBeforeNew);
        if (typeof storedSettings.askBeforeRecovery === "boolean") setAskBeforeRecovery(storedSettings.askBeforeRecovery);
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
    if (!desktop || !settingsReady) return;
    const timer = window.setInterval(() => {
      // Recovery snapshots are only useful while there are unsaved edits.
      // Keep one write in flight so a slower disk operation cannot overwrite a newer snapshot.
      if (!isDirty || autosaveInFlight.current) return;
      const snapshot = clone(documentRef.current);
      const version = editVersion.current;
      const pending = api.autosave(snapshot)
        .then(() => { if (editVersion.current === version && isDirty) setStatus("Recovery snapshot saved"); })
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
        .finally(() => { if (autosaveInFlight.current === pending) autosaveInFlight.current = null; });
      autosaveInFlight.current = pending;
    }, autosaveIntervalMinutes * 60_000);
    return () => window.clearInterval(timer);
  }, [desktop, settingsReady, autosaveIntervalMinutes, isDirty]);
  useEffect(() => {
    if (desktop && settingsReady) void api.setSettings({
      showGrid, snapToCenter, autosaveIntervalMinutes, confirmBeforeNew, askBeforeRecovery,
    }).catch(() => undefined);
  }, [showGrid, snapToCenter, autosaveIntervalMinutes, confirmBeforeNew, askBeforeRecovery, desktop, settingsReady]);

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
    mutate(layer); commit(next, label);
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
    changeLayer(layer => { layer.base.custom_path = formatBezierPath(nodes, editableBezierPath.closed); }, "Moved vector node");
  };
  const addPathNode = () => {
    if (!editableBezierPath) return;
    const nodes = insertBezierNode(editableBezierPath.nodes, editableBezierPath.closed);
    if (nodes.length === editableBezierPath.nodes.length) return;
    changeLayer(layer => { layer.base.custom_path = formatBezierPath(nodes, editableBezierPath.closed); }, "Added vector node");
  };
  const removePathNode = (index: number) => {
    if (!editableBezierPath) return;
    const minimum = editableBezierPath.closed ? 3 : 2;
    if (editableBezierPath.nodes.length <= minimum) return;
    const nodes = editableBezierPath.nodes.filter((_, nodeIndex) => nodeIndex !== index);
    changeLayer(layer => { layer.base.custom_path = formatBezierPath(nodes, editableBezierPath.closed); }, "Removed vector node");
  };
  const togglePathClosure = () => {
    if (!editableBezierPath) return;
    changeLayer(layer => {
      layer.base.custom_path = formatBezierPath(editableBezierPath.nodes, !editableBezierPath.closed);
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
        "This document has unsaved changes. Close Icon Studio and keep a recovery snapshot?"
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

  const newProject = async () => {
    if (confirmBeforeNew && isDirty && !window.confirm("Start a new icon? Unsaved changes in this document may be lost.")) return;
    if (desktop) {
      await autosaveInFlight.current?.catch(() => undefined);
      await cancelPendingSync();
      await api.clearAutosave();
    }
    setFilePath(null); undoStack.current = []; redoStack.current = [];
    commit(starterDocument(), "New document");
  };
  const openProject = async () => {
    if (!isDesktop()) { setStatus("Open project is available in the desktop application."); return; }
    if (isDirty && !window.confirm("Discard unsaved changes and open another project?")) return;
    try {
      const path = await open({ multiple: false, filters: [{ name: "Icon Studio project", extensions: ["icstudio", "json"] }] });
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
    if (!isDesktop()) { setStatus("Save project is available in the desktop application."); return; }
    try {
      const path = filePath || await save({ defaultPath: `${documentRef.current.document.name.replace(/[^a-z0-9-_ ]/gi, "-")}.icstudio`,
        filters: [{ name: "Icon Studio project", extensions: ["icstudio"] }] });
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
      await api.deleteAsset(asset.path);
      setAssets(await api.listAssets());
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
    const target = next.artboards.pop()!;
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
  const saveReusableComponent = async () => {
    const current = documentRef.current;
    if (current.selected === null) { setStatus("Select a layer or group first."); return; }
    const layer = current.layers[current.selected];
    const group = layer.group_id ? current.groups.find(item => item.id === layer.group_id) ?? null : null;
    const layers = group
      ? group.layer_ids.map(id => current.layers.find(item => item.id === id)).filter((item): item is Layer => Boolean(item)).map(clone)
      : [{ ...clone(layer), group_id: null }];
    const name = window.prompt("Save reusable component as", group?.name ?? layer.name);
    if (!name?.trim()) return;
    try {
      await api.saveComponent(name.trim(), layers, group ? clone(group) : null);
      setComponents(await api.listComponents());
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
      await api.deleteComponent(component.id);
      setComponents(await api.listComponents());
      setStatus(`Deleted component: ${component.name}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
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
    const current=documentRef.current;
    if(current.selected===null) return;
    const selected=current.layers[current.selected];
    if(!selected) return;
    const group=selected.group_id ? current.groups.find(item=>item.id===selected.group_id) ?? null : null;
    const layers=group
      ? group.layer_ids.map(id=>current.layers.find(layer=>layer.id===id)).filter((layer):layer is Layer=>Boolean(layer))
      : [selected];
    if(!layers.length) return;
    setLayerClipboard({layers:clone(layers),group:group?clone(group):null});
    setStatus(group ? `Copied group: ${group.name}` : `Copied layer: ${selected.name}`);
  };
  const cutSelectedLayers = () => {
    const current=documentRef.current;
    if(current.selected===null) return;
    const selected=current.layers[current.selected];
    if(!selected || selected.locked) return;
    const group=selected.group_id ? current.groups.find(item=>item.id===selected.group_id) ?? null : null;
    if(group?.locked) return;
    const members=group
      ? group.layer_ids.map(id=>current.layers.find(layer=>layer.id===id)).filter((layer):layer is Layer=>Boolean(layer))
      : [selected];
    if(members.some(layer=>layer.locked)) return;
    copySelectedLayers();
    const next=clone(current);
    const removeIds=new Set(members.map(layer=>layer.id));
    const first=next.layers.findIndex(layer=>removeIds.has(layer.id));
    next.layers=next.layers.filter(layer=>!removeIds.has(layer.id));
    if(group) next.groups=next.groups.filter(item=>item.id!==group.id);
    next.selected=next.layers.length ? Math.min(Math.max(first,0),next.layers.length-1) : null;
    commit(next,group?"Cut group":"Cut layer");
  };

  const pasteCopiedLayers = () => {
    if(!layerClipboard) return;
    const next=clone(documentRef.current);
    if(next.layers.length+layerClipboard.layers.length>200){
      setError("A document can contain at most 200 layers.");return;
    }
    const idMap=new Map<string,string>();
    layerClipboard.layers.forEach(layer=>idMap.set(layer.id,crypto.randomUUID()));
    const inserted=layerClipboard.layers.map(layer=>{
      const copy=clone(layer);
      copy.id=idMap.get(layer.id)!;
      copy.group_id=null;
      copy.name=`${layer.name} copy`;
      return copy;
    });
    if(layerClipboard.group){
      const group=clone(layerClipboard.group);
      group.id=crypto.randomUUID();
      group.name=`${group.name} copy`;
      group.layer_ids=layerClipboard.group.layer_ids.map(id=>idMap.get(id)).filter((id):id is string=>Boolean(id));
      inserted.forEach(layer=>{layer.group_id=group.id;});
      next.groups.push(group);
    }
    const firstIndex=next.layers.length;
    next.layers.push(...inserted);
    next.selected=firstIndex;
    commit(next,layerClipboard.group?"Pasted group":"Pasted layer");
    setPanel("layers");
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

  const alignSelectionCenters = () => {
    const current = documentRef.current;
    const layers = current.layers.filter(layer => selectedLayerIds.includes(layer.id));
    if (layers.length < 2) return;
    const first = layers[0];
    const reference = (first.group_id ? current.groups.find(group => group.id === first.group_id)?.transform : null) ?? first.effects.transform;
    const next = clone(current), transformedGroups = new Set<string>();
    for (const layer of next.layers) {
      if (!selectedLayerIds.includes(layer.id) || layer.locked) continue;
      if (layer.group_id) {
        if (transformedGroups.has(layer.group_id)) continue;
        transformedGroups.add(layer.group_id);
        const group = next.groups.find(item => item.id === layer.group_id);
        if (group && !group.locked) { group.transform.offset_x = reference.offset_x; group.transform.offset_y = reference.offset_y; }
      } else {
        layer.effects.transform.offset_x = reference.offset_x;
        layer.effects.transform.offset_y = reference.offset_y;
      }
    }
    commit(next, "Aligned selection centers");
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
      const active=drag.handle==="in"?"inHandle":"outHandle";
      const opposite=drag.handle==="in"?"outHandle":"inHandle";
      node[active]={x,y};
      node[opposite]={x:2*node.x-x,y:2*node.y-y};
    }
    const next=clone(documentRef.current);
    if(next.selected===null || !next.layers[next.selected]) return;
    next.layers[next.selected].base.custom_path=formatBezierPath(nodes,drag.closed);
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
        group.transform.offset_x = Math.max(-.5, Math.min(.5, group.transform.offset_x + dx));
        group.transform.offset_y = Math.max(-.5, Math.min(.5, group.transform.offset_y + dy));
        movedGroups.add(group.id);
      } else {
        layer.effects.transform.offset_x = Math.max(-.5, Math.min(.5, layer.effects.transform.offset_x + dx));
        layer.effects.transform.offset_y = Math.max(-.5, Math.min(.5, layer.effects.transform.offset_y + dy));
      }
      changed = true;
    }
    if (changed) commit(next, "Nudged selection");
  };

  const handleStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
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
    const pan=panRef.current;
    if(!pan || pan.pointerId!==event.pointerId) return;
    setCanvasOffset({
      x:pan.offsetX+event.clientX-pan.lastX,
      y:pan.offsetY+event.clientY-pan.lastY,
    });
  };
  const finishStagePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan=panRef.current;
    if(!pan || pan.pointerId!==event.pointerId) return;
    panRef.current=null;
    setIsPanning(false);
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
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      offsetX: transform.offset_x, offsetY: transform.offset_y,
      scale: transform.scale, mode, before: clone(current), groupId: group?.id ?? null };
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
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - drag.startX) / rect.width;
    const dy = (event.clientY - drag.startY) / rect.height;
    if (drag.mode === "move") {
      const rawX = Math.max(-.5, Math.min(.5, drag.offsetX + dx));
      const rawY = Math.max(-.5, Math.min(.5, drag.offsetY + dy));
      const snapX = snapToCenter && !event.altKey && Math.abs(rawX) < 0.025;
      const snapY = snapToCenter && !event.altKey && Math.abs(rawY) < 0.025;
      transform.offset_x = snapX ? 0 : rawX;
      transform.offset_y = snapY ? 0 : rawY;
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
      const modifier = event.metaKey || event.ctrlKey;
      const target = event.target as HTMLElement | null;
      const editing = Boolean(target && (
        ["INPUT","TEXTAREA","SELECT"].includes(target.tagName) || target.isContentEditable
      ));
      const key = event.key.toLowerCase();

      if (event.key === "Escape") {
        setShowRecent(false);
        setShowPreferences(false);
        setShowShortcuts(false);
        const active = documentRef.current.selected === null ? null : documentRef.current.layers[documentRef.current.selected]?.id ?? null;
        setSelectedLayerIds(active ? [active] : []);
      }
      if (modifier && key === "k") {
        event.preventDefault();
        setShowRecent(false);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (editing) return;

      if (modifier && key === "a") {
        event.preventDefault();
        setSelectedLayerIds(documentRef.current.layers.map(layer => layer.id));
        return;
      }
      if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) {
        event.preventDefault();
        const pixels = event.shiftKey ? 10 : 1;
        const step = pixels / Math.max(1, documentRef.current.document.canvas_size);
        nudgeSelection(
          event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
          event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0,
        );
        return;
      }
      if (modifier && key === "s") { event.preventDefault(); void saveProject(); }
      if (modifier && key === "c") { event.preventDefault(); copySelectedLayers(); }
      if (modifier && key === "v") { event.preventDefault(); pasteCopiedLayers(); }
      if (modifier && key === "x") { event.preventDefault(); cutSelectedLayers(); }
      if (modifier && key === "o") { event.preventDefault(); void openProject(); }
      if (modifier && key === "n") { event.preventDefault(); newProject(); }
      if (modifier && key === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
      if (modifier && (key === "y" || (key === "z" && event.shiftKey))) { event.preventDefault(); redo(); }
      if (modifier && key === "e") { event.preventDefault(); void exportProject(); }
      if (modifier && key === "d") { event.preventDefault(); duplicateSelectedLayers(); }
      if (modifier && key === "g") { event.preventDefault(); selectedLayerIds.length > 1 ? groupSelectedLayers() : groupWithPrevious(); }
      if (modifier && key === "0") { event.preventDefault(); setZoom(1); setCanvasOffset({x:0,y:0}); }
      if (modifier && (key === "=" || key === "+")) { event.preventDefault(); setZoom(value=>Math.min(2.5,Number((value+0.1).toFixed(2)))); }
      if (modifier && key === "-") { event.preventDefault(); setZoom(value=>Math.max(0.25,Number((value-0.1).toFixed(2)))); }
      if (event.altKey && event.key === "ArrowUp") { event.preventDefault(); moveLayer(-1); }
      if (event.altKey && event.key === "ArrowDown") { event.preventDefault(); moveLayer(1); }
      if (event.key === "Backspace" || event.key === "Delete") { event.preventDefault(); removeSelectedLayers(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const filteredPresets = useMemo(() => presets.filter(p => `${p.name} ${p.category} ${p.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [presets, search]);
  const filteredAssets = useMemo(() => assets.filter(a => `${a.name} ${a.kind}`.toLowerCase().includes(search.toLowerCase())), [assets, search]);
  const filteredSymbols = useMemo(() => symbols.filter(s => `${s.name} ${s.category}`.toLowerCase().includes(search.toLowerCase())), [symbols, search]);
  const filteredGlyphs = useMemo(() => glyphs.filter(g => `${g.name} ${g.category} ${g.tags.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [glyphs, search]);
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

  return (
    <div className="app-shell">
      <header className="titlebar">
        <div className="brand"><div className="brand-mark"><Shapes size={17}/></div><span>Icon Studio</span><span className="version">2.0</span></div>
        <div className="document-tab"><span className="tab-dot"/><span>{document.document.name}</span>{isDirty && <span className="tab-dirty" title="Unsaved changes">●</span>}</div>
        <div className="title-actions">
          <IconButton icon={Undo2} label="Undo (⌘Z)" onClick={undo} disabled={!undoStack.current.length}/>
          <IconButton icon={Redo2} label="Redo (⇧⌘Z)" onClick={redo} disabled={!redoStack.current.length}/>
          <span className="title-separator"/>
          <button className="quiet-button" onClick={() => void newProject()} title="Create a new icon (⌘N)"><Plus size={15}/> New</button>
          <button className="quiet-button" onClick={() => void openProject()} title="Open an icon project (⌘O)"><FolderOpen size={15}/> Open</button>
          <div className="recent-menu-host">
            <button className="quiet-button" onClick={() => setShowRecent(value => !value)} aria-expanded={showRecent}><History size={15}/> Recent</button>
            {showRecent && <div className="recent-menu">
              <div className="recent-menu-heading">RECENT PROJECTS <span>{recent.length}</span></div>
              {recent.map(path=><button key={path} className="recent-menu-item" onClick={()=>void openRecentProject(path)} title={path}>
                <FolderOpen size={14}/><span>{path.split(/[\\/]/).pop() || path}</span>
              </button>)}
              {!recent.length && <div className="recent-empty">Projects you open or save will appear here.</div>}
            </div>}
          </div>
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
            <button className="tool" title="Vector path" onClick={() => addLayer("path")}><PenTool size={18}/></button>
            <button className="tool" title="Assets" onClick={() => setPanel("assets")}><FileImage size={18}/></button>
          </div>
          <div className="rail-divider"/>
          <div className="rail-group">
            <button className={`tool ${panel === "layers" ? "active" : ""}`} title="Layers" onClick={() => setPanel("layers")}><Layers3 size={18}/></button>
            <button className={`tool ${panel === "presets" ? "active" : ""}`} title="Presets" onClick={() => setPanel("presets")}><WandSparkles size={18}/></button>
            <button className={`tool ${panel === "assets" ? "active" : ""}`} title="Asset library" onClick={() => setPanel("assets")}><Grid2X2 size={18}/></button>
            <button className={`tool ${panel === "iconify" ? "active" : ""}`} title="Iconify library" onClick={() => setPanel("iconify")}><CloudDownload size={18}/></button>
          </div>
          <div className="rail-bottom"><button className="tool" title="Preferences" onClick={()=>setShowPreferences(true)}><Settings2 size={18}/></button><button className="tool" title="Keyboard shortcuts" onClick={()=>setShowShortcuts(true)}><CircleHelp size={18}/></button></div>
        </nav>

        <aside className="left-panel">
          <div className="panel-heading">
            <div><div className="eyebrow">WORKSPACE</div><h2>{panel === "layers" ? "Layers" : panel === "presets" ? "Presets" : panel === "iconify" ? "Iconify" : "Assets"}</h2></div>
            {panel === "layers" ? <IconButton icon={Plus} label="Add layer" onClick={() => addLayer()}/> :
              panel === "assets" ? <IconButton icon={Upload} label="Import asset" onClick={importAsset}/> :
              panel === "presets" ? <IconButton icon={Save} label="Save current preset" onClick={savePreset}/> :
              <IconButton icon={CloudDownload} label="Search Iconify" onClick={searchIconify} disabled={iconifyBusy}/>}
          </div>
          <div className="search-box"><Search size={15}/><input ref={searchInputRef} value={search} onChange={e => setSearch(e.target.value)} placeholder={panel === "presets" ? "Search presets…" : panel === "assets" ? "Search assets…" : panel === "iconify" ? "Search Iconify collections…" : "Find a layer…"}/><kbd>⌘ K</kbd></div>
          {panel === "layers" && <div className="panel-content layer-list">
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
            {document.layers.length > 0 && reversedLayers.length === 0 && <div className="empty-note">No layers match “{search}”.<br/>Try another name, shape or overlay.</div>}
            <div className="layer-actions"><IconButton icon={Plus} label="Add layer" onClick={() => addLayer()}/><IconButton icon={ClipboardCopy} label="Copy layer or group (⌘C)" onClick={copySelectedLayers} disabled={!selectedLayer}/><IconButton icon={ClipboardPaste} label="Paste layer or group (⌘V)" onClick={pasteCopiedLayers} disabled={!layerClipboard}/><IconButton icon={Copy} label={selectedLayerIds.length > 1 ? "Duplicate selected layers" : "Duplicate layer or group"} onClick={duplicateSelectedLayers} disabled={!selectedLayer}/><IconButton icon={selectedLayer?.locked ? Unlock : Lock} label={selectedLayer?.locked ? "Unlock layer" : "Lock layer"} onClick={toggleLayerLock} disabled={!selectedLayer}/><IconButton icon={Layers2} label={selectedLayerIds.length > 1 ? "Group selected layers" : "Group with previous layer"} onClick={selectedLayerIds.length > 1 ? groupSelectedLayers : groupWithPrevious} disabled={!selectedLayer || (selectedLayerIds.length < 2 && (document.selected === null || document.selected < 1 || Boolean(selectedLayer?.group_id) || Boolean(selectedLayer?.locked) || Boolean(document.layers[(document.selected ?? 0)-1]?.group_id) || Boolean(document.layers[(document.selected ?? 0)-1]?.locked))}/><IconButton icon={Layers3} label="Ungroup" onClick={ungroupSelected} disabled={!selectedGroup}/><IconButton icon={ArrowUp} label="Move up" onClick={() => moveLayer(-1)} disabled={!selectedLayer}/><IconButton icon={ArrowDown} label="Move down" onClick={() => moveLayer(1)} disabled={!selectedLayer}/><IconButton icon={Trash2} label={selectedLayerIds.length > 1 ? "Delete selected layers" : "Delete layer"} onClick={removeSelectedLayers} disabled={!selectedLayer}/></div>
          </div>}
          {panel === "presets" && <div className="panel-content preset-list">
            <div className="section-caption">DESIGN STARTERS <span>{filteredPresets.length}</span></div>
            {filteredPresets.map(preset => <button className="preset-row" key={preset.id} onClick={() => applyPreset(preset)}>
              <span className="preset-preview"><span style={{background: preset.layers[0]?.base?.fill?.color || "#6877E8"}}><Sparkles size={18}/></span></span>
              <span className="preset-copy"><b>{preset.name}</b><small>{preset.category} · {preset.tags.slice(0,2).join(", ")}</small></span><ChevronDown size={13} className="preset-chevron"/>
            </button>)}
            {!filteredPresets.length && <div className="empty-note">{desktop ? "No matching presets found." : "Launch desktop to load the built-in preset library."}</div>}
            <div className="section-caption asset-section-caption">REUSABLE COMPONENTS <span>{components.length}</span></div>
            {components.map(component=><div className="component-row" key={component.id}><button className="component-insert" onClick={()=>insertComponent(component)}><Layers2 size={16}/><span><b>{component.name}</b><small>{component.layers.length} layers</small></span></button><IconButton icon={Trash2} label={`Delete ${component.name}`} onClick={()=>void removeComponent(component)}/></div>)}
            {!components.length && <div className="empty-note">Save a layer or group from the inspector to reuse it here.</div>}
          </div>}
          {panel === "assets" && <div className="panel-content asset-list">
            <div className="section-caption">YOUR LIBRARY <span>{filteredAssets.length}</span></div>
            <button className="import-card" onClick={importAsset}><Upload size={17}/><span><b>Import asset</b><small>SVG, PNG, JPEG, BMP or ICO</small></span><Plus size={15}/></button>
            {filteredAssets.map(asset => <div className="asset-row asset-row-managed" key={asset.path}><button className="asset-row-button" onClick={() => applyAsset(asset)}><FileImage size={17}/><span><b>{asset.name}</b><small>{asset.kind.toUpperCase()} · {Math.ceil(asset.size_bytes/1024)} KB</small></span></button><IconButton icon={Trash2} label={`Delete ${asset.name}`} onClick={()=>void deleteAsset(asset)}/></div>)}
            <div className="section-caption asset-section-caption">BUNDLED SYMBOLS <span>{filteredSymbols.length}</span></div>
            {filteredSymbols.map(symbol => <button className="asset-row asset-row-button" key={symbol.path} onClick={() => applySymbol(symbol)}><Shapes size={17}/><span><b>{symbol.name}</b><small>SVG · {symbol.category}</small></span></button>)}
            <div className="section-caption asset-section-caption">GLYPH CATALOG <span>{filteredGlyphs.length}</span></div>
            <div className="glyph-grid">{filteredGlyphs.slice(0,120).map(glyph=><button key={glyph.character} title={glyph.name} onClick={()=>applyGlyph(glyph)}>{glyph.character}</button>)}</div>
            {!filteredAssets.length && !filteredSymbols.length && !filteredGlyphs.length && <div className="empty-note">Imported assets and bundled catalogs will appear here.</div>}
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
          <div className="panel-footer"><span className="status-dot"/><span>{desktop ? "Local workspace" : "Browser preview"}</span><span className="panel-footer-right">{document.artboards.length + 1} artboards</span></div>
        </aside>

        <main className="canvas-workspace">
          <div className="canvas-toolbar">
            <div className="canvas-breadcrumb"><span>{document.document.name}</span><span>/</span><b>{document.active_artboard_name}</b></div>
            <div className="canvas-tools"><span className="canvas-dimensions">{document.document.canvas_size} × {document.document.canvas_size}</span><select className="platform-preview-select" value={platformPreview} onChange={e=>setPlatformPreview(e.target.value as typeof platformPreview)}><option value="neutral">Preview</option><option value="ios">iOS mask</option><option value="android">Android mask</option><option value="windows">Windows tile</option></select><span className="toolbar-divider"/><button className="zoom-control" onClick={() => setZoom(v => Math.max(.25, Number((v-.1).toFixed(2))))}>−</button><button className="zoom-control zoom-readout" title="Reset canvas view" onClick={()=>{setZoom(1);setCanvasOffset({x:0,y:0});}}>{Math.round(zoom*100)}%</button><button className="zoom-control" onClick={() => setZoom(v => Math.min(2.5, Number((v+.1).toFixed(2))))}>+</button></div>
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
                onPointerDown={handleCanvasPointerDown} onPointerMove={handleCanvasPointerMove}
                onPointerUp={finishCanvasPointer} onPointerCancel={finishCanvasPointer}>
                {preview ? <div className="artboard-svg" dangerouslySetInnerHTML={{ __html: preview }}/> : <div className="loading-canvas"><Activity size={20}/> Rendering…</div>}
                {showGrid && <div className="pixel-grid"/>}
                {snapGuides.x && <div className="snap-guide snap-guide-vertical"/>}
                {snapGuides.y && <div className="snap-guide snap-guide-horizontal"/>}
                {(radialGradientGeometry || linearGradientGeometry) && <svg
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
                {selectedLayer && <div className="selection-outline"><i/><i/><i/><i className="resize-handle"/></div>}
              </div>
              <div className="artboard-label">{document.active_artboard_name} <span>{document.document.canvas_size}px</span></div>
            </div>
            <div className="canvas-hint"><MousePointer2 size={13}/> Drag to move · middle-drag to pan · scroll to zoom</div>
          </div>
          <footer className="canvas-status"><span><span className="status-dot"/> All changes local</span><span>{document.layers.length} objects</span><span>RGB · 8 bit</span><span className="canvas-status-spacer"/><span>Zoom {Math.round(zoom*100)}%</span></footer>
        </main>

        <aside className="inspector">
          <div className="panel-heading inspector-heading"><div><div className="eyebrow">PROPERTIES</div><h2>{selectedLayer ? selectedLayer.name : "Document"}</h2></div><IconButton icon={Settings2} label="Preferences" onClick={() => setShowPreferences(true)}/></div>
          <div className="inspector-scroll">
            <section className="inspector-section">
              <div className="inspector-section-title">Document <ChevronDown size={14}/></div>
              <label className="field-label">Name<input value={document.document.name} onChange={e => {const next=clone(documentRef.current); next.document.name=e.target.value; commit(next,"Renamed document");}}/></label>
              <label className="field-label">Author<input value={document.document.author} onChange={e => {const next=clone(documentRef.current); next.document.author=e.target.value; commit(next,"Changed author");}} placeholder="Optional creator name"/></label>
              <label className="field-label">Canvas size<select value={document.document.canvas_size} onChange={e => {const next=clone(documentRef.current); next.document.canvas_size=Number(e.target.value); commit(next,"Changed canvas");}}>{[64,128,256,512,1024,2048].map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>
              <label className="field-label">Canvas background<select value={document.document.background ? "solid" : "transparent"} onChange={e=>{const next=clone(documentRef.current);next.document.background=e.target.value==="solid"?{color:"#FFFFFF",gradient:null}:null;commit(next,"Changed canvas background");}}><option value="transparent">Transparent</option><option value="solid">Solid color</option></select></label>
              {document.document.background && <label className="field-label color-field">Background color <span className="color-control"><input type="color" value={document.document.background.color.slice(0,7)} onChange={e=>{const next=clone(documentRef.current);if(next.document.background){next.document.background.color=e.target.value;next.document.background.gradient=null;}commit(next,"Changed background color");}}/><input value={document.document.background.color} onChange={e=>{const next=clone(documentRef.current);if(next.document.background){next.document.background.color=e.target.value;next.document.background.gradient=null;}commit(next,"Changed background color");}}/></span></label>}
            </section>
            {selectedLayer && <>
              <section className="inspector-section">
                <div className="inspector-section-title">Appearance <ChevronDown size={14}/></div>
                <label className="field-label">Layer name<input value={selectedLayer.name} onChange={e => changeLayer(l => l.name=e.target.value,"Renamed layer")}/></label>
                <label className="field-label">Shape<select value={selectedLayer.base.shape} onChange={e => changeLayer(l => {l.base.shape=e.target.value as Shape;if(l.base.shape==="path"&&!l.base.custom_path)l.base.custom_path="M 72 72 L 440 72 L 256 440 Z";},"Changed shape")}>{SHAPES.map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></label>
                {selectedLayer.base.shape === "path" && <>
                  <label className="field-label path-field">SVG path data<textarea rows={4} value={selectedLayer.base.custom_path} onChange={e=>changeLayer(l=>l.base.custom_path=e.target.value,"Edited vector path")} placeholder="M 72 72 L 440 72 L 256 440 Z"/></label>
                  {editableBezierPath ? <div className="path-node-editor">
                    <div className="section-caption">BEZIER NODES <span>{editableBezierPath.nodes.length}/32</span></div>
                    <div className="field-help">Drag blue anchors to move points. Drag orange handles to bend curves; the opposite handle mirrors automatically.</div>
                    {editableBezierPath.nodes.map((node,index)=><div className="path-node-row" key={index}>
                      <b>{index+1}</b>
                      <label>X<input type="number" min={-document.document.canvas_size} max={document.document.canvas_size*2} step="1" value={Number(node.x.toFixed(2))} onChange={event=>updatePathNode(index,"x",Number(event.target.value))}/></label>
                      <label>Y<input type="number" min={-document.document.canvas_size} max={document.document.canvas_size*2} step="1" value={Number(node.y.toFixed(2))} onChange={event=>updatePathNode(index,"y",Number(event.target.value))}/></label>
                      <IconButton icon={Trash2} label={`Remove node ${index+1}`} onClick={()=>removePathNode(index)} disabled={editableBezierPath.nodes.length<=(editableBezierPath.closed?3:2)}/>
                    </div>)}
                    <div className="path-node-actions">
                      <button className="quiet-button" onClick={addPathNode} disabled={editableBezierPath.nodes.length>=32}><Plus size={13}/> Split segment</button>
                      <button className="quiet-button" onClick={togglePathClosure}>{editableBezierPath.closed?"Open path":"Close path"}</button>
                    </div>
                  </div> : <div className="field-help">Interactive editing supports absolute SVG M, L, C and Z commands. Other path commands and compound subpaths remain editable through the SVG path data field.</div>}
                </>}
                <label className="field-label color-field">Solid fill <span className="color-control"><input type="color" value={selectedLayer.base.fill.color.slice(0,7)} onChange={e => changeLayer(l => {l.base.fill.color=e.target.value;l.base.fill.gradient=null;},"Changed fill")}/><input value={selectedLayer.base.fill.color} onChange={e => changeLayer(l => {l.base.fill.color=e.target.value;l.base.fill.gradient=null;},"Changed fill")}/></span></label>
                <label className="field-label">Fill type<select value={selectedLayer.base.fill.gradient?.kind ?? "solid"} onChange={e=>setGradientKind(e.target.value as "solid"|"linear"|"radial")}><option value="solid">Solid</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option></select></label>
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
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Stroke <ChevronDown size={14}/></div>
                <label className="field-label">Color <span className="color-control"><input type="color" value={selectedLayer.base.border.color.slice(0,7)} onChange={e => changeLayer(l => l.base.border.color=e.target.value,"Changed stroke")}/><input value={selectedLayer.base.border.color} onChange={e => changeLayer(l => l.base.border.color=e.target.value,"Changed stroke")}/></span></label>
                <label className="field-label">Width <span className="field-value">{(selectedLayer.base.border.width*100).toFixed(1)}%</span><input type="range" min="0" max="25" step=".5" value={selectedLayer.base.border.width*100} onChange={e => changeLayer(l => l.base.border.width=Number(e.target.value)/100,"Changed stroke width")}/></label>
                <label className="field-label">Line cap<select value={selectedLayer.base.border.line_cap} onChange={e=>changeLayer(l=>l.base.border.line_cap=e.target.value as Layer["base"]["border"]["line_cap"],"Changed line cap")}><option value="butt">Butt</option><option value="round">Round</option><option value="square">Square</option></select></label>
                <label className="field-label">Line join<select value={selectedLayer.base.border.line_join} onChange={e=>changeLayer(l=>l.base.border.line_join=e.target.value as Layer["base"]["border"]["line_join"],"Changed line join")}><option value="miter">Miter</option><option value="round">Round</option><option value="bevel">Bevel</option></select></label>
                <label className="field-label">Dash pattern<input value={selectedLayer.base.border.dash_array} onChange={e=>changeLayer(l=>l.base.border.dash_array=e.target.value,"Changed dash pattern")} placeholder="e.g. 8 4"/></label>
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Geometry <ChevronDown size={14}/></div>
                <label className="field-label">Padding <span className="field-value">{Math.round(selectedLayer.base.padding.amount*100)}%</span><input type="range" min="0" max="45" value={selectedLayer.base.padding.amount*100} onChange={e => changeLayer(l => l.base.padding.amount=Number(e.target.value)/100,"Changed padding")}/></label>
                <label className="field-label">Rotation <span className="field-value">{Math.round(selectedLayer.effects.transform.rotation)}°</span><input type="range" min="-180" max="180" value={selectedLayer.effects.transform.rotation} onChange={e => changeLayer(l => l.effects.transform.rotation=Number(e.target.value),"Rotated layer")}/></label>
                <label className="field-label">Scale <span className="field-value">{Math.round(selectedLayer.effects.transform.scale*100)}%</span><input type="range" min="10" max="200" value={selectedLayer.effects.transform.scale*100} onChange={e => changeLayer(l => l.effects.transform.scale=Number(e.target.value)/100,"Scaled layer")}/></label>
                <label className="field-label">Horizontal position <span className="field-value">{Math.round(selectedLayer.effects.transform.offset_x*100)}%</span><input type="range" min="-50" max="50" value={selectedLayer.effects.transform.offset_x*100} onChange={e=>changeLayer(l=>l.effects.transform.offset_x=Number(e.target.value)/100,"Moved layer horizontally")}/></label>
                <label className="field-label">Vertical position <span className="field-value">{Math.round(selectedLayer.effects.transform.offset_y*100)}%</span><input type="range" min="-50" max="50" value={selectedLayer.effects.transform.offset_y*100} onChange={e=>changeLayer(l=>l.effects.transform.offset_y=Number(e.target.value)/100,"Moved layer vertically")}/></label>
              </section>
              <section className="inspector-section">
                <div className="inspector-section-title">Overlay <ChevronDown size={14}/></div>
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
                  <label className="field-label">Overlay X <span className="field-value">{Math.round(selectedLayer.overlay.offset_x*100)}%</span><input type="range" min="-50" max="50" value={selectedLayer.overlay.offset_x*100} onChange={e=>changeLayer(l=>l.overlay.offset_x=Number(e.target.value)/100,"Moved overlay horizontally")}/></label>
                  <label className="field-label">Overlay Y <span className="field-value">{Math.round(selectedLayer.overlay.offset_y*100)}%</span><input type="range" min="-50" max="50" value={selectedLayer.overlay.offset_y*100} onChange={e=>changeLayer(l=>l.overlay.offset_y=Number(e.target.value)/100,"Moved overlay vertically")}/></label>
                </>}
                {selectedLayer.overlay.kind === "symbol" && <label className="field-label">Symbol<select value={selectedLayer.overlay.symbol} onChange={e => changeLayer(l => l.overlay.symbol=e.target.value,"Changed symbol")}>{["sparkle","check","plus","minus","cross","dot"].map(k=><option key={k}>{k}</option>)}</select></label>}
              </section>
              {selectedGroup && <section className="inspector-section">
                <div className="inspector-section-title">Group <ChevronDown size={14}/></div>
                <label className="field-label">Group name<input value={selectedGroup.name} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.name=e.target.value;commit(next,"Renamed group");}}/></label>
                <label className="field-label">Group opacity <span className="field-value">{Math.round(selectedGroup.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedGroup.opacity*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.opacity=Number(e.target.value)/100;commit(next,"Changed group opacity");}}/></label>
                <label className="field-label">Group rotation <span className="field-value">{Math.round(selectedGroup.transform.rotation)}°</span><input type="range" min="-180" max="180" value={selectedGroup.transform.rotation} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.rotation=Number(e.target.value);commit(next,"Rotated group");}}/></label>
                <label className="field-label">Group scale <span className="field-value">{Math.round(selectedGroup.transform.scale*100)}%</span><input type="range" min="10" max="200" value={selectedGroup.transform.scale*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.scale=Number(e.target.value)/100;commit(next,"Scaled group");}}/></label>
                <label className="field-label">Group X <span className="field-value">{Math.round(selectedGroup.transform.offset_x*100)}%</span><input type="range" min="-50" max="50" value={selectedGroup.transform.offset_x*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.offset_x=Number(e.target.value)/100;commit(next,"Moved group horizontally");}}/></label>
                <label className="field-label">Group Y <span className="field-value">{Math.round(selectedGroup.transform.offset_y*100)}%</span><input type="range" min="-50" max="50" value={selectedGroup.transform.offset_y*100} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.transform.offset_y=Number(e.target.value)/100;commit(next,"Moved group vertically");}}/></label>
                <label className="switch-row"><span>Group visible</span><input type="checkbox" checked={selectedGroup.visible} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.visible=e.target.checked;commit(next,"Changed group visibility");}}/></label>
                <label className="switch-row"><span>Group locked</span><input type="checkbox" checked={selectedGroup.locked} onChange={e=>{const next=clone(documentRef.current);const group=next.groups.find(item=>item.id===selectedGroup.id);if(group)group.locked=e.target.checked;commit(next,"Changed group lock");}}/></label>
                <div className="component-actions"><button className="quiet-button" onClick={ungroupSelected}><Layers3 size={13}/> Ungroup layers</button><button className="quiet-button" onClick={()=>void saveReusableComponent()}><Save size={13}/> Save component</button></div>
              </section>}
              <section className="inspector-section">
                <div className="inspector-section-title">Effects <ChevronDown size={14}/></div>
                <label className="switch-row"><span>Drop shadow</span><input type="checkbox" checked={selectedLayer.effects.shadow.enabled} onChange={e => changeLayer(l => l.effects.shadow.enabled=e.target.checked,"Toggled shadow")}/></label>
                <label className="field-label">Shadow blur <span className="field-value">{Math.round(selectedLayer.effects.shadow.blur*100)}%</span><input type="range" min="0" max="50" value={selectedLayer.effects.shadow.blur*100} onChange={e => changeLayer(l => l.effects.shadow.blur=Number(e.target.value)/100,"Changed shadow")}/></label>
                <label className="field-label color-field">Shadow color <span className="color-control"><input type="color" value={selectedLayer.effects.shadow.color.slice(0,7)} onChange={e=>changeLayer(l=>l.effects.shadow.color=e.target.value,"Changed shadow color")}/><input value={selectedLayer.effects.shadow.color} onChange={e=>changeLayer(l=>l.effects.shadow.color=e.target.value,"Changed shadow color")}/></span></label>
                <label className="field-label">Shadow opacity <span className="field-value">{Math.round(selectedLayer.effects.shadow.opacity*100)}%</span><input type="range" min="0" max="100" value={selectedLayer.effects.shadow.opacity*100} onChange={e=>changeLayer(l=>l.effects.shadow.opacity=Number(e.target.value)/100,"Changed shadow opacity")}/></label>
                <label className="field-label">Shadow X <span className="field-value">{Math.round(selectedLayer.effects.shadow.offset_x*100)}%</span><input type="range" min="-50" max="50" value={selectedLayer.effects.shadow.offset_x*100} onChange={e=>changeLayer(l=>l.effects.shadow.offset_x=Number(e.target.value)/100,"Moved shadow horizontally")}/></label>
                <label className="field-label">Shadow Y <span className="field-value">{Math.round(selectedLayer.effects.shadow.offset_y*100)}%</span><input type="range" min="-50" max="50" value={selectedLayer.effects.shadow.offset_y*100} onChange={e=>changeLayer(l=>l.effects.shadow.offset_y=Number(e.target.value)/100,"Moved shadow vertically")}/></label>
              </section>
            </>}
            {selectedLayerIds.length > 1 && <section className="inspector-section multi-selection-section">
              <div className="inspector-section-title">Selection <span className="field-value">{selectedLayerIds.length} layers</span></div>
              <div className="field-help">Shift-click to extend a range. Command/Ctrl-click to toggle layers. Arrow keys move the selection; hold Shift for 10 px.</div>
              <div className="component-actions">
                <button className="quiet-button" onClick={groupSelectedLayers}><Layers2 size={13}/> Group selection</button>
                <button className="quiet-button" onClick={alignSelectionCenters}>Align centers</button>
                <button className="quiet-button" onClick={duplicateSelectedLayers}><Copy size={13}/> Duplicate</button>
                <button className="quiet-button" onClick={removeSelectedLayers}><Trash2 size={13}/> Delete</button>
              </div>
            </section>}
            <section className="inspector-section">
              <div className="inspector-section-title">Export target <ChevronDown size={14}/></div>
              <label className="field-label">Format<select value={exportFormat} onChange={e => {
                const format=e.target.value as ExportFormat;
                setExportFormat(format);
                const allowed=format==="ico"?[16,24,32,48,64,128,256]:format==="icns"?[16,32,64,128,256,512,1024]:[16,32,48,64,128,256,512,1024];
                setExportSize(current=>allowed.includes(current)?current:allowed[allowed.length-1]);
              }}>{["png","svg","ico","icns"].map(f=><option key={f}>{f}</option>)}</select></label>
              {exportFormat !== "svg" && <label className="field-label">Size<select value={exportSize} onChange={e => setExportSize(Number(e.target.value))}>{exportSizes.map(n=><option key={n} value={n}>{n} × {n}</option>)}</select></label>}
              <button className="export-button export-wide" onClick={exportProject}><Download size={14}/> Export selected target</button>
            </section>
            {!selectedLayer && <div className="empty-inspector">Select a layer to edit its appearance, geometry and effects.</div>}
          </div>
          <div className="inspector-footer"><span className="status-dot"/>{status}</div>
        </aside>
      </div>
      {showShortcuts && <div className="preferences-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setShowShortcuts(false);}}>
        <section className="preferences-dialog shortcuts-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
          <header className="preferences-header"><div><div className="eyebrow">QUICK REFERENCE</div><h2 id="shortcuts-title">Keyboard shortcuts</h2></div><button className="icon-button" onClick={()=>setShowShortcuts(false)} aria-label="Close shortcuts">×</button></header>
          <div className="preferences-body shortcuts-body">
            <div className="shortcuts-group"><div className="inspector-section-title">DOCUMENT</div>
              {[[ "New document","⌘ N" ],["Open project","⌘ O"],["Save project","⌘ S"],["Export","⌘ E"]].map(([label,key])=><div className="shortcut-row" key={label}><span>{label}</span><kbd>{key}</kbd></div>)}
            </div>
            <div className="shortcuts-group"><div className="inspector-section-title">SELECTION</div>
              {[[ "Select all layers","⌘ A" ],["Extend range","Shift-click"],["Toggle layer","⌘ / Ctrl-click"],["Nudge selection","← ↑ ↓ →"],["Nudge by 10 px","Shift + arrows"]].map(([label,key])=><div className="shortcut-row" key={label}><span>{label}</span><kbd>{key}</kbd></div>)}
            </div>
            <div className="shortcuts-group"><div className="inspector-section-title">EDIT</div>
              {[[ "Undo","⌘ Z" ],["Redo","⇧ ⌘ Z"],["Copy layer or group","⌘ C"],["Paste layer or group","⌘ V"],["Cut layer or group","⌘ X"],["Duplicate layer or selection","⌘ D"],["Group selection","⌘ G"],["Delete selection","Delete"],["Move layer up/down","⌥ ↑ / ↓"]].map(([label,key])=><div className="shortcut-row" key={label}><span>{label}</span><kbd>{key}</kbd></div>)}
            </div>
            <div className="shortcuts-group"><div className="inspector-section-title">CANVAS</div>
              {[[ "Zoom in","⌘ +" ],["Zoom out","⌘ −"],["Scroll to zoom","Mouse wheel"],["Pan canvas","Middle-drag"],["Reset view","⌘ 0"],["Close dialog/menu","Esc"]].map(([label,key])=><div className="shortcut-row" key={label}><span>{label}</span><kbd>{key}</kbd></div>)}
            </div>
          </div>
          <footer className="preferences-footer"><span>Shortcuts adapt to your platform</span><button className="primary-button" onClick={()=>setShowShortcuts(false)}>Done</button></footer>
        </section>
      </div>}
      {showPreferences && <div className="preferences-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setShowPreferences(false);}}>
        <section className="preferences-dialog" role="dialog" aria-modal="true" aria-labelledby="preferences-title">
          <header className="preferences-header"><div><div className="eyebrow">APPLICATION</div><h2 id="preferences-title">Preferences</h2></div><button className="icon-button" onClick={()=>setShowPreferences(false)} aria-label="Close preferences">×</button></header>
          <div className="preferences-body">
            <section className="preferences-section">
              <div className="inspector-section-title">Canvas <span className="preferences-value">DISPLAY</span></div>
              <label className="preference-row"><span><b>Show canvas grid</b><small>Display an alignment grid over the artboard.</small></span><input type="checkbox" checked={showGrid} onChange={event=>setShowGrid(event.target.checked)}/></label>
              <label className="preference-row"><span><b>Snap to canvas center</b><small>Align dragged objects to the horizontal and vertical center guides. Hold Option to bypass snapping.</small></span><input type="checkbox" checked={snapToCenter} onChange={event=>setSnapToCenter(event.target.checked)}/></label>
            </section>
            <section className="preferences-section">
              <div className="inspector-section-title">Recovery <span className="preferences-value">LOCAL</span></div>
              <label className="field-label">Autosave interval<select value={autosaveIntervalMinutes} onChange={event=>setAutosaveIntervalMinutes(Number(event.target.value))}><option value={1}>Every minute</option><option value={2}>Every 2 minutes</option><option value={5}>Every 5 minutes</option><option value={10}>Every 10 minutes</option><option value={15}>Every 15 minutes</option><option value={30}>Every 30 minutes</option></select></label>
              <label className="preference-row"><span><b>Ask before restoring</b><small>Show a confirmation when a recovery snapshot is found.</small></span><input type="checkbox" checked={askBeforeRecovery} onChange={event=>setAskBeforeRecovery(event.target.checked)}/></label>
            </section>
            <section className="preferences-section">
              <div className="inspector-section-title">Documents <span className="preferences-value">WORKFLOW</span></div>
              <label className="preference-row"><span><b>Confirm before creating a new document</b><small>Warn when the current document may contain unsaved work.</small></span><input type="checkbox" checked={confirmBeforeNew} onChange={event=>setConfirmBeforeNew(event.target.checked)}/></label>
            </section>
          </div>
          <footer className="preferences-footer"><span><span className="status-dot"/> Saved locally</span><button className="primary-button" onClick={()=>setShowPreferences(false)}>Done</button></footer>
        </section>
      </div>}
      {desktop && <BatchExportWidget document={document}/>}
      <footer className="app-footer">
        <div className="footer-left"><span className="status-dot"/><span>{error ? "Needs attention" : desktop ? appInfo?.engine || "Rust backend" : "Interactive preview"}</span>{error && <span className="error-inline" title={error}>{error}</span>}</div>
        <div className="footer-right"><button onClick={newProject}><Plus size={13}/> New</button><button onClick={openProject}><FolderOpen size={13}/> Open</button><span className="footer-divider"/><span>{filePath ? filePath.split(/[\\/]/).pop() : "Unsaved project"}</span></div>
      </footer>
    </div>
  );
}
export default App;