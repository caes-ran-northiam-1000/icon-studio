export type ColorVisionMode="normal"|"protanopia"|"deuteranopia"|"tritanopia"|"achromatopsia";
type RGB=[number,number,number];
const MATRICES:Record<Exclude<ColorVisionMode,"normal"|"achromatopsia">,number[][]>={
  protanopia:[[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]],
  deuteranopia:[[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.011820,.042940,.968881]],
  tritanopia:[[1.255528,-.076749,-.178779],[-.078411,.930809,.147602],[.004733,.691367,.303900]],
};
const clamp=(value:number)=>Math.max(0,Math.min(255,Math.round(value)));
function parseHex(value:string):{rgb:RGB;alpha:string}|null{
  const raw=value.replace(/^#/,"");
  if(/^[0-9a-f]{3}$/i.test(raw))return {rgb:[...raw].map(ch=>parseInt(ch+ch,16)) as RGB,alpha:""};
  if(/^[0-9a-f]{4}$/i.test(raw))return {rgb:[...raw.slice(0,3)].map(ch=>parseInt(ch+ch,16)) as RGB,alpha:raw[3]+raw[3]};
  if(/^[0-9a-f]{6}$/i.test(raw))return {rgb:[parseInt(raw.slice(0,2),16),parseInt(raw.slice(2,4),16),parseInt(raw.slice(4,6),16)],alpha:""};
  if(/^[0-9a-f]{8}$/i.test(raw))return {rgb:[parseInt(raw.slice(0,2),16),parseInt(raw.slice(2,4),16),parseInt(raw.slice(4,6),16)],alpha:raw.slice(6,8)};
  return null;
}
function matrixColor(rgb:RGB,matrix:number[][]):RGB{
  return [0,1,2].map(row=>clamp(matrix[row]!.reduce((sum,coefficient,column)=>sum+coefficient*rgb[column]!,0))) as RGB;
}
export function simulateColorVision(color:string,mode:ColorVisionMode):string{
  if(mode==="normal")return color;
  const parsed=parseHex(color);if(!parsed)return color;
  let next:RGB;
  if(mode==="achromatopsia"){
    const luminance=.2126*parsed.rgb[0]+.7152*parsed.rgb[1]+.0722*parsed.rgb[2];
    next=[clamp(luminance),clamp(luminance),clamp(luminance)];
  }else next=matrixColor(parsed.rgb,MATRICES[mode]);
  return "#"+next.map(value=>value.toString(16).padStart(2,"0")).join("")+parsed.alpha;
}
/** Preview-only simulation of explicit hexadecimal SVG colors. */
export function simulateSvgColorVision(svg:string,mode:ColorVisionMode):string{
  if(mode==="normal")return svg;
  return svg.replace(/#[0-9a-f]{3,8}(?![0-9a-f])/gi,match=>simulateColorVision(match,mode));
}
