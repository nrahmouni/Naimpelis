/** Global budget for speculative work; playback requests never wait on this queue. */
export class BoundedWarmupQueue {
  private active=0;
  private pending:{createdAt:number;start:()=>void;drop:()=>void}[]=[];
  constructor(private readonly capacity=3,private readonly maxPending=12,private readonly maxAgeMs=2500,private readonly now=Date.now){}
  get stats(){return {active:this.active,pending:this.pending.length};}
  submit<T>(task:()=>Promise<T>):Promise<T|null>{
    return new Promise<T|null>((resolve,reject)=>{
      const job={
        createdAt:this.now(),
        start:()=>{
          this.active++;
          void Promise.resolve().then(task).then(resolve,reject).finally(()=>{this.active--;this.drain();});
        },
        drop:()=>resolve(null),
      };
      this.drain();
      if(this.active<this.capacity)job.start();
      else if(this.pending.length<this.maxPending)this.pending.push(job);
      else job.drop();
    });
  }
  private drain(){
    while(this.pending.length){
      const job=this.pending[0];
      if(this.now()-job.createdAt>=this.maxAgeMs){this.pending.shift();job.drop();continue;}
      if(this.active>=this.capacity)return;
      this.pending.shift();job.start();
    }
  }
}
