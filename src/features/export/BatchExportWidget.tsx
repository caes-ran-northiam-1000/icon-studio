import { useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, Archive, CheckCircle2, LoaderCircle, XCircle } from "lucide-react";
import { api, isDesktop } from "../../lib/bridge";
import { fingerprintDocument, recordExportHistory } from "../../lib/export-history";
import type { IconDocument } from "../../contracts";
import { EXPORT_PROFILES, getExportProfile } from "./profiles";

export default function BatchExportWidget({ document }: { document: IconDocument }) {
  const [busy,setBusy]=useState(false);
  const [activeJobId,setActiveJobId]=useState<string|null>(null);
  const [cancelRequested,setCancelRequested]=useState(false);
  const [progress,setProgress]=useState({completed:0,total:0,label:""});
  const [message,setMessage]=useState("");
  const [messageKind,setMessageKind]=useState<"success"|"warning"|"error">("success");
  const [messageDetails,setMessageDetails]=useState("");
  const [profileId,setProfileId]=useState("complete");
  const [conflict,setConflict]=useState<"rename"|"overwrite"|"skip">("rename");
  const [includeAllArtboards,setIncludeAllArtboards]=useState(true);

  const cancel=async()=>{
    if(!activeJobId)return;
    setCancelRequested(true);
    try{
      const accepted=await api.cancelExportBatch(activeJobId);
      if(!accepted){
        setCancelRequested(false);setMessageKind("warning");
        setMessage("The export has already completed or is finalizing its manifest.");
      }
    }catch(error){
      setCancelRequested(false);setMessageKind("error");
      setMessage(error instanceof Error?error.message:String(error));
    }
  };

  const run=async()=>{
    if(busy)return;
    setBusy(true);setMessageDetails("");setCancelRequested(false);
    let unlisten:(()=>void)|undefined;
    let selectedDirectory:string|null=null;
    let selectedProfile:ReturnType<typeof getExportProfile>|null=null;
    let documentFingerprint:string|null=null;
    try{
      if(!isDesktop())throw new Error("Desktop app required");
      const directory=await open({directory:true,multiple:false,title:"Choose bundle destination"});
      if(typeof directory!=="string")return;
      selectedDirectory=directory;
      const profile=getExportProfile(profileId);selectedProfile=profile;
      documentFingerprint=await fingerprintDocument(document);
      const jobId=crypto.randomUUID();
      setMessageKind("success");setMessage(`Preparing ${profile.name.toLowerCase()}…`);
      unlisten=await listen<{jobId:string;completed:number;total:number;label:string}>("studio-export-progress",event=>{
        if(event.payload.jobId===jobId)setProgress({completed:event.payload.completed,total:event.payload.total,label:event.payload.label});
      });
      setActiveJobId(jobId);
      const result=await api.exportBatch(document,directory,document.document.name,
        profile.formats,profile.sizes,conflict,jobId,includeAllArtboards);
      try{
        recordExportHistory({projectId:document.document.id??document.document.name,documentName:document.document.name,
          documentFingerprint,status:result.cancelled?"cancelled":result.failed.length?"partial":"completed",
          recipeName:profile.name,profileId:profile.id,baseName:document.document.name,formats:profile.formats,
          sizes:profile.sizes,allArtboards:includeAllArtboards,useArtboardSize:false,conflict,outputLocation:directory,
          outputs:result.written,skipped:result.skipped,failures:result.failed});
      }catch(historyError){
        setMessageKind("warning");setMessage("Export finished, but its history could not be saved: "+String(historyError));
      }
      const parts=[result.cancelled?"Cancelled":`Created ${result.written.length} files`];
      if(result.skipped.length)parts.push(`skipped ${result.skipped.length}`);
      if(result.failed.length)parts.push(`${result.failed.length} failed`);
      setMessageKind(result.cancelled||result.failed.length||result.skipped.length?"warning":"success");
      setMessageDetails([...result.failed.map(item=>`Failed: ${item}`),...result.skipped.map(item=>`Skipped: ${item}`)].join("\n"));
      setMessage(parts.join(", ")+(result.cancelled?" · completed files were kept":""));
    }catch(error){
      if(selectedDirectory&&selectedProfile&&documentFingerprint){
        try{recordExportHistory({projectId:document.document.id??document.document.name,documentName:document.document.name,
          documentFingerprint,status:"failed",recipeName:selectedProfile.name,profileId:selectedProfile.id,
          baseName:document.document.name,formats:selectedProfile.formats,sizes:selectedProfile.sizes,
          allArtboards:includeAllArtboards,useArtboardSize:false,conflict,outputLocation:selectedDirectory,
          outputs:[],skipped:[],failures:[error instanceof Error?error.message:String(error)]});}catch{/* preserve the original export error */}
      }
      setMessageKind("error");setMessageDetails("");
      setMessage(error instanceof Error?error.message:String(error));
    }finally{
      unlisten?.();setActiveJobId(null);setCancelRequested(false);setBusy(false);
    }
  };

  if(!isDesktop())return null;

  return <div className="batch-export-widget" aria-label="Batch export">
    <label className="batch-export-select">
      <span>Profile</span>
      <select value={profileId} onChange={event=>setProfileId(event.target.value)} disabled={busy}>
        {EXPORT_PROFILES.map(profile=><option key={profile.id} value={profile.id}>{profile.name}</option>)}
      </select>
    </label>
    <label className="batch-export-select artboard-export-select">
      <input type="checkbox" checked={includeAllArtboards} onChange={event=>setIncludeAllArtboards(event.target.checked)} disabled={busy}/>
      <span>All artboards</span>
    </label>
    <label className="batch-export-select conflict-select">
      <span>Existing files</span>
      <select value={conflict} onChange={event=>setConflict(event.target.value as typeof conflict)} disabled={busy}>
        <option value="rename">Keep both · rename</option>
        <option value="skip">Skip existing</option>
        <option value="overwrite">Overwrite</option>
      </select>
    </label>
    <button className="batch-export-trigger" onClick={run} disabled={busy}>
      {busy?<LoaderCircle size={14} className="spin"/>:<Archive size={14}/>}
      <span>Export bundle</span>
    </button>
    {busy&&activeJobId&&<button className="quiet-button" onClick={()=>void cancel()} disabled={cancelRequested}>{cancelRequested?"Cancelling…":"Cancel export"}</button>}
    {busy&&progress.total>0&&<div className="batch-export-progress"><progress value={progress.completed} max={progress.total}/><small>{progress.label} · {progress.completed}/{progress.total}</small></div>}
    {message&&<div className={`batch-export-message ${messageKind}`} role={messageKind==="error"?"alert":"status"} aria-live="polite">
      {messageKind==="success"?<CheckCircle2 size={13}/>:messageKind==="warning"?<AlertTriangle size={13}/>:<XCircle size={13}/>}
      <span>{message}</span>
      {messageDetails&&<details><summary>View export details</summary><pre>{messageDetails}</pre></details>}
    </div>}
  </div>;
}
