import type { SymbolEntry } from "../contracts";
const files=import.meta.glob("../../data/symbols/**/*.svg",{query:"?raw",import:"default",eager:true}) as Record<string,string>;
const images:Record<string,string>={};
export const bundledSymbols:SymbolEntry[]=Object.entries(files).map(([path,svg])=>{
  const relative=path.split("/data/symbols/")[1];
  const parts=relative.split("/");
  const name=parts[parts.length-1].replace(/\.svg$/,"").replace(/[-_]/g," ");
  const key="@symbols/"+relative;
  images[key]="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
  return {name,category:(parts[parts.length-2]??"Symbols").replace(/[-_]/g," "),path:key};
});
export function bundledImage(path:string):string|undefined {return images[path];}
