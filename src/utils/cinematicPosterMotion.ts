/** Bounded poster-plane movement; no synthetic depth claims or image processing. */
export function posterPointerOffset(x:number,y:number,width:number,height:number){
 if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)return {x:0,y:0};
 const norm=(value:number,size:number)=>Math.max(-1,Math.min(1,2*value/size-1));
 const round=(v:number)=>Math.round(v*100)/100||0;
 return {x:round(-norm(x,width)*Math.min(8,width*.03)),y:round(-norm(y,height)*Math.min(10,height*.03))};
}
