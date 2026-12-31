import {describe,expect,it} from "vitest";
import {paginateItems} from "./pagination";
describe("bounded list pagination",()=>{
  it("returns a stable slice with one-based display bounds",()=>{
    const result=paginateItems(["a","b","c","d","e"],1,2);
    expect(result.items).toEqual(["c","d"]);expect(result.start).toBe(2);expect(result.end).toBe(4);
    expect(result.pageCount).toBe(3);expect(result.total).toBe(5);
  });
  it("clamps invalid pages and bounds page sizes",()=>{
    expect(paginateItems([1,2,3],50,2).items).toEqual([3]);
    expect(paginateItems([1,2,3],-8,2).items).toEqual([1,2]);
    expect(paginateItems([1,2,3],0,900).pageSize).toBe(500);
  });
  it("handles empty and invalid input without negative ranges",()=>{
    expect(paginateItems([],4,25)).toMatchObject({items:[],page:0,pageCount:0,total:0,start:0,end:0});
    expect(paginateItems([1,2],NaN,0).items).toEqual([1]);
  });
});
