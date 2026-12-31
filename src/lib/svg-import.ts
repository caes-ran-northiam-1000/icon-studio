import { createLayer,starterDocument,type Fill,type IconDocument,type Layer } from "../contracts";
import { parseBezierPath } from "./path-editor";

export interface SvgImportReport {
  document:IconDocument;
  imported:number;
  unsupported:string[];
  viewBox:{x:number;y:number;width:number;height:number};
}
type Matrix={a:number;b:number;c:number;d:number;e:number;f:number};
type Style={fill:string;stroke:string;strokeWidth:number;lineCap:Layer["base"]["border"]["line_cap"];
  lineJoin:Layer["base"]["border"]["line_join"];miterLimit:number;dash:string;opacity:number;fillOpacity:number;strokeOpacity:number};
const IDENTITY:Matrix={a:1,b:0,c:0,d:1,e:0,f:0};
const multiply=(left:Matrix,right:Matrix):Matrix=>({
  a:left.a*right.a+left.c*right.b,b:left.b*right.a+left.d*right.b,
  c:left.a*right.c+left.c*right.d,d:left.b*right.c+left.d*right.d,
  e:left.a*right.e+left.c*right.f+left.e,f:left.b*right.e+left.d*right.f+left.f,
});
const num=(value:string|null,fallback=0)=>{const parsed=value===null?NaN:Number.parseFloat(value);return Number.isFinite(parsed)?parsed:fallback;};
const colorNames:Record<string,string>={black:"#000000",white:"#FFFFFF",red:"#FF0000",green:"#008000",blue:"#0000FF",
  yellow:"#FFFF00",cyan:"#00FFFF",magenta:"#FF00FF",gray:"#808080",grey:"#808080",orange:"#FFA500",purple:"#800080",
  rebeccapurple:"#663399",navy:"#000080",transparent:"#00000000"};
function normalizeColor(value:string,alpha=1):string|null{
  const raw=value.trim().toLowerCase();
  if(raw==="none")return "#00000000";
  const named=colorNames[raw];if(named)value=named;
  const hex=value.trim();
  if(/^#[\da-f]{3}$/i.test(hex))return "#"+[...hex.slice(1)].map(ch=>ch+ch).join("");
  if(/^#[\da-f]{6}$/i.test(hex))return alpha<1?hex+Math.round(alpha*255).toString(16).padStart(2,"0"):hex;
  if(/^#[\da-f]{8}$/i.test(hex))return hex;
  const rgb=hex.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)%?)?\s*\)$/i);
  if(rgb){
    const channels=rgb.slice(1,4).map(part=>Math.max(0,Math.min(255,Math.round(Number(part)))));
    const opacity=rgb[4]===undefined?alpha:alpha*Math.max(0,Math.min(1,Number(rgb[4])/(hex.includes("%")?100:1)));
    return "#"+channels.map(ch=>ch.toString(16).padStart(2,"0")).join("")+(opacity<1?Math.round(opacity*255).toString(16).padStart(2,"0"):"");
  }
  return null;
}
function styleMap(element:Element):Record<string,string>{
  const output:Record<string,string>={};
  for(const attribute of ["fill","stroke","stroke-width","stroke-linecap","stroke-linejoin","stroke-miterlimit",
    "stroke-dasharray","opacity","fill-opacity","stroke-opacity","display","visibility"]){
    const value=element.getAttribute(attribute);if(value!==null)output[attribute]=value;
  }
  for(const entry of (element.getAttribute("style")??"").split(";")){
    const index=entry.indexOf(":");if(index<0)continue;
    const key=entry.slice(0,index).trim().toLowerCase(),value=entry.slice(index+1).trim();
    if(key&&value)output[key]=value;
  }
  return output;
}
function mergeStyle(parent:Style,element:Element):Style{
  const raw=styleMap(element);
  return {
    fill:raw.fill??parent.fill,stroke:raw.stroke??parent.stroke,
    strokeWidth:num(raw["stroke-width"]??null,parent.strokeWidth),
    lineCap:(["butt","round","square"].includes(raw["stroke-linecap"]??"")?raw["stroke-linecap"]:parent.lineCap) as Style["lineCap"],
    lineJoin:(["miter","round","bevel"].includes(raw["stroke-linejoin"]??"")?raw["stroke-linejoin"]:parent.lineJoin) as Style["lineJoin"],
    miterLimit:Math.max(1,Math.min(20,num(raw["stroke-miterlimit"]??null,parent.miterLimit))),
    dash:raw["stroke-dasharray"]??parent.dash,
    opacity:parent.opacity*Math.max(0,Math.min(1,num(raw.opacity??null,1))),
    fillOpacity:parent.fillOpacity*Math.max(0,Math.min(1,num(raw["fill-opacity"]??null,1))),
    strokeOpacity:parent.strokeOpacity*Math.max(0,Math.min(1,num(raw["stroke-opacity"]??null,1))),
  };
}
function parseTransform(source:string|null):Matrix|null{
  if(!source?.trim())return {...IDENTITY};
  let result={...IDENTITY},consumed="";
  const expressions=/([a-zA-Z]+)\s*\(([^)]*)\)/g;let match:RegExpExecArray|null;
  while((match=expressions.exec(source))){
    consumed+=match[0];
    const values=(match[2]??"").trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if(values.some(value=>!Number.isFinite(value)))return null;
    const [name]=match;
    let next:Matrix;
    if(name==="translate"&&(values.length===1||values.length===2))next={a:1,b:0,c:0,d:1,e:values[0]!,f:values[1]??0};
    else if(name==="scale"&&(values.length===1||values.length===2)){
      if(values.length===2&&Math.abs(values[0]!-values[1]!)>.0001)return null;
      next={a:values[0]!,b:0,c:0,d:values[1]??values[0]!,e:0,f:0};
    }else if(name==="rotate"&&(values.length===1||values.length===3)){
      const angle=values[0]!*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
      const cx=values[1]??0,cy=values[2]??0;
      next={a:cos,b:sin,c:-sin,d:cos,e:cx-cos*cx+sin*cy,f:cy-sin*cx-cos*cy};
    }else if(name==="matrix"&&values.length===6)next={a:values[0]!,b:values[1]!,c:values[2]!,d:values[3]!,e:values[4]!,f:values[5]!};
    else return null;
    result=multiply(result,next);
  }
  if(source.replace(expressions,"").trim()||!consumed)return null;
  return result;
}
function toDocumentTransform(matrix:Matrix,size:number):Layer["effects"]["transform"]|null{
  const scale=Math.hypot(matrix.a,matrix.b);
  if(!Number.isFinite(scale)||scale<.0001||Math.abs(matrix.c+matrix.b)>.01||Math.abs(matrix.d-matrix.a)>.01)return null;
  const rotation=Math.atan2(matrix.b,matrix.a)*180/Math.PI,center=size/2;
  return {scale,rotation,offset_x:(matrix.e-center+matrix.a*center+matrix.c*center)/size,
    offset_y:(matrix.f-center+matrix.b*center+matrix.d*center)/size};
}
function pathForShape(element:Element):string|null{
  const tag=element.localName.toLowerCase();
  if(tag==="path"){
    const d=element.getAttribute("d")??"";
    return d.length<=8192&&parseBezierPath(d)?d:null;
  }
  if(tag==="rect"){
    const x=num(element.getAttribute("x")),y=num(element.getAttribute("y"));
    const width=num(element.getAttribute("width")),height=num(element.getAttribute("height"));
    if(width<=0||height<=0)return null;
    const rx=Math.max(0,Math.min(width/2,num(element.getAttribute("rx"),num(element.getAttribute("ry")))));
    const ry=Math.max(0,Math.min(height/2,num(element.getAttribute("ry"),rx)));
    if(!rx||!ry)return `M ${x} ${y} L ${x+width} ${y} L ${x+width} ${y+height} L ${x} ${y+height} Z`;
    const k=.5522847498;
    return `M ${x+rx} ${y} L ${x+width-rx} ${y} C ${x+width-rx+k*rx} ${y} ${x+width} ${y+ry-k*ry} ${x+width} ${y+ry} L ${x+width} ${y+height-ry} C ${x+width} ${y+height-ry+k*ry} ${x+width-rx+k*rx} ${y+height} ${x+width-rx} ${y+height} L ${x+rx} ${y+height} C ${x+rx-k*rx} ${y+height} ${x} ${y+height-ry+k*ry} ${x} ${y+height-ry} L ${x} ${y+ry} C ${x} ${y+ry-k*ry} ${x+rx-k*rx} ${y} ${x+rx} ${y} Z`;
  }
  if(tag==="circle"||tag==="ellipse"){
    const cx=num(element.getAttribute("cx")),cy=num(element.getAttribute("cy"));
    const rx=tag==="circle"?num(element.getAttribute("r")):num(element.getAttribute("rx"));
    const ry=tag==="circle"?rx:num(element.getAttribute("ry"));
    if(rx<=0||ry<=0)return null;
    const k=.5522847498;
    return `M ${cx+rx} ${cy} C ${cx+rx} ${cy+k*ry} ${cx+k*rx} ${cy+ry} ${cx} ${cy+ry} C ${cx-k*rx} ${cy+ry} ${cx-rx} ${cy+k*ry} ${cx-rx} ${cy} C ${cx-rx} ${cy-k*ry} ${cx-k*rx} ${cy-ry} ${cx} ${cy-ry} C ${cx+k*rx} ${cy-ry} ${cx+rx} ${cy-k*ry} ${cx+rx} ${cy} Z`;
  }
  if(tag==="polygon"||tag==="polyline"){
    const numbers=(element.getAttribute("points")??"").trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if(numbers.length<4||numbers.length%2||numbers.length>2048||numbers.some(value=>!Number.isFinite(value)))return null;
    return "M "+Array.from({length:numbers.length/2},(_,index)=>numbers[index*2]+" "+numbers[index*2+1]).join(" L ")+(tag==="polygon"?" Z":"");
  }
  if(tag==="line"){
    return `M ${num(element.getAttribute("x1"))} ${num(element.getAttribute("y1"))} L ${num(element.getAttribute("x2"))} ${num(element.getAttribute("y2"))}`;
  }
  return null;
}
function parseGradients(root:Element):Map<string,Fill>{
  const result=new Map<string,Fill>();
  for(const element of [...root.querySelectorAll("linearGradient[id],radialGradient[id]")]){
    const id=element.getAttribute("id");if(!id)continue;
    const stops=[...element.querySelectorAll("stop")].map(stop=>{
      const style=styleMap(stop);
      const offset=stop.getAttribute("offset")??"0";
      const position=Math.max(0,Math.min(1,offset.endsWith("%")?num(offset.slice(0,-1))/100:num(offset)));
      const color=normalizeColor(style["stop-color"]??stop.getAttribute("stop-color")??"#000000",
        num(style["stop-opacity"]??stop.getAttribute("stop-opacity"),1))??"#000000";
      return {position,color};
    }).sort((a,b)=>a.position-b.position);
    if(stops.length<2)continue;
    if(element.localName==="linearGradient"){
      const x1=num(element.getAttribute("x1"),0),y1=num(element.getAttribute("y1"),0);
      const x2=num(element.getAttribute("x2"),1),y2=num(element.getAttribute("y2"),0);
      const angle=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
      result.set(id,{color:stops[0]!.color,gradient:{kind:"linear",angle,center_x:.5,center_y:.5,radius:.5,stops}});
    }else{
      result.set(id,{color:stops[0]!.color,gradient:{kind:"radial",angle:0,center_x:num(element.getAttribute("cx"),.5),
        center_y:num(element.getAttribute("cy"),.5),radius:Math.max(.01,Math.min(1,num(element.getAttribute("r"),.5))),stops}});
    }
  }
  return result;
}
const DEFAULT_STYLE:Style={fill:"#000000",stroke:"none",strokeWidth:0,lineCap:"round",lineJoin:"round",
  miterLimit:4,dash:"",opacity:1,fillOpacity:1,strokeOpacity:1};

export function validateSvgSource(source:string):Document{
  if(source.length>5*1024*1024)throw new Error("SVG files must be no larger than 5 MB.");
  if(/<!DOCTYPE|<!ENTITY|<\s*script\b|<\s*foreignObject\b|javascript:/i.test(source))
    throw new Error("SVG contains active or unsupported content and was not imported.");
  const parsed=new DOMParser().parseFromString(source,"image/svg+xml");
  if(parsed.querySelector("parsererror"))throw new Error("SVG markup is not well formed.");
  const root=parsed.documentElement;
  if(root.localName!=="svg")throw new Error("The selected file does not have an SVG root element.");
  for(const element of [root,...Array.from(root.querySelectorAll("*"))]){
    for(const attribute of Array.from(element.attributes)){
      const name=attribute.name.toLowerCase(),value=attribute.value.trim();
      if(name.startsWith("on"))throw new Error("SVG event-handler attributes are not allowed.");
      if((name==="href"||name==="xlink:href")&&value&&!value.startsWith("#"))
        throw new Error("External SVG resource references are not allowed.");
      const urls=[...value.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)];
      if(urls.some(match=>!String(match[1]).trim().startsWith("#")))
        throw new Error("External SVG resource references are not allowed.");
      if(/javascript:/i.test(value))throw new Error("SVG script URLs are not allowed.");
    }
  }
  for(const style of Array.from(root.querySelectorAll("style"))){
    const css=style.textContent??"";
    if(/@import\b|expression\s*\(|javascript:/i.test(css))
      throw new Error("External or active CSS in SVG is not allowed.");
    for(const match of css.matchAll(/url\(\s*['"]?([^)'" ]+)['"]?\s*\)/gi)){
      if(!String(match[1]).trim().startsWith("#"))
        throw new Error("External SVG resource references are not allowed.");
    }
  }
  return parsed;
}
export function importSvgDocument(source:string,fileName="Imported SVG",assetPath?:string,canvasSize=512):SvgImportReport{
  const parsed=validateSvgSource(source);
  const root=parsed.documentElement;
  const viewBox=(root.getAttribute("viewBox")??"").trim().split(/[\s,]+/).map(Number);
  const width=num(root.getAttribute("width"),viewBox[2]??512),height=num(root.getAttribute("height"),viewBox[3]??512);
  const box=viewBox.length===4&&viewBox.every(Number.isFinite)?{x:viewBox[0]!,y:viewBox[1]!,width:viewBox[2]!,height:viewBox[3]!}:{x:0,y:0,width,height};
  if(box.width<=0||box.height<=0||box.width>100000||box.height>100000)throw new Error("SVG viewBox dimensions are invalid.");
  const fit=canvasSize/Math.max(box.width,box.height),offsetX=(canvasSize-box.width*fit)/2-box.x*fit,offsetY=(canvasSize-box.height*fit)/2-box.y*fit;
  const rootMatrix:Matrix={a:fit,b:0,c:0,d:fit,e:offsetX,f:offsetY};
  const gradients=parseGradients(root),layers:Layer[]=[],unsupported:string[]=[];
  const unsupportedTags=new Set(["filter","mask","clippath","pattern","style","textpath","use","marker"]);
  for(const element of Array.from(root.querySelectorAll("*"))){
    if(unsupportedTags.has(element.localName.toLowerCase())){
      const id=element.getAttribute("id");
      unsupported.push((id?element.localName+" #"+id:element.localName)+": feature is retained only in the original SVG fallback");
    }
  }
  for(const gradient of Array.from(root.querySelectorAll("linearGradient[gradientTransform],radialGradient[gradientTransform],linearGradient[gradientUnits],radialGradient[gradientUnits]"))){
    unsupported.push((gradient.getAttribute("id")||gradient.localName)+": gradient transforms/units are not preserved");
  }
  const walk=(element:Element,parentMatrix:Matrix,parentStyle:Style,inheritedName:string,depth:number)=>{
    if(depth>20){unsupported.push("Nested SVG groups exceeded the import depth limit.");return;}
    const tag=element.localName.toLowerCase();
    if(["defs","lineargradient","radialgradient","stop","title","desc","metadata"].includes(tag))return;
    if(["svg","g","a"].includes(tag)){
      const transform=parseTransform(element.getAttribute("transform"));
      if(!transform){unsupported.push((element.id||tag)+": unsupported transform");return;}
      const style=mergeStyle(parentStyle,element);
      if(style.opacity===0||styleMap(element).display==="none"||styleMap(element).visibility==="hidden")return;
      for(const child of [...element.children])walk(child,multiply(parentMatrix,transform),style,element.getAttribute("id")||inheritedName,depth+1);
      return;
    }
    const path=pathForShape(element);
    if(!path){unsupported.push((element.getAttribute("id")||tag)+": unsupported SVG element or path commands");return;}
    const transform=parseTransform(element.getAttribute("transform"));
    if(!transform){unsupported.push((element.getAttribute("id")||tag)+": unsupported transform");return;}
    const combined=multiply(parentMatrix,transform),modelTransform=toDocumentTransform(combined,canvasSize);
    if(!modelTransform){unsupported.push((element.getAttribute("id")||tag)+": non-uniform scale, skew or reflection cannot be represented by the current layer transform");return;}
    const style=mergeStyle(parentStyle,element);
    if(style.opacity===0||styleMap(element).display==="none"||styleMap(element).visibility==="hidden")return;
    const layer=createLayer(element.getAttribute("id")||`${inheritedName||tag} ${layers.length+1}`,"path");
    layer.base.padding.amount=0;layer.base.custom_path=path;
    const gradientMatch=style.fill.match(/^url\(#([^)]*)\)$/);
    const fill=gradientMatch?gradients.get(gradientMatch[1]!):null;
    const fillColor=fill?.color??normalizeColor(style.fill,style.fillOpacity)??"#000000";
    layer.base.fill=fill?structuredClone(fill):{color:fillColor,gradient:null};
    if(style.fill==="none")layer.base.fill.color="#00000000";
    layer.base.border.width=style.stroke==="none"?0:style.strokeWidth*fit/canvasSize;
    layer.base.border.color=normalizeColor(style.stroke,style.strokeOpacity)??"#000000";
    layer.base.border.line_cap=style.lineCap;layer.base.border.line_join=style.lineJoin;layer.base.border.miter_limit=style.miterLimit;
    if(style.dash.trim()&&style.dash!=="none")layer.base.border.dash_array=style.dash.split(/[\s,]+/).filter(Boolean).map(item=>String(num(item)*fit)).join(" ");
    layer.opacity=style.opacity;layer.effects.transform=modelTransform;
    layers.push(layer);
    if(layers.length>=500)unsupported.push("Additional SVG shapes were skipped after the 500-layer import limit.");
  };
  const title=root.querySelector(":scope > title")?.textContent?.trim();
  const initial=mergeStyle(DEFAULT_STYLE,root);
  for(const child of [...root.children])walk(child,rootMatrix,initial,"",0);
  const document=starterDocument();
  document.document={...document.document,name:(title||fileName.replace(/\.svg$/i,"")).slice(0,120)||"Imported SVG",canvas_size:canvasSize,background:null};
  const importedCount=layers.length;
  document.layers=layers;document.groups=[];document.artboards=[];document.selected=layers.length?0:null;
  document.active_artboard_id="main";document.active_artboard_name="Imported artwork";
  if(assetPath){
    const fallback=createLayer("Original SVG fallback","none");
    fallback.visible=layers.length===0;fallback.overlay.kind="file";fallback.overlay.file_path=assetPath;fallback.overlay.scale=1;
    document.layers.push(fallback);
    if(!layers.length)document.selected=0;
  }
  if(!layers.length&&!assetPath)throw new Error("No supported editable SVG shapes were found.");
  return {document,imported:importedCount,unsupported:[...new Set(unsupported)],viewBox:box};
}
