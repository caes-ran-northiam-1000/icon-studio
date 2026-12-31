import { describe,expect,it } from "vitest";
import { createLayer,starterDocument } from "../contracts";
import { addReviewAnnotation,annotationTargetExists,deleteReviewAnnotation,orphanedReviewAnnotations,reattachReviewAnnotation,setReviewAnnotationResolved } from "./review-annotations";
import { localPreview } from "./preview";

describe("review annotations",()=>{
  it("adds an artboard-level comment with normalized coordinates",()=>{
    const doc=starterDocument();
    const next=addReviewAnnotation(doc,"Review the balance",null,"main",new Date("2026-12-31T01:00:00Z"),()=>"note-1");
    expect(next.annotations?.[0]).toMatchObject({
      id:"note-1",body:"Review the balance",target_artboard_id:"main",target_layer_id:null,
      x:.5,y:.5,resolved:false,
    });
    expect(doc.annotations).toBeUndefined();
  });
  it("anchors a comment to a layer and follows its stable ID",()=>{
    const doc=starterDocument();
    const layer=createLayer("Mark","circle");doc.layers.push(layer);
    const next=addReviewAnnotation(doc,"Check optical weight",layer.id);
    expect(next.annotations?.[0]?.target_layer_id).toBe(layer.id);
    expect(annotationTargetExists(next,next.annotations![0]!)).toBe(true);
  });
  it("retains comments as orphaned when their target layer is removed",()=>{
    const doc=starterDocument(),layer=createLayer("Mark","circle");doc.layers.push(layer);
    let next=addReviewAnnotation(doc,"Check this mark",layer.id);
    next.layers=next.layers.filter(item=>item.id!==layer.id);
    expect(orphanedReviewAnnotations(next).map(item=>item.body)).toEqual(["Check this mark"]);
  });
  it("reattaches orphaned comments and records resolve/reopen timestamps",()=>{
    const doc=starterDocument(),first=createLayer("Removed","circle"),second=createLayer("Replacement","star");
    doc.layers.push(first,second);
    let next=addReviewAnnotation(doc,"Review the replacement",first.id);
    next.layers=next.layers.filter(item=>item.id!==first.id);
    const reattached=reattachReviewAnnotation(next,next.annotations![0]!.id,second.id,new Date("2026-12-31T02:00:00Z"));
    expect(reattached.annotations?.[0]?.target_layer_id).toBe(second.id);
    let resolved=setReviewAnnotationResolved(reattached,reattached.annotations![0]!.id,true,new Date("2026-12-31T03:00:00Z"));
    expect(resolved.annotations?.[0]?.resolved).toBe(true);
    resolved=setReviewAnnotationResolved(resolved,resolved.annotations![0]!.id,false,new Date("2026-12-31T04:00:00Z"));
    expect(resolved.annotations?.[0]?.resolved).toBe(false);
    expect(resolved.annotations?.[0]?.updated_at).toBe("2026-12-31T04:00:00.000Z");
  });
  it("validates comment text and deletes comments explicitly",()=>{
    const doc=starterDocument();
    expect(()=>addReviewAnnotation(doc,"   ")).toThrow(/Write a comment/);
    expect(()=>addReviewAnnotation(doc,"x".repeat(1001))).toThrow(/1000/);
    const added=addReviewAnnotation(doc,"Comment");
    const removed=deleteReviewAnnotation(added,added.annotations![0]!.id);
    expect(removed.annotations).toEqual([]);
  });
  it("keeps annotations out of rendered icon artwork",()=>{
    const doc=starterDocument(),baseline=localPreview(doc);
    doc.annotations=[{id:"n",body:"not artwork",target_artboard_id:"main",target_layer_id:null,x:.5,y:.5,
      created_at:"2026-12-31T00:00:00Z",updated_at:"2026-12-31T00:00:00Z",resolved:false}];
    expect(localPreview(doc)).toBe(baseline);
  });
});

describe("deleted artboard anchors",()=>{
  it("preserves a comment if its artboard is deleted and can move it to the active board",()=>{
    const doc=starterDocument();
    doc.artboards.push({id:"board-2",name:"Second board",canvas_size:256,background:null,selected:null,layers:[],groups:[]});
    const withComment=addReviewAnnotation(doc,"Review secondary board",null,"board-2");
    const afterDelete=structuredClone(withComment);
    afterDelete.artboards=afterDelete.artboards.filter(board=>board.id!=="board-2");
    expect(orphanedReviewAnnotations(afterDelete)).toHaveLength(1);
    const repaired=reattachReviewAnnotation(afterDelete,afterDelete.annotations![0]!.id,null,new Date(),"main");
    expect(repaired.annotations?.[0]?.target_artboard_id).toBe("main");
    expect(repaired.annotations?.[0]?.target_layer_id).toBeNull();
    expect(orphanedReviewAnnotations(repaired)).toHaveLength(0);
  });
});
