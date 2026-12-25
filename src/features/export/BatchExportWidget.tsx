import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Archive, CheckCircle2, LoaderCircle } from "lucide-react";
import { api, isDesktop } from "../../lib/bridge";

export default function BatchExportWidget() {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const run=async()=>{
    if(!isDesktop()){setMessage("Desktop app required");return;}
    try{
      const directory=await open({directory:true,multiple:false,title:"Choose bundle destination"});
      if(typeof directory!=="string")return;
      setBusy(true);setMessage("Preparing platform exports…");
      const document=await api.getDocument();
      const result=await api.exportBatch(document,directory,document.document.name,
        ["svg","png","ico","icns"],[16,32,48,64,128,256,512,1024],"rename");
      const parts=["Created "+result.written.length+" files"];
      if(result.skipped.length)parts.push("skipped "+result.skipped.length);
      if(result.failed.length)parts.push(result.failed.length+" failed");
      setMessage(parts.join(", "));
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setBusy(false);}
  };
  return <div className="batch-export-widget">
    <button className="batch-export-trigger" onClick={run} disabled={busy}>
      {busy?<LoaderCircle size={14} className="spin"/>:<Archive size={14}/>}
      <span>Export bundle</span>
    </button>
    {message&&<div className="batch-export-message"><CheckCircle2 size={13}/><span>{message}</span></div>}
  </div>;
}