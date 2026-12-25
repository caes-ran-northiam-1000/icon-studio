import type { IconDocument, Layer } from "../contracts";

const ENTITIES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
};
const esc = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

function shape(shapeName: string, x: number, y: number, width: number, height: number) {
  const cx = x + width / 2;
  const cy = y + height / 2;
  if (shapeName === "none") return "";
  if (shapeName === "circle") return `<ellipse cx="${cx}" cy="${cy}" rx="${width/2}" ry="${height/2}"/>`;
  if (shapeName === "square") return `<rect x="${x}" y="${y}" width="${width}" height="${height}"/>`;
  if (shapeName === "diamond") return `<path d="M ${cx} ${y} L ${x+width} ${cy} L ${cx} ${y+height} L ${x} ${cy} Z"/>`;
  if (shapeName === "star") {
    const points = Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?.25:.5;return `${cx+Math.cos(a)*width*r},${cy+Math.sin(a)*height*r}`;}).join(" ");
    return `<polygon points="${points}"/>`;
  }
  if (shapeName === "hexagon") return `<polygon points="${cx},${y} ${x+width},${y+height*.25} ${x+width},${y+height*.75} ${cx},${y+height} ${x},${y+height*.75} ${x},${y+height*.25}"/>`;
  const radius = shapeName === "squircle" ? width*.34 : width*.22;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"/>`;
}

function layerMarkup(layer: Layer,index: number,size: number) {
  if(!layer.visible||layer.opacity<=0)return "";
  const pad=layer.base.padding.amount*size,x=pad,y=pad,w=size-2*pad,h=size-2*pad;
  const gradientId=`g-${index}`,fill=layer.base.fill.gradient?`url(#${gradientId})`:layer.base.fill.color;
  const base=shape(layer.base.shape,x,y,w,h);
  const stroke=layer.base.border.width>0?`stroke="${esc(layer.base.border.color)}" stroke-width="${layer.base.border.width*size}"`:"";
  const overlay=layer.overlay,box=Math.min(w,h)*overlay.scale,cx=size/2+overlay.offset_x*size,cy=size/2+overlay.offset_y*size;
  let top="";
  if(overlay.kind==="text")top=`<text x="${cx}" y="${cy+box*.3}" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-size="${box*.8}" font-weight="700" fill="${esc(overlay.color)}">${esc(overlay.text)}</text>`;
  if(overlay.kind==="glyph")top=`<text x="${cx}" y="${cy+box*.3}" text-anchor="middle" dominant-baseline="central" font-size="${box*.9}" fill="${esc(overlay.color)}">${esc(overlay.glyph)}</text>`;
  if(overlay.kind==="symbol"){
    const r=box*.3;
    top=overlay.symbol==="dot"?`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${esc(overlay.color)}"/>`:
      `<path d="M ${cx-r} ${cy} L ${cx+r} ${cy}" stroke="${esc(overlay.color)}" stroke-width="${Math.max(2,r*.25)}" stroke-linecap="round"/>`;
  }
  const t=layer.effects.transform;
  return `<g opacity="${layer.opacity}" transform="translate(${size/2+t.offset_x*size} ${size/2+t.offset_y*size}) rotate(${t.rotation}) scale(${t.scale}) translate(${-size/2} ${-size/2})"><g fill="${fill}" ${stroke}>${base}</g>${top}</g>`;
}

export function localPreview(document: IconDocument) {
  const size=document.document.canvas_size;
  const defs=document.layers.map((layer,index)=>layer.base.fill.gradient?
    `<linearGradient id="g-${index}" gradientTransform="rotate(${layer.base.fill.gradient.angle})">${layer.base.fill.gradient.stops.map(stop=>`<stop offset="${stop.position*100}%" stop-color="${esc(stop.color)}"/>`).join("")}</linearGradient>`:"").join("");
  const background=document.document.background?.color?`<rect width="100%" height="100%" fill="${esc(document.document.background.color)}"/>`:"";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><defs>${defs}</defs>${background}${document.layers.map((layer,index)=>layerMarkup(layer,index,size)).join("")}</svg>`;
}