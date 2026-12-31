import { describe, expect, it } from "vitest";
import { starterDocument } from "../contracts";
import { addCanvasGuide, moveCanvasGuide, removeCanvasGuide, setCanvasGuideLocked, snapBoundsToGuides } from "./guides";

describe("document guides",()=>{
  it("creates, moves, locks and removes guides without mutating earlier snapshots",()=>{
    const original=starterDocument();
    const added=addCanvasGuide(original,"vertical",.25,()=>"guide-1");
    expect(added.guides).toEqual([{id:"guide-1",axis:"vertical",position:.25,locked:false}]);
    const moved=moveCanvasGuide(added,"guide-1",1.5);
    expect(moved.guides?.[0].position).toBe(1);
    const locked=setCanvasGuideLocked(moved,"guide-1",true);
    expect(()=>moveCanvasGuide(locked,"guide-1",.2)).toThrow(/Unlock/);
    expect(removeCanvasGuide(locked,"guide-1").guides).toEqual([]);
    expect(original.guides).toBeUndefined();
  });
  it("clamps positions and validates finite values and document capacity",()=>{
    const one=addCanvasGuide(starterDocument(),"horizontal",-2,()=>"g");
    expect(one.guides?.[0].position).toBe(0);
    expect(()=>moveCanvasGuide(one,"g",Number.NaN)).toThrow(/finite/);
    const full=structuredClone(one);full.guides=Array.from({length:100},(_,i)=>({id:String(i),axis:"horizontal" as const,position:.5,locked:false}));
    expect(()=>addCanvasGuide(full,"vertical")).toThrow(/100/);
  });
  it("snaps object edges or centers to the closest unlocked guide within a pixel threshold",()=>{
    const guides=[
      {id:"vertical",axis:"vertical" as const,position:.5,locked:false},
      {id:"locked",axis:"horizontal" as const,position:.4,locked:true},
      {id:"horizontal",axis:"horizontal" as const,position:.5,locked:false},
    ];
    const result=snapBoundsToGuides({left:20,right:40,top:20,bottom:40},guides,.29,.29,100,2);
    expect(result.snappedX).toBe(true);expect(result.snappedY).toBe(true);
    expect(result.deltaX).toBeCloseTo(.3);expect(result.deltaY).toBeCloseTo(.3);
    expect(result.guideX).toBe("vertical");expect(result.guideY).toBe("horizontal");
  });
  it("does not snap outside the zoom-adjusted threshold",()=>{
    const result=snapBoundsToGuides({left:20,right:40,top:20,bottom:40},
      [{id:"g",axis:"vertical",position:.5,locked:false}],0,0,100,2);
    expect(result.snappedX).toBe(false);
  });
});
