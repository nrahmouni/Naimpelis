/** Bounded poster-plane movement; no synthetic depth claims or image processing. */
export function posterPointerOffset(x:number,y:number,width:number,height:number){
 if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)return {x:0,y:0};
 const norm=(value:number,size:number)=>Math.max(-1,Math.min(1,2*value/size-1));
 return {x:Math.round(-norm(x,width)*8*100)/100,y:Math.round(-norm(y,height)*10*100)/100};
}
