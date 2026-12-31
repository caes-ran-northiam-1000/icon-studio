import clipping from "polygon-clipping";
import type { MultiPolygon, Pair, Ring } from "polygon-clipping";
import type { Layer, Transform } from "../contracts";
import { parseBezierPath } from "./path-editor";

export type BooleanOperation = "union" | "difference" | "intersection" | "xor";
const round = (n:number) => Number(n.toFixed(3));
function transformPoint([x,y]:Pair, t:Transform, size:number, inverse=false):Pair {
  const c=size/2, a=t.rotation*Math.PI/180, cos=Math.cos(a), sin=Math.sin(a);
  if(inverse) {
    const dx=x-c-t.offset_x*size, dy=y-c-t.offset_y*size;
    return [c+(dx*cos+dy*sin)/t.scale,c+(-dx*sin+dy*cos)/t.scale];
  }
  const dx=(x-c)*t.scale,dy=(y-c)*t.scale;
  return [c+t.offset_x*size+dx*cos-dy*sin,c+t.offset_y*size+dx*sin+dy*cos];
}
function close(r:Ring):Ring { return [...r,r[0]]; }
function primitive(layer:Layer,size:number):Ring[] {
  const p=layer.base.padding.amount*size, w=size-2*p, c=size/2, shape=layer.base.shape;
  const vertices=(count:number,fn:(i:number,a:number)=>Pair):Ring=>close(Array.from({length:count},(_,i)=>fn(i,-Math.PI/2+i*2*Math.PI/count)));
  if(shape==="none") return [];
  if(shape==="square") return [close([[p,p],[p+w,p],[p+w,p+w],[p,p+w]])];
  if(shape==="diamond") return [close([[c,p],[p+w,c],[c,p+w],[p,c]])];
  if(shape==="hexagon" || shape==="star" || shape==="circle" || shape==="squircle" || shape==="badge") {
    const count=shape==="hexagon"?6:shape==="star"?10:96;
    return [vertices(count,(i,a)=>{
      const cos=Math.cos(a),sin=Math.sin(a);
      const r=shape==="star" && i%2 ? w*.25 : w*.5;
      if(shape==="squircle") return [c+r*Math.sign(cos)*Math.abs(cos)**.4,c+r*Math.sign(sin)*Math.abs(sin)**.4];
      const f=shape==="badge"?(1+.06*Math.cos(12*a))/1.06:1;
      return [c+r*f*cos,c+r*f*sin];
    })];
  }
  if(shape==="rounded") {
    const r=w*.22, ring:Ring=[];
    for(const [cx,cy,start] of [[p+w-r,p+r,-Math.PI/2],[p+w-r,p+w-r,0],[p+r,p+w-r,Math.PI/2],[p+r,p+r,Math.PI]]) {
      for(let i=0;i<=12;i++){const a=start+i*Math.PI/24;ring.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}
    }
    return [close(ring)];
  }
  if(shape==="path") {
    const parts=layer.base.custom_path.match(/M[^M]*/g) ?? [];
    return parts.map(part=>{
      const simple = part.trim().match(/^M\s*[-+\d.,\s]+(?:L\s*[-+\d.,\s]+)+Z$/);
      if(simple) {
        const numbers=part.match(/[-+]?(?:\d*\.?)\d+/g)?.map(Number) ?? [];
        const ring:Ring=[];
        for(let i=0;i+1<numbers.length;i+=2) ring.push([numbers[i],numbers[i+1]]);
        if(ring.length<3) throw new Error("A closed path needs three points.");
        return close(ring);
      }
      const parsed=parseBezierPath(part.trim());
      if(!parsed?.closed) throw new Error("Boolean operations require closed paths using absolute M, L, C and Z commands.");
      const ring:Ring=[];
      const nodes=parsed.nodes;
      for(let i=0;i<nodes.length;i++){
        const a=nodes[i],b=nodes[(i+1)%nodes.length];
        for(let j=0;j<12;j++){
          const t=j/12,u=1-t;
          ring.push([u**3*a.x+3*u*u*t*a.outHandle.x+3*u*t*t*b.inHandle.x+t**3*b.x,
            u**3*a.y+3*u*u*t*a.outHandle.y+3*u*t*t*b.inHandle.y+t**3*b.y]);
        }
      }
      return close(ring);
    });
  }
  throw new Error("Unsupported shape.");
}
export function layerGeometry(layer:Layer,size:number):MultiPolygon {
  if(layer.group_id || layer.overlay.kind!=="none") throw new Error("Use ungrouped shape layers without overlays.");
  if(layer.base.clip_path) throw new Error("Remove clipping before combining this shape.");
  const rings=primitive(layer,size).map(r=>r.map(p=>transformPoint(p,layer.effects.transform,size)));
  let result:MultiPolygon=[];
  for(const ring of rings) result=result.length ? clipping.xor(result,[ring]) : clipping.union([ring]);
  return result;
}
export function combineGeometry(operation:BooleanOperation, geometries:MultiPolygon[]):MultiPolygon {
  if(geometries.length<2) throw new Error("Select at least two closed shapes.");
  const [first,...rest]=geometries;
  return clipping[operation](first,...rest);
}
export function geometryPath(geometry:MultiPolygon, map?:(p:Pair)=>Pair):string {
  return geometry.flatMap(polygon=>polygon.map(ring=>{
    const points=ring.slice(0,-1).map(p=>map?map(p):p);
    if(points.length<3) return "";
    return `M ${points.map(([x,y],i)=>`${i?"L ":""}${round(x)} ${round(y)}`).join(" ")} Z`;
  })).filter(Boolean).join(" ");
}
export function geometryInLayerSpace(geometry:MultiPolygon,layer:Layer,size:number):string {
  return geometryPath(geometry,p=>transformPoint(p,layer.effects.transform,size,true));
}
export function geometryBounds(layer:Layer,size:number) {
  const points=layerGeometry(layer,size).flat(2);
  if(!points.length) return null;
  return {left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),
    top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
}

/** Bounds for picking, marquee selection and quality checks, including parent group transforms. */
export function layerBounds(layer:Layer,groups:import("../contracts").Group[],size:number) {
  const rings=primitive(layer,size);
  if(!rings.length) return null;
  const group=layer.group_id ? groups.find(item=>item.id===layer.group_id) : undefined;
  const points=rings.flatMap(ring=>ring.map(point=>{
    const local=transformPoint(point,layer.effects.transform,size);
    return group ? transformPoint(local,group.transform,size) : local;
  }));
  if(!points.length) return null;
  return {
    left:Math.min(...points.map(p=>p[0])),
    right:Math.max(...points.map(p=>p[0])),
    top:Math.min(...points.map(p=>p[1])),
    bottom:Math.max(...points.map(p=>p[1])),
  };
}
