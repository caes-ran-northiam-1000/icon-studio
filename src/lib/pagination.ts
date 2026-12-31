export interface PageResult<T>{
  items:T[];
  page:number;
  pageSize:number;
  total:number;
  pageCount:number;
  start:number;
  end:number;
}
export function paginateItems<T>(items:T[],page:number,pageSize:number):PageResult<T>{
  const safeSize=Number.isInteger(pageSize)?Math.max(1,Math.min(500,pageSize)):50;
  const pageCount=Math.ceil(items.length/safeSize);
  const safePage=pageCount===0?0:Math.max(0,Math.min(pageCount-1,Number.isFinite(page)?Math.floor(page):0));
  const start=pageCount===0?0:safePage*safeSize;
  const end=Math.min(items.length,start+safeSize);
  return {items:items.slice(start,end),page:safePage,pageSize:safeSize,total:items.length,pageCount,start,end};
}
