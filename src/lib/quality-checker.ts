import type { Group, IconDocument, Layer } from "../contracts";
import { layerBounds } from "./vector-geometry";

export type QualitySeverity = "error" | "warning" | "info";
export interface QualityFinding {
  id: string;
  code: "outside-canvas" | "tiny-detail" | "low-contrast" | "stroke-outlier" | "empty-layer";
  severity: QualitySeverity;
  title: string;
  description: string;
  layerId?: string;
  layerName?: string;
}
export interface QualityOptions {
  minimumFeatureRatio?: number;
  contrastThreshold?: number;
  boundsTolerance?: number;
  strokeOutlierRatio?: number;
}
export const DEFAULT_QUALITY_OPTIONS:Required<QualityOptions>={
  minimumFeatureRatio:.035,contrastThreshold:3,boundsTolerance:.5,strokeOutlierRatio:1.8,
};
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
export function normalizeQualityOptions(value:unknown):Required<QualityOptions> {
  const raw=value&&typeof value==="object"?value as Record<string,unknown>:{};
  const numeric=(key:keyof QualityOptions,fallback:number,min:number,max:number)=>{
    const candidate=raw[key];
    return typeof candidate==="number"&&Number.isFinite(candidate)?clamp(candidate,min,max):fallback;
  };
  return {
    minimumFeatureRatio:numeric("minimumFeatureRatio",DEFAULT_QUALITY_OPTIONS.minimumFeatureRatio,.005,.2),
    contrastThreshold:numeric("contrastThreshold",DEFAULT_QUALITY_OPTIONS.contrastThreshold,1,21),
    boundsTolerance:numeric("boundsTolerance",DEFAULT_QUALITY_OPTIONS.boundsTolerance,0,10),
    strokeOutlierRatio:numeric("strokeOutlierRatio",DEFAULT_QUALITY_OPTIONS.strokeOutlierRatio,1.1,5),
  };
}
type RGB = { r:number; g:number; b:number; a:number };
function parseColor(value:string):RGB|null {
  const raw=value.trim().replace(/^#/,"");
  if(/^[\da-f]{3}$/i.test(raw)) return {r:parseInt(raw[0]+raw[0],16),g:parseInt(raw[1]+raw[1],16),b:parseInt(raw[2]+raw[2],16),a:1};
  if(/^[\da-f]{6}$/i.test(raw) || /^[\da-f]{8}$/i.test(raw)) {
    return {r:parseInt(raw.slice(0,2),16),g:parseInt(raw.slice(2,4),16),b:parseInt(raw.slice(4,6),16),a:raw.length===8?parseInt(raw.slice(6,8),16)/255:1};
  }
  return null;
}
function blend(foreground:RGB,background:RGB):RGB {
  return {
    r:foreground.r*foreground.a+background.r*(1-foreground.a),
    g:foreground.g*foreground.a+background.g*(1-foreground.a),
    b:foreground.b*foreground.a+background.b*(1-foreground.a),a:1,
  };
}
function linear(value:number):number {
  const channel=value/255;
  return channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4;
}
export function contrastRatio(first:string,second:string):number|null {
  const a=parseColor(first),b=parseColor(second);
  if(!a||!b)return null;
  const opaqueA=blend(a,{r:b.r,g:b.g,b:b.b,a:1});
  const luminance=(color:RGB)=>.2126*linear(color.r)+.7152*linear(color.g)+.0722*linear(color.b);
  const l1=luminance(opaqueA),l2=luminance(b);
  return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
}
function finding(code:QualityFinding["code"],severity:QualitySeverity,title:string,description:string,layer?:Layer):QualityFinding {
  return {id:layer?code+":"+layer.id:code,code,severity,title,description,
    ...(layer?{layerId:layer.id,layerName:layer.name}:{})};
}
/** Deterministic, advisory checks. This function never modifies its input document. */
export function checkIconQuality(document:IconDocument,options:QualityOptions={}):QualityFinding[] {
  const size=document.document.canvas_size;
  const minimumFeatureRatio=options.minimumFeatureRatio??.035;
  const contrastThreshold=options.contrastThreshold??3;
  const boundsTolerance=options.boundsTolerance??.5;
  const strokeOutlierRatio=options.strokeOutlierRatio??1.8;
  const groups=new Map<string,Group>(document.groups.map(group=>[group.id,group]));
  const active=document.layers.filter(layer=>{
    const group=layer.group_id?groups.get(layer.group_id):undefined;
    return layer.visible&&layer.opacity>0&&group?.visible!==false&&group?.opacity!==0;
  });
  const findings:QualityFinding[]=[];
  if(!active.length) findings.push(finding("empty-layer","info","No visible artwork","Add or reveal a layer to inspect this icon."));
  const background=document.document.background?.color??"#FFFFFF";
  const widths=active.filter(layer=>layer.base.border.width>0).map(layer=>layer.base.border.width).sort((a,b)=>a-b);
  const median=widths.length?widths[Math.floor(widths.length/2)]:0;
  for(const layer of active) {
    let bounds:ReturnType<typeof layerBounds>=null;
    try { bounds=layerBounds(layer,document.groups,size); } catch { /* Unsupported paths remain reviewable through export validation. */ }
    if(bounds) {
      if(bounds.left < -boundsTolerance || bounds.top < -boundsTolerance ||
         bounds.right > size+boundsTolerance || bounds.bottom > size+boundsTolerance) {
        const detail="Visible bounds: "+bounds.left.toFixed(1)+", "+bounds.top.toFixed(1)+" to "+
          bounds.right.toFixed(1)+", "+bounds.bottom.toFixed(1)+" on a "+size+"px artboard.";
        findings.push(finding("outside-canvas","warning","Artwork extends beyond the canvas",detail,layer));
      }
      const smallest=Math.min(bounds.right-bounds.left,bounds.bottom-bounds.top);
      if(smallest>0&&smallest<size*minimumFeatureRatio) {
        findings.push(finding("tiny-detail","info","Very small detail",
          "The smaller visible dimension is "+smallest.toFixed(1)+"px; it may disappear at small icon sizes.",layer));
      }
    }
    if(layer.base.fill.gradient===null) {
      const ratio=contrastRatio(layer.base.fill.color,background);
      if(ratio!==null&&ratio<contrastThreshold) {
        findings.push(finding("low-contrast","warning","Low foreground contrast",
          "The solid fill has approximately "+ratio.toFixed(2)+":1 contrast against the document background (threshold "+contrastThreshold+":1).",layer));
      }
    }
    if(layer.base.border.width>0&&median>0) {
      const ratio=Math.max(layer.base.border.width,median)/Math.min(layer.base.border.width,median);
      if(ratio>strokeOutlierRatio) findings.push(finding("stroke-outlier","info","Inconsistent stroke weight",
        "This stroke is "+(layer.base.border.width*100).toFixed(1)+"% of the canvas; the document median is "+(median*100).toFixed(1)+"%.",layer));
    }
  }
  return findings;
}
