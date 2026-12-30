import type { Artboard, IconDocument, Layer, FamilyVariant } from "../contracts";

const copy = <T,>(value:T):T => structuredClone(value);
export function currentBoard(doc:IconDocument):Artboard {
  return {id:doc.active_artboard_id,name:doc.active_artboard_name,canvas_size:doc.document.canvas_size,
    background:copy(doc.document.background),selected:doc.selected,layers:copy(doc.layers),groups:copy(doc.groups)};
}
export function allBoards(doc:IconDocument):Artboard[] {
  return [currentBoard(doc),...doc.artboards];
}
function scalePath(path:string, ratio:number):string {
  if(!path) return path;
  if(/[^MLCZ0-9eE+.,\-\s]/.test(path)) throw new Error("Family generation supports absolute M, L, C and Z paths.");
  return path.replace(/[-+]?(?:\d*\.?)\d+(?:[eE][-+]?\d+)?/g, value=>String(Number((Number(value)*ratio).toFixed(3))));
}
function deriveLayer(layer:Layer, ratio:number, style:FamilyVariant["style"]):Layer {
  const result=copy(layer);
  if(result.base.shape==="path") result.base.custom_path=scalePath(result.base.custom_path,ratio);
  if(result.base.clip_path) result.base.clip_path=scalePath(result.base.clip_path,ratio);
  result.overlay.font_size*=ratio;
  result.overlay.letter_spacing*=ratio;
  if(style==="dark") {
    const shade=(hex:string)=>{
      const raw=hex.replace("#","");
      const full=raw.length===3?raw.split("").map(c=>c+c).join(""):raw;
      if(!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return hex;
      const rgb=[0,2,4].map(i=>Math.round(parseInt(full.slice(i,i+2),16)*.62+8).toString(16).padStart(2,"0")).join("");
      return "#"+rgb+full.slice(6);
    };
    result.base.fill.color=shade(result.base.fill.color);
    result.base.fill.gradient?.stops.forEach(stop=>{stop.color=shade(stop.color);});
  }
  if(style==="outline" && result.base.shape!=="none") {
    result.base.fill={color:"#00000000",gradient:null};
    result.base.border.color="#246BD5";
    result.base.border.width=Math.max(result.base.border.width,.035);
    result.effects.shadow.enabled=false;
  }
  return result;
}
function deriveBoard(master:Artboard, variant:FamilyVariant, previous?:Artboard):Artboard {
  const ratio=variant.size/master.canvas_size;
  const overrides=new Set(variant.overrides);
  const layers=master.layers.map(layer=>{
    const existing=previous?.layers.find(item=>item.id===layer.id);
    return existing && overrides.has(layer.id) ? copy(existing) : deriveLayer(layer,ratio,variant.style);
  });
  return {...copy(master),id:variant.board_id,name:master.name.replace(/ · .*$/,"")+ ` · ${variant.size}px ${variant.style}`,
    canvas_size:variant.size,layers,selected:layers.length?0:null};
}
export function createFamily(doc:IconDocument,sizes:number[],styles:FamilyVariant["style"][]):IconDocument {
  if(doc.family) throw new Error("This project already has a family. Use Sync variants.");
  const next=copy(doc), master=currentBoard(next);
  const combinations=sizes.flatMap(size=>styles.map(style=>({board_id:crypto.randomUUID(),size,style,overrides:[]})));
  if(combinations.length+next.artboards.length>24) throw new Error("A project supports up to 25 artboards.");
  if(sizes.some(size=>size<16 || size>2048)) throw new Error("Sizes must be between 16 and 2048.");
  next.family={master_id:master.id,variants:combinations};
  next.artboards.push(...combinations.map(variant=>deriveBoard(master,variant)));
  return next;
}
export function syncFamily(doc:IconDocument):IconDocument {
  const next=copy(doc), family=next.family;
  if(!family) throw new Error("Create a family first.");
  const boards=allBoards(next), master=boards.find(board=>board.id===family.master_id);
  if(!master) throw new Error("The family master artboard is missing.");
  for(const variant of family.variants) {
    const index=next.artboards.findIndex(board=>board.id===variant.board_id);
    const old=boards.find(board=>board.id===variant.board_id);
    if(!old) continue;
    const derived=deriveBoard(master,variant,old);
    if(index>=0) next.artboards[index]=derived;
    else if(next.active_artboard_id===variant.board_id) {
      next.layers=derived.layers; next.groups=derived.groups; next.selected=derived.selected;
      next.document.canvas_size=derived.canvas_size; next.document.background=derived.background;
    }
  }
  return next;
}
