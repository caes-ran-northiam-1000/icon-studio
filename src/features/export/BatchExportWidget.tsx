import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, Archive, CheckCircle2, LoaderCircle, XCircle } from "lucide-react";
import { api, isDesktop } from "../../lib/bridge";
import type { IconDocument } from "../../contracts";
import { EXPORT_PROFILES, getExportProfile } from "./profiles";

export default function BatchExportWidget({ document }: { document: IconDocument }) {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [messageKind,setMessageKind]=useState<"success"|"warning"|"error">("success");
  const [messageDetails,setMessageDetails]=useState("");
  const [profileId,setProfileId]=useState("complete");
  const [conflict,setConflict]=useState<"rename"|"overwrite"|"skip">("rename");
  const [includeAllArtboards,setIncludeAllArtboards]=useState(true);

  const run=async()=>{
    if(busy)return;
    setBusy(true);
    setMessageDetails("");
    if(!isDesktop()){setMessageKind("error");setMessage("Desktop app required");setBusy(false);return;}
    try{
      const directory=await open({directory:true,multiple:false,title:"Choose bundle destination"});
      if(typeof directory!=="string")return;
      const profile=getExportProfile(profileId);
      setMessageKind("success");
      setMessage(`Preparing ${profile.name.toLowerCase()}…`);
      const result=await api.exportBatch(document,directory,document.document.name,
        profile.formats,profile.sizes,conflict,includeAllArtboards);
      const parts=[`Created ${result.written.length} files`];
      if(result.skipped.length)parts.push(`skipped ${result.skipped.length}`);
      if(result.failed.length)parts.push(`${result.failed.length} failed`);
      setMessageKind(result.failed.length || result.skipped.length || !result.written.length ? "warning" : "success");
      setMessageDetails([...result.failed.map(item=>`Failed: ${item}`),...result.skipped.map(item=>`Skipped: ${item}`)].join("\n"));
      setMessage(parts.join(", "));
    }catch(error){setMessageKind("error");setMessageDetails("");setMessage(error instanceof Error?error.message:String(error));}
    finally{setBusy(false);}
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
    {message&&<div className={`batch-export-message ${messageKind}`} role={messageKind==="error"?"alert":"status"} aria-live="polite">
      {messageKind==="success"?<CheckCircle2 size={13}/>:messageKind==="warning"?<AlertTriangle size={13}/>:<XCircle size={13}/>}
      <span>{message}</span>
      {messageDetails&&<details><summary>View export details</summary><pre>{messageDetails}</pre></details>}
    </div>}
  </div>;
}