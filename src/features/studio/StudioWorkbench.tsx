import { useEffect, useMemo, useRef, useState } from "react";
import { AlignCenter, Archive, Box, Check, ChevronRight, Circle, Copy, Download, Eye, FileClock, FolderOpen, MessageSquare,
  Layers3, Link2, Package, PenTool, RefreshCw, Save, Shapes, Sparkles, X } from "lucide-react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import type { AssetEntry, FamilyVariant, IconDocument, PresetEntry, ReviewAnnotation, SymbolEntry, UserComponent } from "../../contracts";
import { api, isDesktop } from "../../lib/bridge";
import { downloadBlob } from "../../lib/browser-files";
import { allBoards, createFamily, syncFamily } from "../../lib/icon-family";
import { ExportCancelledError, exportBrowserBundle, boardDocument } from "../../lib/studio-export";
import { listVersions, loadVersion, saveVersion, type VersionInfo } from "../../lib/studio-storage";
import { localPreview } from "../../lib/preview";
import { OPTICAL_INSPECTION_SIZES, renderPreviewAtSize } from "../../lib/size-inspection";
import { countDocumentChanges, diffDocumentLayers, restoreArtboardFromSnapshot, restoreDocumentFields, restoreGroupFromSnapshot, restoreLayerFromSnapshot, restoreSharedColorStylesFromSnapshot, type DocumentDiff } from "../../lib/document-diff";
import { mergeDocuments, type MergeChoice } from "../../lib/document-merge";
import { addReviewAnnotation, deleteReviewAnnotation, orphanedReviewAnnotations, reattachReviewAnnotation, setReviewAnnotationResolved } from "../../lib/review-annotations";
import { starterDocument } from "../../contracts";
import { browserAssetImage } from "../../lib/browser-assets";
import { makeBrowserPackage } from "../../lib/browser-assets";
import type { ReactNode } from "react";
import { EXPORT_PROFILES, getExportProfile } from "../export/profiles";
import { deleteExportRecipe, listExportRecipes, saveExportRecipe, type ExportRecipe } from "../../lib/export-recipes";
import { deleteExportHistory, fingerprintDocument, listExportHistory, recordExportHistory, type ExportHistoryEntry } from "../../lib/export-history";
import type { BooleanOperation } from "../../lib/vector-geometry";
import { applySharedColorStyle,createSharedColorStyle,deleteSharedColorStyle,unlinkSharedColorStyle,updateSharedColorStyle,type SharedColorKind } from "../../lib/shared-color-styles";
import { simulateSvgColorVision, type ColorVisionMode } from "../../lib/color-accessibility";

type Section = "vector"|"families"|"projects"|"library"|"review"|"inspection"|"export";
const sections = [
  ["vector",PenTool,"Vector tools"],["families",Layers3,"Icon families"],["projects",FileClock,"Projects"],
  ["library",Box,"Library"],["review",MessageSquare,"Review"],["export",Package,"Export studio"]
] as const;
function sharedStylePickerValue(color:string):string {
  const value=color.trim().toUpperCase();
  if(/^#[0-9A-F]{6}$/.test(value))return value;
  if(/^#[0-9A-F]{8}$/.test(value))return value.slice(0,7);
  if(/^#[0-9A-F]{3}$/.test(value))return "#"+[...value.slice(1)].map(ch=>ch+ch).join("");
  if(/^#[0-9A-F]{4}$/.test(value))return "#"+[...value.slice(1,4)].map(ch=>ch+ch).join("");
  return "#000000";
}
const thumbnailCache=new Map<string,Promise<string|null>>();
function AssetThumb({path}:{path:string}) {
  const [src,setSrc]=useState<string|undefined>(()=>browserAssetImage(path));
  useEffect(()=>{
    let alive=true;
    const bundled=browserAssetImage(path);
    if(bundled){setSrc(bundled);return;}
    if(isDesktop()){
      if(!thumbnailCache.has(path)) thumbnailCache.set(path,api.assetThumbnail(path).catch(()=>null));
      void thumbnailCache.get(path)!.then(value=>{if(alive && value)setSrc(value);});
    }
    return ()=>{alive=false;};
  },[path]);
  return src?<img className="studio-thumb" src={src} alt=""/>:<Box size={16}/>;
}
function SceneThumb({document,className,width,height}:{document:IconDocument;className?:string;width?:number;height?:number}) {
  const [svg,setSvg]=useState(()=>localPreview(document));
  useEffect(()=>{
    let alive=true;
    setSvg(localPreview(document));
    if(isDesktop()) void api.renderDocumentPreview(document).then(value=>{if(alive)setSvg(value);}).catch(()=>undefined);
    return ()=>{alive=false;};
  },[document]);
  return <img className={className} width={width} height={height}
    src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg)} alt=""/>;
}
function ComponentThumb({component}:{component:UserComponent}) {
  const doc=useMemo(()=>{
    const value=starterDocument();value.layers=component.layers;value.groups=component.group?[component.group]:[];
    value.selected=component.layers.length?0:null;return value;
  },[component]);
  return <SceneThumb document={doc} className="studio-thumb"/>;
}
interface Props {
  initialSection?:Section; presetThumbnail:(preset:PresetEntry)=>ReactNode;
  doc:IconDocument; selectedIds:string[]; components:UserComponent[]; presets:PresetEntry[]; assets:AssetEntry[]; symbols:SymbolEntry[];
  close:()=>void; update:(doc:IconDocument,label:string)=>void; combine:(op:BooleanOperation|"clip"|"unclip"|"align")=>Promise<void>;
  switchBoard:(id:string)=>void; insertComponent:(component:UserComponent)=>void; saveComponent:()=>void;
  refreshComponents:()=>void; applyPreset:(preset:PresetEntry)=>void; applyAsset:(asset:AssetEntry)=>void;
  applySymbol:(symbol:SymbolEntry)=>void; importAsset:()=>void; report:(message:string,error?:boolean)=>void;
}
function RendererComparison({document}:{document:IconDocument}) {
  const browserSvg=useMemo(()=>localPreview(document),[document]);
  const [nativeSvg,setNativeSvg]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    setNativeSvg("");setError("");
    if(!isDesktop()){setError("The native renderer is only available in the desktop application.");return ()=>{active=false;};}
    void api.renderDocumentPreview(document).then(svg=>{
      if(active)setNativeSvg(svg);
    }).catch(reason=>{
      if(active)setError(reason instanceof Error?reason.message:String(reason));
    });
    return ()=>{active=false;};
  },[document]);
  const browserSrc="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(browserSvg);
  const nativeSrc=nativeSvg?"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(nativeSvg):"";
  return <section className="renderer-comparison">
    <div className="section-caption">CROSS-RENDERER REVIEW</div>
    <p className="field-help">Compare the browser SVG preview with the native Rust renderer. This is a visual review surface, not a numeric pixel-diff certification.</p>
    <div className="renderer-comparison-grid">
      <figure><figcaption>Browser / React SVG</figcaption><div><img src={browserSrc} alt="Browser renderer output"/></div></figure>
      <figure><figcaption>Native / Rust renderer</figcaption><div>{nativeSrc?<img src={nativeSrc} alt="Native renderer output"/>:<span>{error||"Rendering native comparison…"}</span>}</div></figure>
    </div>
    {nativeSrc&&<details className="renderer-difference">
      <summary>Difference blend overlay</summary>
      <div><img src={browserSrc} alt="Browser output"/><img src={nativeSrc} alt="Native output" className="difference-layer"/></div>
    </details>}
  </section>;
}

export default function StudioWorkbench(props:Props) {
  const {doc}=props;
  const [section,setSection]=useState<Section>(props.initialSection ?? "vector");
  const [message,setMessage]=useState("");
  const [sizesText,setSizesText]=useState("24, 48, 128");
  const [styles,setStyles]=useState<FamilyVariant["style"][]>(["original"]);
  const [versions,setVersions]=useState<VersionInfo[]>([]);
  const [compareVersion,setCompareVersion]=useState<{info:VersionInfo;document:IconDocument}|null>(null);
  const [compareBusy,setCompareBusy]=useState(false);
  const [mergeBaseVersion,setMergeBaseVersion]=useState<{info:VersionInfo;document:IconDocument}|null>(null);
  const [mergeBaseBusy,setMergeBaseBusy]=useState(false);
  const [showMergePreview,setShowMergePreview]=useState(false);
  const [mergeResolutions,setMergeResolutions]=useState<Record<string,MergeChoice>>({});
  const [versionName,setVersionName]=useState("");
  const [query,setQuery]=useState("");
  const [profile,setProfile]=useState("web");
  const [exportBaseName,setExportBaseName]=useState(doc.document.name);
  const [recipeName,setRecipeName]=useState("");
  const [recipes,setRecipes]=useState<ExportRecipe[]>(()=>listExportRecipes());
  const [exportHistory,setExportHistory]=useState<ExportHistoryEntry[]>(()=>listExportHistory(doc.document.id??doc.document.name));
  const [formats,setFormats]=useState<string[]>(["svg","png"]);
  const [exportSizes,setExportSizes]=useState("128, 192, 256, 512, 1024");
  const [all,setAll]=useState(false);
  const [boardSize,setBoardSize]=useState(Boolean(doc.family));
  const [busy,setBusy]=useState(false);
  const [activeExportJob,setActiveExportJob]=useState<string|null>(null);
  const [cancelRequested,setCancelRequested]=useState(false);
  const activeExportRef=useRef<{jobId:string;controller:AbortController|null}|null>(null);
  const [progress,setProgress]=useState({done:0,total:1,label:""});
  const [conflict,setConflict]=useState<"rename"|"skip"|"overwrite">("rename");
  const [inspectionBackground,setInspectionBackground]=useState<"light"|"dark"|"transparent"|"custom">("light");
  const [customInspectionBackground,setCustomInspectionBackground]=useState("#B8C8E8");
  const [pixelZoom,setPixelZoom]=useState(true);
  const [colorVision,setColorVision]=useState<ColorVisionMode>("normal");
  const [sharedStyleName,setSharedStyleName]=useState("");
  const [sharedStyleKind,setSharedStyleKind]=useState<SharedColorKind>("fill");
  const [reviewDraft,setReviewDraft]=useState("");
  const [reviewAnchor,setReviewAnchor]=useState<"layer"|"artboard">("layer");
  const [reviewFilter,setReviewFilter]=useState<"open"|"resolved"|"all">("open");
  const project=doc.document.id ?? doc.document.name;
  useEffect(()=>{setExportBaseName(current=>current===doc.document.name||!current?doc.document.name:current);},[doc.document.name]);
  useEffect(()=>{setExportHistory(listExportHistory(project));},[project]);
  const boards=useMemo(()=>allBoards(doc),[doc]);
  const activeVariant=doc.family?.variants.find(v=>v.board_id===doc.active_artboard_id);
  const selected=doc.selected===null?null:doc.layers[doc.selected];
  const run=async(action:()=>void|Promise<void>)=>{
    try {setMessage("");await action();} catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const parseSizes=(text:string)=>{
    const values=[...new Set(text.split(/[,\s]+/).filter(Boolean).map(Number))];
    if(!values.length || values.length>32 || values.some(n=>!Number.isInteger(n)||n<16||n>2048))
      throw new Error("Enter up to 32 whole sizes between 16 and 2048.");
    return values;
  };
  useEffect(()=>{if(section==="projects") void listVersions(project).then(setVersions).catch(e=>setMessage(String(e)));},[section,project]);
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopImmediatePropagation();props.close();}};
    window.addEventListener("keydown",handler,true);
    return ()=>window.removeEventListener("keydown",handler,true);
  },[props.close]);
  const markOverride=()=>{
    if(!activeVariant || !selected || !doc.family) return;
    const next=structuredClone(doc), variant=next.family!.variants.find(v=>v.board_id===next.active_artboard_id)!;
    variant.overrides=variant.overrides.includes(selected.id)?variant.overrides.filter(id=>id!==selected.id):[...variant.overrides,selected.id];
    props.update(next,"Updated variant override");
  };
  const savePackage=async()=>{
    if(!isDesktop()){
      downloadBlob(await makeBrowserPackage(doc,props.components),doc.document.name+".icstudio");
      setMessage("Portable project downloaded with linked images. Fonts remain system dependencies.");return;
    }
    const path=await save({defaultPath:doc.document.name+".icstudio",filters:[{name:"NorthPole Icon Studio portable project",extensions:["icstudio"]}]});
    if(typeof path!=="string") return;
    await api.savePackage(path,doc);setMessage("Portable project saved with linked images. Fonts are listed as dependencies.");
  };
  const saveCurrentExportRecipe=()=>{
    try{
      const sizes=parseSizes(exportSizes);
      if(!formats.length)throw new Error("Select at least one format before saving a recipe.");
      const next=saveExportRecipe({
        name:recipeName,profileId:profile,baseName:exportBaseName.trim()||doc.document.name,
        formats:formats as Array<"svg"|"png"|"ico"|"icns">,sizes,allArtboards:all,
        useArtboardSize:boardSize,conflict,
      });
      setRecipes(next);setRecipeName("");setMessage("Export recipe saved.");
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const applyExportRecipe=(recipe:ExportRecipe)=>{
    setProfile(recipe.profileId);
    setExportBaseName(recipe.baseName);
    setFormats(isDesktop()?recipe.formats:recipe.formats.filter(format=>format==="svg"||format==="png"));
    setExportSizes(recipe.sizes.join(", "));
    setAll(recipe.allArtboards);
    setBoardSize(recipe.useArtboardSize);
    setConflict(recipe.conflict);
    setMessage("Applied recipe: "+recipe.name);
  };
  const removeExportRecipe=(recipe:ExportRecipe)=>{
    if(!window.confirm("Delete the saved export recipe “"+recipe.name+"”?"))return;
    try{setRecipes(deleteExportRecipe(recipe.id));setMessage("Deleted export recipe.");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const cancelExport=async()=>{
    const active=activeExportRef.current;
    if(!active)return;
    setCancelRequested(true);
    if(active.controller){active.controller.abort();return;}
    try{
      const accepted=await api.cancelExportBatch(active.jobId);
      if(!accepted)setMessage("The export has already finished or is completing its final manifest.");
      else setMessage("Cancellation requested. Completed files will be kept.");
    }catch(error){
      setCancelRequested(false);
      setMessage(error instanceof Error?error.message:String(error));
    }
  };
  type ExportRunSettings={profileId:string;baseName:string;formats:string[];sizes:number[];all:boolean;boardSize:boolean;conflict:"rename"|"skip"|"overwrite"};
  const exportBundle=async(override?:ExportRunSettings)=>{
    const selectedSizes=override?.sizes??parseSizes(exportSizes);
    const selectedFormats=override?.formats??formats;
    const profileId=override?.profileId??profile;
    const rawBaseName=override?.baseName??exportBaseName.trim();
    const selectedAll=override?.all??all;
    const selectedBoardSize=override?.boardSize??boardSize;
    const selectedConflict=override?.conflict??conflict;
    if(!selectedFormats.length) throw new Error("Select at least one format.");
    if(!rawBaseName.trim())throw new Error("Enter an output filename.");
    if(!isDesktop() && selectedFormats.some(f=>f==="ico"||f==="icns")) throw new Error("ICO and ICNS require the desktop app.");
    const baseName=rawBaseName.trim().replace(/[\\/:*?"<>|]+/g,"-").replace(/\s+/g," ").slice(0,80);
    const documentFingerprint=await fingerprintDocument(doc);
    const matchingRecipe=recipes.find(recipe=>recipe.baseName===baseName&&recipe.profileId===profileId
      &&recipe.formats.join(",")===selectedFormats.join(",")&&recipe.sizes.join(",")===selectedSizes.join(",")
      &&recipe.allArtboards===selectedAll&&recipe.useArtboardSize===selectedBoardSize&&recipe.conflict===selectedConflict);
    const recipeLabel=matchingRecipe?.name??(profileId==="custom"?"Custom settings":profileId+" profile");
    let outputLocation="Browser downloads",outputs:string[]=[],skipped:string[]=[],failures:string[]=[],historyWarning:string|null=null;
    setBusy(true);setCancelRequested(false);setProgress({done:0,total:1,label:"Preparing"});
    let unlisten:(()=>void)|undefined;
    let controller:AbortController|null=null;
    let jobId:string|null=null;
    const remember=(status:"completed"|"partial"|"cancelled"|"failed")=>{
      try{
        recordExportHistory({
          projectId:project,documentName:doc.document.name,documentFingerprint,status,
          recipeName:recipeLabel,profileId,baseName,formats:selectedFormats as Array<"svg"|"png"|"ico"|"icns">,
          sizes:selectedSizes,allArtboards:selectedAll,useArtboardSize:selectedBoardSize,conflict:selectedConflict,
          outputLocation,outputs,skipped,failures,
        });
        setExportHistory(listExportHistory(project));
      }catch(error){
        historyWarning=error instanceof Error?error.message:String(error);
      }
    };
    try {
      if(isDesktop()){
        const directory=await open({directory:true,multiple:false,title:"Choose export folder"});
        if(typeof directory!=="string") return;
        outputLocation=directory;
        jobId=crypto.randomUUID();
        unlisten=await listen<{jobId:string;completed:number;total:number;label:string}>("studio-export-progress",event=>{
          if(event.payload.jobId===jobId)setProgress({done:event.payload.completed,total:event.payload.total,label:event.payload.label});
        });
        activeExportRef.current={jobId,controller:null};setActiveExportJob(jobId);
        const result=await api.exportBatch(doc,directory,baseName,selectedFormats,selectedSizes,selectedConflict,jobId,selectedAll,selectedBoardSize);
        outputs=result.written;skipped=result.skipped;failures=result.failed;
        const status=result.cancelled?"cancelled":result.failed.length?"partial":"completed";
        remember(status);
        const summary=(result.cancelled?"Export cancelled · ":"Created ")+result.written.length+" files · "+result.skipped.length+" skipped · "+result.failed.length+" failed."+
          (result.failed.length?" "+result.failed.join("; "):"")+(result.cancelled?" Completed files were kept.":"");
        setMessage(historyWarning?summary+" · History not saved: "+historyWarning:summary);
      }else{
        jobId=crypto.randomUUID();controller=new AbortController();outputLocation="Browser downloads";
        activeExportRef.current={jobId,controller};setActiveExportJob(jobId);
        const blob=await exportBrowserBundle(doc,selectedFormats,selectedSizes,selectedAll,(done,total)=>setProgress({done,total,label:"Rendering"}),selectedBoardSize,baseName,controller.signal);
        downloadBlob(blob,baseName+"-icons.zip");outputs=[baseName+"-icons.zip"];
        remember("completed");setMessage(historyWarning?"Export bundle downloaded · History not saved: "+historyWarning:"Export bundle downloaded.");
      }
    }catch(error){
      const cancelled=error instanceof ExportCancelledError||Boolean(controller?.signal.aborted);
      if(cancelled){
        remember("cancelled");setMessage("Export cancelled. No incomplete ZIP was downloaded.");
      }else{
        failures=[error instanceof Error?error.message:String(error)];
        remember("failed");
        throw error;
      }
    }finally{
      unlisten?.();activeExportRef.current=null;setActiveExportJob(null);setCancelRequested(false);setBusy(false);
    }
  };
  const rerunExportHistory=(entry:ExportHistoryEntry)=>{
    const confirmed=window.confirm("The archived document snapshot is not stored. Rerun this export using the CURRENT open document and the recorded settings?");
    if(!confirmed)return;
    void run(()=>exportBundle({
      profileId:entry.profileId,baseName:entry.baseName,formats:entry.formats,sizes:entry.sizes,
      all:entry.allArtboards,boardSize:entry.useArtboardSize,conflict:entry.conflict,
    }));
  };
  const removeExportHistoryEntry=(entry:ExportHistoryEntry)=>{
    try{deleteExportHistory(entry.id);setExportHistory(listExportHistory(project));}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const match=(name:string)=>name.toLowerCase().includes(query.toLowerCase());
  const boardDocs=useMemo(()=>new Map(boards.map(b=>[b.id,boardDocument(doc,b.id)])),[doc,boards]);
  const documentDiff:DocumentDiff|null=compareVersion?diffDocumentLayers(doc,compareVersion.document):null;
  const reviewAnnotations=doc.annotations??[];
  const orphanedReviewIds=useMemo(()=>new Set(orphanedReviewAnnotations(doc).map(item=>item.id)),[doc]);
  const visibleReviewAnnotations=reviewAnnotations
    .filter(item=>reviewFilter==="all"||(reviewFilter==="resolved"?item.resolved:!item.resolved))
    .sort((a,b)=>b.updated_at.localeCompare(a.updated_at));
  const addReviewComment=()=>{
    try{
      if(reviewAnchor==="layer"&&!selected){setMessage("Select a layer before adding a layer comment.");return;}
      const next=addReviewAnnotation(doc,reviewDraft,reviewAnchor==="layer"?selected!.id:null,doc.active_artboard_id);
      props.update(next,"Added review comment");
      setReviewDraft("");setMessage("Review comment added.");
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const focusReviewAnnotation=(item:ReviewAnnotation)=>{
    if(item.target_artboard_id!==doc.active_artboard_id){
      props.switchBoard(item.target_artboard_id);props.close();return;
    }
    if(item.target_layer_id){
      const index=doc.layers.findIndex(layer=>layer.id===item.target_layer_id);
      if(index>=0){
        const next=structuredClone(doc);next.selected=index;
        props.update(next,"Selected review target");props.close();return;
      }
      setMessage("The original target layer was removed. Reattach this comment to a current layer.");
    }else{
      props.close();
      props.report("Opened the artboard for this review comment.");
    }
  };
  const resolveReviewComment=(item:ReviewAnnotation)=>{
    props.update(setReviewAnnotationResolved(doc,item.id,!item.resolved),"Updated review comment");
  };
  const removeReviewComment=(item:ReviewAnnotation)=>{
    if(!window.confirm("Delete this review comment?"))return;
    props.update(deleteReviewAnnotation(doc,item.id),"Deleted review comment");
  };
  const reattachReviewComment=(item:ReviewAnnotation)=>{
    if(!selected){setMessage("Select a replacement layer first.");return;}
    try{props.update(reattachReviewAnnotation(doc,item.id,selected.id),"Reattached review comment");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const moveOrphanReviewToActiveArtboard=(item:ReviewAnnotation)=>{
    try{props.update(reattachReviewAnnotation(doc,item.id,null,new Date(),doc.active_artboard_id),"Moved review comment to active artboard");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const restoreComparedLayer=(layerId:string,name:string)=>{
    if(!compareVersion)return;
    try{
      const next=restoreLayerFromSnapshot(doc,compareVersion.document,layerId);
      props.update(next,"Restored layer: "+name);
      setMessage("Restored "+name+" from "+compareVersion.info.name);
    }catch(error){
      setMessage(error instanceof Error?error.message:String(error));
    }
  };
  const mergePreviewState=useMemo(()=>{
    if(!showMergePreview||!mergeBaseVersion||!compareVersion)return null;
    try{return {result:mergeDocuments(mergeBaseVersion.document,doc,compareVersion.document,mergeResolutions),error:null};}
    catch(error){return {result:null,error:error instanceof Error?error.message:String(error)};}
  },[showMergePreview,mergeBaseVersion,compareVersion,doc,mergeResolutions]);
  const restoreComparedGroup=(groupId:string,name:string)=>{
    if(!compareVersion)return;
    try{props.update(restoreGroupFromSnapshot(doc,compareVersion.document,groupId),"Restored group: "+name);setMessage("Restored group "+name+".");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const restoreComparedArtboard=(boardId:string,name:string)=>{
    if(!compareVersion)return;
    try{props.update(restoreArtboardFromSnapshot(doc,compareVersion.document,boardId),"Restored artboard: "+name);setMessage("Restored artboard "+name+".");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const restoreComparedFields=(paths:string[])=>{
    if(!compareVersion)return;
    try{props.update(restoreDocumentFields(doc,compareVersion.document,paths),"Restored document fields");setMessage("Restored "+paths.length+" document field(s).");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  };
  const restoreComparedColorStyles=()=>{
    if(!compareVersion)return;
    props.update(restoreSharedColorStylesFromSnapshot(doc,compareVersion.document),"Restored shared color styles");
    setMessage("Restored shared color style definitions from the snapshot.");
  };
  const opticalRenders=useMemo(()=>OPTICAL_INSPECTION_SIZES.map(size=>{
    const svg=renderPreviewAtSize(doc,size);
    return {size,src:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(simulateSvgColorVision(svg,colorVision))};
  }),[doc,colorVision]);
  return <div className="studio-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)props.close();}}>
    <section className="studio-dialog" role="dialog" aria-modal="true" aria-label="Studio workspace">
      <header className="studio-dialog-header"><div><div className="eyebrow">ICON STUDIO</div><h2>Studio workspace</h2></div>
        <button className="icon-button" onClick={props.close} disabled={busy} aria-label="Close studio workspace"><X size={18}/></button></header>
      <div className="studio-dialog-layout">
        <nav className="studio-dialog-nav" aria-label="Studio tools">
          {sections.map(([id,Icon,label])=><button key={id} className={section===id?"active":""} onClick={()=>{setSection(id);setMessage("");setQuery("");}}>
            <Icon size={16}/>{label}<ChevronRight size={13}/></button>)}
        </nav>
        <main className="studio-dialog-content">
          {section==="vector" && <>
            <div className="studio-intro"><div className="eyebrow">GEOMETRY</div><h3>Vector operations</h3>
              <p>Select shape layers in the layer list using Shift or Command/Ctrl. The bottom layer is the subject for subtraction.</p></div>
            <div className="studio-note">{props.selectedIds.length} layers selected</div>
            <div className="studio-action-grid">
              {([["union","Union"],["difference","Subtract"],["intersection","Intersect"],["xor","Exclude"]] as const).map(([op,label])=>
                <button key={op} disabled={props.selectedIds.length<2} onClick={()=>void run(()=>props.combine(op))}><Shapes size={16}/>{label}</button>)}
              <button disabled={props.selectedIds.length!==2} onClick={()=>void run(()=>props.combine("clip"))}><Circle size={16}/> Clip with top shape</button>
              <button disabled={!selected?.base.clip_path} onClick={()=>void run(()=>props.combine("unclip"))}><X size={16}/> Remove clip</button>
              <button disabled={props.selectedIds.length<2} onClick={()=>void run(()=>props.combine("align"))}><AlignCenter size={16}/> Align centers</button>
            </div><p className="field-help">Boolean results replace the selected shapes. Clipping keeps the original mask layer hidden. Undo restores previous edits.</p>
          </>}
          {section==="families" && <>
            <div className="studio-intro"><div className="eyebrow">VARIANTS</div><h3>Icon families</h3><p>Generate size-specific artboards from a master, then sync changes while preserving marked layer overrides.</p></div>
            {!doc.family ? <div className="studio-card">
              <label className="field-label">Variant sizes (px)<input value={sizesText} onChange={e=>setSizesText(e.target.value)}/></label>
              <div className="section-caption">STYLES</div>
              <div className="studio-checks">{(["original","outline","dark"] as const).map(style=><label key={style}>
                <input type="checkbox" checked={styles.includes(style)} onChange={e=>setStyles(e.target.checked?[...styles,style]:styles.filter(s=>s!==style))}/>
                {style[0].toUpperCase()+style.slice(1)}</label>)}</div>
              <button className="export-button" disabled={!styles.length} onClick={()=>void run(()=>props.update(createFamily(doc,parseSizes(sizesText),styles),"Created icon family"))}><Sparkles size={15}/> Create family</button>
            </div> : <>
              <div className="studio-action-grid">
                <button onClick={()=>void run(()=>props.update(syncFamily(doc),"Synced family"))}><RefreshCw size={15}/> Sync variants</button>
                <button disabled={!activeVariant||!selected} onClick={markOverride}><Link2 size={15}/> {activeVariant&&selected&&activeVariant.overrides.includes(selected.id)?"Remove override":"Mark layer override"}</button>
                <button onClick={()=>{const next=structuredClone(doc);delete next.family;props.update(next,"Unlinked family");}}><Copy size={15}/> Unlink family</button>
              </div>
              <div className="studio-board-grid">{boards.filter(b=>b.id===doc.family?.master_id||doc.family?.variants.some(v=>v.board_id===b.id)).map(b=>
                <button key={b.id} onClick={()=>{props.switchBoard(b.id);props.close();}}><SceneThumb document={boardDocs.get(b.id)!}/>
                  <b>{b.name}</b><small>{b.id===doc.family?.master_id?"Master":`${b.canvas_size}px · ${doc.family?.variants.find(v=>v.board_id===b.id)?.style}`}</small></button>)}</div>
            </>}
          </>}
          {section==="projects" && <>
            <div className="studio-intro"><div className="eyebrow">PROJECT STORAGE</div><h3>Packages & versions</h3><p>Save a portable copy or keep named snapshots of this project.</p></div>
            <div className="studio-card"><button className="quiet-button" onClick={()=>void run(savePackage)}><Package size={15}/> Save portable project</button>
              <p className="field-help">Packages embed linked images and component definitions. Font names are recorded as dependencies.</p></div>
            <div className="studio-card"><label className="field-label">Version name<input value={versionName} placeholder="e.g. Approved design" onChange={e=>setVersionName(e.target.value)}/></label>
              <button className="primary-button" disabled={!versionName.trim()} onClick={()=>void run(async()=>{
                await saveVersion(project,versionName.trim(),doc);setVersions(await listVersions(project));setVersionName("");setMessage("Version saved.");
              })}><Save size={15}/> Save version</button></div>
            {versions.map(v=><div className="studio-list-row" key={v.id}><FileClock size={16}/><span><b>{v.name}</b><small>{new Date(v.created_at).toLocaleString()}</small></span>
              <button className="quiet-button" disabled={compareBusy} onClick={()=>void run(async()=>{
                setCompareBusy(true);
                try{setCompareVersion({info:v,document:await loadVersion(project,v.id)});setMergeBaseVersion(null);setShowMergePreview(false);setMergeResolutions({});}
                finally{setCompareBusy(false);}
              })}>Compare</button>
              <button className="quiet-button" onClick={()=>void run(async()=>{if(!window.confirm("Restore this version? The current edit can be undone."))return;
                props.update(await loadVersion(project,v.id),"Restored version");props.close();})}>Restore</button></div>)}
            {compareVersion&&documentDiff&&<div className="studio-card version-compare">
              <div className="studio-section-heading"><b>Compare with {compareVersion.info.name}</b>
                <button className="quiet-button" onClick={()=>setCompareVersion(null)}>Close</button></div>
              <div className="version-compare-previews">
                <div><SceneThumb document={doc}/><small>Current document</small></div>
                <div><SceneThumb document={compareVersion.document}/><small>{compareVersion.info.name}</small></div>
              </div>
              <div className="version-compare-count">{countDocumentChanges(documentDiff)} document changes</div>
              {(["added","removed","modified"] as const).map(kind=>{
                const rows=documentDiff[kind];
                return rows.length?<div className="version-diff-group" key={kind}>
                  <div className={"version-diff-heading diff-"+kind}>{kind} layers · {rows.length}</div>
                  {rows.map(item=><div className="version-diff-row" key={item.id}>
                    <div><b>{item.name}</b><small>{item.id.slice(0,8)}{item.fields?.length? " · "+item.fields.length+" changed fields":""}</small></div>
                    <button className="quiet-button version-diff-restore" onClick={()=>restoreComparedLayer(item.id,item.name)}>Restore layer</button>
                  </div>)}
                </div>:null;
              })}
              {(["added","removed","modified"] as const).map(kind=>{
                const rows=documentDiff.groups[kind];
                return rows.length?<div className="version-diff-group" key={"groups-"+kind}>
                  <div className={"version-diff-heading diff-"+kind}>{kind} groups · {rows.length}</div>
                  {rows.map(item=><div className="version-diff-row" key={item.id}>
                    <div><b>{item.name}</b><small>{item.id.slice(0,8)}{item.fields?.length? " · "+item.fields.length+" changed fields":""}</small></div>
                    <button className="quiet-button version-diff-restore" onClick={()=>restoreComparedGroup(item.id,item.name)}>Restore group</button>
                  </div>)}
                </div>:null;
              })}
              {(["added","removed","modified"] as const).map(kind=>{
                const rows=documentDiff.artboards[kind];
                return rows.length?<div className="version-diff-group" key={"artboards-"+kind}>
                  <div className={"version-diff-heading diff-"+kind}>{kind} artboards · {rows.length}</div>
                  {rows.map(item=><div className="version-diff-row" key={item.id}>
                    <div><b>{item.name}</b><small>{item.id.slice(0,8)}{item.fields?.length? " · "+item.fields.length+" changed fields":""}</small></div>
                    <button className="quiet-button version-diff-restore" onClick={()=>restoreComparedArtboard(item.id,item.name)}>Restore artboard</button>
                  </div>)}
                </div>:null;
              })}
              {documentDiff.documentFields.length>0&&<div className="version-diff-group">
                <div className="version-diff-heading">Document fields · {documentDiff.documentFields.length}</div>
                {documentDiff.documentFields.map(field=><div className="version-diff-row" key={field.path}>
                  <div><b>{field.path}</b><small>{JSON.stringify(field.before)} → {JSON.stringify(field.after)}</small></div>
                </div>)}
                <button className="quiet-button" onClick={()=>restoreComparedFields(documentDiff.documentFields.map(field=>field.path))}>Restore changed document fields</button>
              </div>}
              {(["added","removed","modified"] as const).some(kind=>documentDiff.colorStyles[kind].length>0)&&<div className="version-diff-group">
                <div className="version-diff-heading">Shared color styles · {documentDiff.colorStyles.added.length+documentDiff.colorStyles.removed.length+documentDiff.colorStyles.modified.length}</div>
                {(["added","removed","modified"] as const).flatMap(kind=>documentDiff.colorStyles[kind]).map(item=><div className="version-diff-row" key={item.id}>
                  <div><b>{item.name}</b><small>{item.kind} · {item.fields?.map(field=>field.path).join(", ")||item.kind}</small></div>
                </div>)}
                <button className="quiet-button" onClick={restoreComparedColorStyles}>Restore shared color styles</button>
              </div>}
              {countDocumentChanges(documentDiff)===0&&<p className="field-help">Layers, groups, artboards, shared color styles and document fields are identical by stable ID and value.</p>}
              <div className="studio-card merge-preview-card">
                <div className="studio-section-heading"><b>Three-way revision merge</b><small>Keep independent edits from both revisions</small></div>
                <p className="field-help">Choose a common base snapshot and merge the selected incoming revision into the current open document. Same-field edits and delete-versus-edit cases are shown as conflicts.</p>
                <label className="field-label">Common base version
                  <select value={mergeBaseVersion?.info.id??""} disabled={mergeBaseBusy||compareBusy}
                    onChange={event=>{
                      const id=event.target.value;
                      if(!id){setMergeBaseVersion(null);setShowMergePreview(false);setMergeResolutions({});return;}
                      void run(async()=>{
                        const info=versions.find(version=>version.id===id);
                        if(!info)return;
                        setMergeBaseBusy(true);
                        try{
                          setMergeBaseVersion({info,document:await loadVersion(project,id)});
                          setShowMergePreview(false);setMergeResolutions({});
                        }finally{setMergeBaseBusy(false);}
                      });
                    }}>
                    <option value="">Choose common base…</option>
                    {versions.filter(version=>version.id!==compareVersion.info.id).map(version=><option key={version.id} value={version.id}>{version.name} · {new Date(version.created_at).toLocaleString()}</option>)}
                  </select>
                </label>
                <div className="field-help">{mergeBaseVersion?"Base: "+mergeBaseVersion.info.name+" · Incoming: "+compareVersion.info.name+" · Local: current working document":"A common base revision is required before three-way merge."}</div>
                <button className="quiet-button" disabled={!mergeBaseVersion||mergeBaseBusy||busy} onClick={()=>{setMergeResolutions({});setShowMergePreview(true);}}>Preview three-way merge</button>
                {showMergePreview&&mergePreviewState&&<>
                  {mergePreviewState.error?<div className="studio-message" role="alert">{mergePreviewState.error}</div>:mergePreviewState.result&&<>
                    <div className="version-compare-count">{mergePreviewState.result.applied} changes · {mergePreviewState.result.conflicts.length} conflicts · {mergePreviewState.result.unresolved} unresolved</div>
                    {mergePreviewState.result.conflicts.map(conflict=><div className="version-diff-row merge-conflict-row" key={conflict.id}>
                      <div><b>{conflict.entity} · {conflict.entityId.slice(0,8)}</b><small>{conflict.field||"Entity-level change"}</small>
                        <small>Base: {JSON.stringify(conflict.base)}</small><small>Local: {JSON.stringify(conflict.local)}</small><small>Incoming: {JSON.stringify(conflict.incoming)}</small>
                      </div>
                      <label className="field-label">Use
                        <select value={mergeResolutions[conflict.id]??""} onChange={event=>{
                          const value=event.target.value as MergeChoice|"";
                          setMergeResolutions(current=>{
                            const next={...current};
                            if(value)next[conflict.id]=value;else delete next[conflict.id];
                            return next;
                          });
                        }}>
                          <option value="">Choose…</option><option value="local">Keep local</option><option value="incoming">Use incoming</option>
                        </select>
                      </label>
                    </div>)}
                    <div className="studio-action-grid">
                      <button className="quiet-button" disabled={mergePreviewState.result.unresolved>0||busy}
                        onClick={()=>void run(async()=>{
                          if(!mergeBaseVersion||!compareVersion)throw new Error("Choose a common base and incoming version first.");
                          const merged=mergeDocuments(mergeBaseVersion.document,doc,compareVersion.document,mergeResolutions);
                          if(merged.unresolved>0)throw new Error("Resolve all merge conflicts before applying.");
                          await saveVersion(project,"Safety snapshot before merge · "+new Date().toLocaleString(),doc);
                          setVersions(await listVersions(project));
                          props.update(merged.document,"Merged incoming revision");
                          setShowMergePreview(false);setMergeBaseVersion(null);setMergeResolutions({});
                          setMessage("Merged revisions with "+merged.applied+" changes. A pre-merge safety snapshot was saved.");
                        })}>Apply merged project</button>
                      <button className="quiet-button" onClick={()=>{setShowMergePreview(false);setMergeResolutions({});}}>Discard merge preview</button>
                    </div>
                  </>}
                </>}
                <p className="field-help">Merge preserves current project identity. The current document is snapshotted before applying. Unresolved conflicts default to local only in the preview; applying is disabled until each conflict has an explicit choice.</p>
              </div>
              <button className="quiet-button" onClick={()=>void run(()=>{
                if(!window.confirm("Restore this snapshot? This replaces the current document and can be undone."))return;
                props.update(structuredClone(compareVersion.document),"Restored compared snapshot");props.close();
              })}>Restore compared snapshot</button>
            </div>}
          </>}
          {section==="library" && <>
            <div className="studio-intro"><div className="eyebrow">REUSABLE DESIGN</div><h3>Visual library</h3><p>Insert linked components, browse starters, and reuse local assets.</p></div>
            <div className="studio-action-grid"><button disabled={!selected} onClick={props.saveComponent}><Save size={15}/> Save selection</button>
              <button onClick={props.refreshComponents}><RefreshCw size={15}/> Update linked instances</button>
              <button onClick={props.importAsset}><FolderOpen size={15}/> Import asset</button></div>
                        <div className="studio-card shared-color-styles">
              <div className="studio-section-heading"><b>Shared color styles</b><small>{(doc.color_styles??[]).length}/128</small></div>
              <p className="field-help">Create project-level fill and stroke styles from a selected layer. Apply them to multiple layers and keep linked colors in sync across artboards.</p>
              <label className="field-label">Style name<input value={sharedStyleName} maxLength={60} placeholder="e.g. Brand primary" onChange={event=>setSharedStyleName(event.target.value)}/></label>
              <label className="field-label">Style type<select value={sharedStyleKind} onChange={event=>setSharedStyleKind(event.target.value as SharedColorKind)}>
                <option value="fill">Solid fill</option><option value="stroke">Stroke</option>
              </select></label>
              <button className="quiet-button" disabled={!selected||!sharedStyleName.trim()||(doc.color_styles??[]).length>=128}
                onClick={()=>void run(()=>{
                  props.update(createSharedColorStyle(doc,selected!.id,sharedStyleKind,sharedStyleName),"Created shared "+sharedStyleKind+" style");
                  setSharedStyleName("");
                })}>Create from selected layer</button>
              <div className="section-caption">PROJECT STYLES</div>
              {(doc.color_styles??[]).map(style=><div className="shared-style-row" key={style.id}>
                <input aria-label={style.name+" color"} type="color" value={sharedStylePickerValue(style.color)} onChange={event=>void run(()=>props.update(updateSharedColorStyle(doc,style.id,{color:event.target.value}),"Updated "+style.name))}/>
                <div className="shared-style-details"><input aria-label={style.name+" style name"} defaultValue={style.name} maxLength={60} onBlur={event=>{if(event.target.value.trim()&&event.target.value!==style.name)void run(()=>props.update(updateSharedColorStyle(doc,style.id,{name:event.target.value}),"Renamed "+style.name));}}/><small>{style.kind} · {style.color}</small></div>
                <button className="quiet-button" disabled={!props.selectedIds.length&&!selected} onClick={()=>void run(()=>props.update(applySharedColorStyle(doc,style.id,props.selectedIds.length?props.selectedIds:[selected!.id]),"Applied "+style.name))}>Apply to selection</button>
                <button className="quiet-button" disabled={!selected} onClick={()=>void run(()=>props.update(unlinkSharedColorStyle(doc,[selected!.id],style.kind),"Unlinked "+style.name))}>Unlink</button>
                <button className="quiet-button" onClick={()=>void run(()=>props.update(deleteSharedColorStyle(doc,style.id),"Deleted "+style.name))}>Delete</button>
              </div>)}
              {(doc.color_styles??[]).length===0&&<div className="empty-note">No shared color styles yet.</div>}
            </div>
            <label className="field-label">Search library<input value={query} placeholder="Name or category" onChange={e=>setQuery(e.target.value)}/></label>
            <div className="section-caption">COMPONENTS</div>
            {props.components.filter(c=>match(c.name)).map(c=><div className="studio-list-row" key={c.id}><ComponentThumb component={c}/><span><b>{c.name}</b><small>{c.layers.length} layers</small></span>
              <button className="quiet-button" onClick={()=>{props.insertComponent(c);props.close();}}>Insert linked</button></div>)}
            <div className="section-caption">STARTERS</div>
            {props.presets.filter(p=>match(p.name+" "+p.category)).slice(0,20).map(p=><div className="studio-list-row" key={p.id}>{props.presetThumbnail(p)}<span><b>{p.name}</b><small>{p.category}</small></span>
              <button className="quiet-button" onClick={()=>{props.applyPreset(p);props.close();}}>Apply</button></div>)}
            <div className="section-caption">ASSETS & SYMBOLS</div>
            {props.assets.filter(a=>match(a.name)).map(a=><div className="studio-list-row" key={a.path}><AssetThumb path={a.path}/><span><b>{a.name}</b><small>{a.kind}</small></span><button className="quiet-button" onClick={()=>{props.applyAsset(a);props.close();}}>Apply</button></div>)}
            {props.symbols.filter(a=>match(a.name)).slice(0,20).map(a=><div className="studio-list-row" key={a.path}><AssetThumb path={a.path}/><span><b>{a.name}</b><small>{a.category}</small></span><button className="quiet-button" onClick={()=>{props.applySymbol(a);props.close();}}>Apply</button></div>)}
          </>}
          {section==="review" && <>
            <div className="studio-intro"><div className="eyebrow">DESIGN FEEDBACK</div><h3>Review annotations</h3>
              <p>Keep comments attached to an artboard or a stable layer ID. Comments are saved in the project but excluded from artwork exports.</p></div>
            <div className="studio-card review-compose">
              <label className="field-label">Attach comment to<select value={reviewAnchor} onChange={event=>setReviewAnchor(event.target.value as typeof reviewAnchor)}>
                <option value="layer">Selected layer{selected?" · "+selected.name:""}</option>
                <option value="artboard">Active artboard · {doc.active_artboard_name}</option>
              </select></label>
              <label className="field-label">Comment<textarea rows={4} maxLength={1000} value={reviewDraft} onChange={event=>setReviewDraft(event.target.value)} placeholder="Describe the change or feedback to review…"/></label>
              <div className="review-compose-footer"><small>{reviewDraft.trim().length}/1000 characters</small>
                <button className="primary-button" disabled={!reviewDraft.trim()||(reviewAnchor==="layer"&&!selected)} onClick={addReviewComment}><MessageSquare size={14}/> Add comment</button>
              </div>
              {reviewAnchor==="layer"&&!selected&&<p className="field-help">Select a layer in the editor before adding a layer-anchored comment.</p>}
            </div>
            <div className="review-list-heading"><b>{reviewAnnotations.length} comments</b>
              <select aria-label="Filter review comments" value={reviewFilter} onChange={event=>setReviewFilter(event.target.value as typeof reviewFilter)}>
                <option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All</option>
              </select>
            </div>
            {visibleReviewAnnotations.map(item=>{
              const orphaned=orphanedReviewIds.has(item.id);
              const layerName=doc.layers.find(layer=>layer.id===item.target_layer_id)?.name
                ??doc.artboards.flatMap(board=>board.layers).find(layer=>layer.id===item.target_layer_id)?.name;
              const boardName=item.target_artboard_id===doc.active_artboard_id?doc.active_artboard_name:
                doc.artboards.find(board=>board.id===item.target_artboard_id)?.name??"Missing artboard";
              return <article className={"review-note"+(item.resolved?" resolved":"")+(orphaned?" orphaned":"")} key={item.id}>
                <div className="review-note-meta"><span>{item.resolved?"Resolved":"Open"}</span><small>{new Date(item.updated_at).toLocaleString()}</small></div>
                <p>{item.body}</p>
                <div className="review-note-anchor">
                  <b>{orphaned?"Orphaned target":item.target_layer_id?(layerName??"Missing layer"):"Artboard comment"}</b>
                  <small>{boardName}</small>
                </div>
                <div className="review-note-actions">
                  <button className="quiet-button" disabled={orphaned||boardName==="Missing artboard"} onClick={()=>focusReviewAnnotation(item)}>Go to anchor</button>
                  {orphaned&&item.target_artboard_id===doc.active_artboard_id&&<button className="quiet-button" disabled={!selected} onClick={()=>reattachReviewComment(item)}>Reattach to selected</button>}
                  {orphaned&&item.target_artboard_id!==doc.active_artboard_id&&<button className="quiet-button" onClick={()=>moveOrphanReviewToActiveArtboard(item)}>Move to active artboard</button>}
                  <button className="quiet-button" onClick={()=>resolveReviewComment(item)}>{item.resolved?"Reopen":"Resolve"}</button>
                  <button className="quiet-button" onClick={()=>removeReviewComment(item)}>Delete</button>
                </div>
              </article>;
            })}
            {visibleReviewAnnotations.length===0&&<div className="empty-note">{reviewFilter==="open"?"No open comments.":"No comments in this view."}</div>}
          </>}
          {section==="inspection" && <>
            <div className="studio-intro"><div className="eyebrow">PRODUCTION REVIEW</div><h3>Size-specific inspection</h3>
              <p>Review the same icon at actual target dimensions. Switch the surrounding surface to check light, dark and transparent contexts.</p></div>
            <div className="studio-card inspection-controls">
              <label className="field-label">Color vision simulation<select value={colorVision} onChange={event=>setColorVision(event.target.value as ColorVisionMode)}><option value="normal">Normal vision</option><option value="protanopia">Protanopia (red-weak / absent)</option><option value="deuteranopia">Deuteranopia (green-weak / absent)</option><option value="tritanopia">Tritanopia (blue-weak / absent)</option><option value="achromatopsia">Monochromacy</option></select></label>
              <label className="field-label">Preview background<select value={inspectionBackground} onChange={event=>setInspectionBackground(event.target.value as typeof inspectionBackground)}>
                <option value="light">Light</option><option value="dark">Dark</option><option value="transparent">Transparent checker</option><option value="custom">Custom color</option>
              </select></label>
              {inspectionBackground==="custom"&&<label className="field-label">Custom background<input type="color" value={customInspectionBackground} onChange={event=>setCustomInspectionBackground(event.target.value)}/></label>}
              <label className="studio-check"><input type="checkbox" checked={pixelZoom} onChange={event=>setPixelZoom(event.target.checked)}/> Pixelated zoom for small sizes</label>
            </div>
            <div className="inspection-grid">
              {opticalRenders.map(sample=><figure className="inspection-sample" key={sample.size} data-target-size={sample.size}>
                <div className={"inspection-surface "+(inspectionBackground==="transparent"?"inspection-transparent":"")} style={{
                  backgroundColor:inspectionBackground==="light"?"#F6F8FC":inspectionBackground==="dark"?"#171A22":inspectionBackground==="custom"?customInspectionBackground:"transparent"
                }}>
                  <img src={sample.src} width={sample.size} height={sample.size} alt={sample.size+" pixel icon preview"}
                    style={{width:Math.max(64,Math.min(112,sample.size*3)),height:Math.max(64,Math.min(112,sample.size*3)),imageRendering:pixelZoom?"pixelated":"auto"}}/>
                </div>
                <figcaption><b>{sample.size}px</b><small>{sample.size<=32?"Small UI":"Standard"}</small></figcaption>
              </figure>)}
            </div>
            <p className="field-help">Color-vision simulations are approximate review aids applied to preview colors only. They never change saved artwork or exported files. The SVG samples retain their viewBox and requested intrinsic pixel dimensions.</p>
            <RendererComparison document={doc}/>
          </>}
          {section==="export" && <>
            <div className="studio-intro"><div className="eyebrow">DELIVERY</div><h3>Export studio</h3><p>Build a size matrix and export a documented icon bundle.</p></div>
            <div className="studio-card">
              <label className="field-label">Platform preset<select value={profile} onChange={e=>{
                if(e.target.value==="custom"){setProfile("custom");return;}
                const p=getExportProfile(e.target.value);setProfile(p.id);
                setFormats(isDesktop()?p.formats:p.formats.filter(f=>f==="svg"||f==="png"));setExportSizes(p.sizes.join(", "));
              }}>
                {EXPORT_PROFILES.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}<option value="custom">Custom recipe</option>
              </select></label>
              <label className="field-label">Output filename<input maxLength={80} value={exportBaseName} onChange={event=>{setProfile("custom");setExportBaseName(event.target.value);}} placeholder="Icon-set"/></label>
              {!boardSize && <label className="field-label">Export sizes (px)<input value={exportSizes} onChange={e=>{setProfile("custom");setExportSizes(e.target.value);}}/></label>}
              <div className="studio-checks">{["svg","png","ico","icns"].map(f=><label key={f}><input type="checkbox" disabled={!isDesktop()&&(f==="ico"||f==="icns")}
                checked={formats.includes(f)} onChange={e=>{setProfile("custom");setFormats(e.target.checked?[...formats,f]:formats.filter(x=>x!==f));}}/>{f.toUpperCase()}</label>)}</div>
              <div className="studio-checks">
                <label><input type="checkbox" checked={all} onChange={e=>{setProfile("custom");setAll(e.target.checked);}}/> All artboards</label>
                <label><input type="checkbox" checked={boardSize} onChange={e=>{setProfile("custom");setBoardSize(e.target.checked);}}/> Use artboard size</label>
              </div>
              {isDesktop()&&<label className="field-label">Existing files<select value={conflict} onChange={e=>{setProfile("custom");setConflict(e.target.value as typeof conflict);}}>
                <option value="rename">Keep both</option><option value="skip">Skip</option><option value="overwrite">Overwrite</option></select></label>}
            </div>
            <div className="studio-card export-recipes">
              <div className="studio-section-heading"><b>Saved export recipes</b><small>{recipes.length}/50</small></div>
              <label className="field-label">Recipe name<input maxLength={60} value={recipeName} onChange={event=>setRecipeName(event.target.value)} placeholder="e.g. Product launch bundle"/></label>
              <button className="quiet-button" disabled={!recipeName.trim()||recipes.length>=50&&!recipes.some(item=>item.name.toLocaleLowerCase()===recipeName.trim().toLocaleLowerCase())} onClick={saveCurrentExportRecipe}><Save size={14}/> Save current settings</button>
              {recipes.length>0&&<div className="export-recipe-list">{recipes.map(recipe=><div className="export-recipe-row" key={recipe.id}>
                <div><b>{recipe.name}</b><small>{recipe.formats.map(format=>format.toUpperCase()).join(" · ")} · {recipe.useArtboardSize?"Artboard size":recipe.sizes.join(", ")+" px"}</small></div>
                <button className="quiet-button" onClick={()=>applyExportRecipe(recipe)}>Use</button>
                <button className="quiet-button" onClick={()=>removeExportRecipe(recipe)}>Delete</button>
              </div>)}</div>}
              <p className="field-help">Recipes are versioned and saved locally in this workspace. They can be reused across projects on this installation.</p>
            </div>
            <div className="studio-card export-history">
              <div className="studio-section-heading"><b>Recent export history</b><small>{exportHistory.length}/100</small></div>
              {exportHistory.slice(0,12).map(entry=><div className="export-recipe-row" key={entry.id}>
                <div className="export-history-entry">
                  <b>{entry.baseName} · {entry.status}</b>
                  <small>{new Date(entry.createdAt).toLocaleString()} · {entry.recipeName} · {entry.outputs.length} output(s)</small>
                  <small>{entry.formats.map(format=>format.toUpperCase()).join(" · ")} · {entry.useArtboardSize?"Artboard size":entry.sizes.join(", ")+" px"} · {entry.outputLocation||"Location not recorded"}</small>
                  <small>Document fingerprint: {entry.documentFingerprint.slice(0,24)} · Archived snapshot: not stored</small>
                </div>
                <button className="quiet-button" disabled={busy} onClick={()=>rerunExportHistory(entry)}>Rerun current document</button>
                <button className="quiet-button" disabled={busy} onClick={()=>removeExportHistoryEntry(entry)}>Delete</button>
              </div>)}
              {exportHistory.length===0&&<div className="empty-note">Completed and cancelled exports will appear here with their settings and document fingerprints.</div>}
              <p className="field-help">History is stored locally for this project. A rerun always names the current document explicitly; this history does not retain a copy of the archived artwork.</p>
            </div>
            <div className="section-caption">PIXEL PREVIEW</div>
            <div className="studio-pixels">{[16,32,64,128].map(size=><div key={size}><SceneThumb width={size} height={size} document={boardDocs.get(doc.active_artboard_id)!}/><small>{size}px</small></div>)}</div>
            <button className="export-button" disabled={busy} onClick={()=>void run(exportBundle)}><Download size={16}/>{busy?`Exporting ${progress.done}/${progress.total}`:"Export bundle"}</button>
            {busy&&activeExportJob&&<button className="quiet-button" disabled={cancelRequested} onClick={()=>void cancelExport()}>{cancelRequested?"Cancelling…":"Cancel export"}</button>}
            {busy&&<><progress value={progress.done} max={progress.total}/><p className="field-help">{progress.label||"Preparing export"} · {progress.done}/{progress.total} tasks</p></>}
          </>}
          {message&&<div className="studio-message" role="status"><Check size={14}/><span>{message}</span></div>}
        </main>
      </div>
    </section>
  </div>;
}
