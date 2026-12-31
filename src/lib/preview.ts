import type { IconDocument, Layer } from "../contracts";
import { browserAssetImage } from "./browser-assets";

const ENTITIES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
};
const esc = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
const colorWithAlpha = (value: string) => {
  const raw = value.replace(/^#/, "");
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)) {
    return { color: "#000000", opacity: 0 };
  }
  if (raw.length === 8) return { color: `#${raw.slice(0, 6)}`, opacity: parseInt(raw.slice(6, 8), 16) / 255 };
  if (raw.length === 3) return { color: `#${raw.split("").map(c => c+c).join("")}`, opacity: 1 };
  return { color: `#${raw}`, opacity: 1 };
};

function safeCustomPath(value: string) {
  if (value.length === 0 || value.length > 8192 || !/[Mm]/.test(value)) return "";
  return /^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\-\s]+$/.test(value) ? value : "";
}

function shape(shapeName: string, customPath: string, x: number, y: number, width: number, height: number) {
  const cx = x + width / 2, cy = y + height / 2;
  if (shapeName === "none") return "";
  if (shapeName === "path") return customPath ? `<path d="${customPath}"/>` : "";
  if (shapeName === "circle") return `<ellipse cx="${cx}" cy="${cy}" rx="${width/2}" ry="${height/2}"/>`;
  if (shapeName === "square") return `<rect x="${x}" y="${y}" width="${width}" height="${height}"/>`;
  if (shapeName === "diamond") return `<path d="M ${cx} ${y} L ${x+width} ${cy} L ${cx} ${y+height} L ${x} ${cy} Z"/>`;
  if (shapeName === "star") {
    const points = Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?.25:.5;return `${cx+Math.cos(a)*width*r},${cy+Math.sin(a)*height*r}`;}).join(" ");
    return `<polygon points="${points}"/>`;
  }
  if (shapeName === "hexagon") {
    const points = Array.from({length:6},(_,i)=>{const a=(-90+i*60)*Math.PI/180;return `${cx+Math.cos(a)*width/2},${cy+Math.sin(a)*height/2}`;}).join(" ");
    return `<polygon points="${points}"/>`;
  }
  const radius = shapeName === "squircle" ? width*.34 : shapeName === "badge" ? width*.18 : width*.22;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"/>`;
}

function gradientDefs(document: IconDocument) {
  return document.layers.map((layer,index) => {
    const gradient=layer.base.fill.gradient;
    const stops=gradient?.stops.map(stop=>{const c=colorWithAlpha(stop.color);return `<stop offset="${stop.position*100}%" stop-color="${c.color}" stop-opacity="${c.opacity}"/>`;}).join("") ?? "";
    const angle=(gradient?.angle ?? 0)*Math.PI/180;
    const gradientDx=Math.cos(angle)*50,gradientDy=Math.sin(angle)*50;
    const gradientMarkup=!gradient?"":gradient.kind==="radial"
      ? `<radialGradient id="g-${index}" cx="${gradient.center_x*100}%" cy="${gradient.center_y*100}%" r="${gradient.radius*100}%">${stops}</radialGradient>`
      : `<linearGradient id="g-${index}" x1="${(50-gradientDx).toFixed(2)}%" y1="${(50-gradientDy).toFixed(2)}%" x2="${(50+gradientDx).toFixed(2)}%" y2="${(50+gradientDy).toFixed(2)}%">${stops}</linearGradient>`;
    const shadow=layer.effects.shadow;
    if(!shadow.enabled)return gradientMarkup;
    const shadowColor=colorWithAlpha(shadow.color);
    const stdDeviation=Math.max(.1,shadow.blur*document.document.canvas_size*.15);
    const dx=shadow.offset_x*document.document.canvas_size;
    const dy=shadow.offset_y*document.document.canvas_size;
    const filter=`<filter id="shadow-${index}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur in="SourceAlpha" stdDeviation="${stdDeviation}" result="blur"/><feOffset in="blur" dx="${dx}" dy="${dy}" result="offset-blur"/><feFlood flood-color="${shadowColor.color}" flood-opacity="${shadow.opacity*shadowColor.opacity}" result="shadow-color"/><feComposite in="shadow-color" in2="offset-blur" operator="in" result="shadow"/><feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    return gradientMarkup+filter;
  }).join("");
}

function layerMarkup(layer: Layer,index: number,size: number) {
  if(!layer.visible||layer.opacity<=0)return "";
  const pad=layer.base.padding.amount*size,x=pad,y=pad,w=size-2*pad,h=size-2*pad;
  const gradientId=`g-${index}`,fill=layer.base.fill.gradient?`url(#${gradientId})`:colorWithAlpha(layer.base.fill.color).color;
  const fillAlpha=layer.base.fill.gradient?1:colorWithAlpha(layer.base.fill.color).opacity;
  const base=shape(layer.base.shape,safeCustomPath(layer.base.custom_path),x,y,w,h);
  const strokeColor=colorWithAlpha(layer.base.border.color);
  const dash=layer.base.border.dash_array.trim()? `stroke-dasharray="${esc(layer.base.border.dash_array)}"`:"";
  const shadowFilter=layer.effects.shadow.enabled?`filter="url(#shadow-${index})"`:"";
  const stroke=layer.base.border.width>0
    ? `stroke="${strokeColor.color}" stroke-opacity="${strokeColor.opacity}" stroke-width="${layer.base.border.width*size}" stroke-linecap="${layer.base.border.line_cap}" stroke-linejoin="${layer.base.border.line_join}" stroke-miterlimit="${Math.max(1,Math.min(20,layer.base.border.miter_limit??4))}" ${dash}`
    : "";
  const overlay=layer.overlay,box=Math.min(w,h)*overlay.scale,cx=size/2+overlay.offset_x*size,cy=size/2+overlay.offset_y*size;
  const overlayColor=colorWithAlpha(overlay.color),opacity=overlay.opacity*overlayColor.opacity;
  let top="";
  if(overlay.kind==="text"){
    const anchor=overlay.alignment==="left"?"start":overlay.alignment==="right"?"end":"middle";
    const fontSize=overlay.font_size*overlay.scale/.5;
    top=`<text x="${cx}" y="${cy+fontSize*.34}" text-anchor="${anchor}" dominant-baseline="central" font-family="${esc(overlay.font_family)}" font-size="${fontSize}" font-weight="${overlay.bold?Math.max(600,overlay.font_weight):Math.min(500,overlay.font_weight)}" font-style="${overlay.italic?"italic":"normal"}" letter-spacing="${overlay.letter_spacing}" fill="${overlayColor.color}" fill-opacity="${opacity}">${esc(overlay.text)}</text>`;
  }
  if(overlay.kind==="glyph")top=`<text x="${cx}" y="${cy+box*.3}" text-anchor="middle" dominant-baseline="central" font-size="${box*.9}" fill="${overlayColor.color}" fill-opacity="${opacity}">${esc(overlay.glyph)}</text>`;
  if(overlay.kind==="symbol"){
    const r=box*.3;
    if(overlay.symbol==="dot")top=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${overlayColor.color}" fill-opacity="${opacity}"/>`;
    else if(overlay.symbol==="sparkle")top=`<path d="M ${cx} ${cy-r} Q ${cx} ${cy} ${cx+r} ${cy} Q ${cx} ${cy} ${cx} ${cy+r} Q ${cx} ${cy} ${cx-r} ${cy} Q ${cx} ${cy} ${cx} ${cy-r} Z" fill="${overlayColor.color}" fill-opacity="${opacity}"/>`;
    else if(overlay.symbol==="plus")top=`<path d="M ${cx-r} ${cy} H ${cx+r} M ${cx} ${cy-r} V ${cy+r}" stroke="${overlayColor.color}" stroke-width="${Math.max(2,r*.25)}" stroke-linecap="round"/>`;
    else if(overlay.symbol==="cross")top=`<path d="M ${cx-r} ${cy-r} L ${cx+r} ${cy+r} M ${cx+r} ${cy-r} L ${cx-r} ${cy+r}" stroke="${overlayColor.color}" stroke-width="${Math.max(2,r*.25)}" stroke-linecap="round"/>`;
    else if(overlay.symbol==="check")top=`<path d="M ${cx-r} ${cy} l ${r*.6} ${r*.6} l ${r*1.2} -${r*1.2}" fill="none" stroke="${overlayColor.color}" stroke-width="${Math.max(2,r*.25)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    else top=`<path d="M ${cx-r} ${cy} H ${cx+r}" stroke="${overlayColor.color}" stroke-width="${Math.max(2,r*.25)}" stroke-linecap="round"/>`;
  }
  if(overlay.kind==="file"){
    const href=browserAssetImage(overlay.file_path);
    if(href) top=`<image href="${esc(href)}" x="${cx-box/2}" y="${cy-box/2}" width="${box}" height="${box}" opacity="${opacity}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const t=layer.effects.transform;
  const clip=layer.base.clip_path ? `<defs><clipPath id="clip-${index}"><path d="${esc(layer.base.clip_path)}" clip-rule="evenodd"/></clipPath></defs>` : "";
  const clipAttr=clip ? `clip-path="url(#clip-${index})"` : "";
  return `<g opacity="${layer.opacity}" transform="translate(${size/2+t.offset_x*size} ${size/2+t.offset_y*size}) rotate(${t.rotation}) scale(${t.scale}) translate(${-size/2} ${-size/2})">${clip}<g fill="${fill}" fill-rule="evenodd" fill-opacity="${fillAlpha}" ${stroke} ${shadowFilter} ${clipAttr}>${base}</g>${top}</g>`;
}

export function localPreview(document: IconDocument) {
  const size=document.document.canvas_size;
  const defs=gradientDefs(document);
  const background=document.document.background
    ? `<rect width="100%" height="100%" fill="${colorWithAlpha(document.document.background.color).color}"/>`:"";
  const content:string[]=[];
  const drawnGroups=new Set<string>();
  document.layers.forEach((layer,index)=>{
    if(!layer.group_id){content.push(layerMarkup(layer,index,size));return;}
    if(drawnGroups.has(layer.group_id))return;
    drawnGroups.add(layer.group_id);
    const group=document.groups.find(g=>g.id===layer.group_id);
    if(!group||!group.visible||group.opacity<=0)return;
    const t=group.transform;
    const transform=`translate(${size/2+t.offset_x*size} ${size/2+t.offset_y*size}) rotate(${t.rotation}) scale(${t.scale}) translate(${-size/2} ${-size/2})`;
    const children=group.layer_ids.map(id=>{
      const childIndex=document.layers.findIndex(candidate=>candidate.id===id);
      return childIndex<0?"":layerMarkup(document.layers[childIndex],childIndex,size);
    }).join("");
    content.push(`<g opacity="${group.opacity}" transform="${transform}">${children}</g>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><defs>${defs}</defs>${background}${content.join("")}</svg>`;
}