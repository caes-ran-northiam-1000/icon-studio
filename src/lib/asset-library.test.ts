import { describe,expect,it } from "vitest";
import { filterAndSortAssets } from "./asset-library";
import type { AssetEntry } from "../contracts";
const assets:AssetEntry[]=[
 {name:"Arrow",path:"arrow.svg",kind:"svg",size_bytes:100,category:"Navigation",tags:["direction","ui"]},
 {name:"Camera",path:"camera.png",kind:"png",size_bytes:600,category:"Media",tags:["photo"]},
 {name:"House",path:"house.svg",kind:"svg",size_bytes:200,category:"Navigation",tags:["home","ui"]},
 {name:"Logo",path:"brand/logo.svg",kind:"svg",size_bytes:300,category:"Brand",tags:["identity"]},
];
describe("asset library organization",()=>{
 it("searches across names, paths, categories and tags",()=>{
  expect(filterAndSortAssets(assets,{query:"ui"}).map(a=>a.name)).toEqual(["Arrow","House"]);
  expect(filterAndSortAssets(assets,{query:"brand/"}).map(a=>a.name)).toEqual(["Logo"]);
  expect(filterAndSortAssets(assets,{query:"navigation"}).map(a=>a.name)).toEqual(["Arrow","House"]);
 });
 it("combines category and file-kind filters",()=>{
  expect(filterAndSortAssets(assets,{category:"Navigation",kind:"svg"}).map(a=>a.name)).toEqual(["Arrow","House"]);
  expect(filterAndSortAssets(assets,{category:"Navigation",kind:"png"})).toEqual([]);
 });
 it("sorts by name, size and kind with stable name tie-breaks",()=>{
  expect(filterAndSortAssets(assets,{sort:"name-desc"}).map(a=>a.name)).toEqual(["Logo","House","Camera","Arrow"]);
  expect(filterAndSortAssets(assets,{sort:"size-desc"}).map(a=>a.name)).toEqual(["Camera","Logo","House","Arrow"]);
  expect(filterAndSortAssets(assets,{sort:"kind"}).map(a=>a.name)).toEqual(["Camera","Arrow","House","Logo"]);
 });
 it("does not mutate the caller's asset array",()=>{
  const original=[...assets];
  filterAndSortAssets(assets,{sort:"size-desc"});
  expect(assets).toEqual(original);
 });
});
