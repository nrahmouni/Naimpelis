import express from 'express';
import { describe, it, expect } from 'vitest';
import { registerSnakeSelfieRoutes } from '../server/routes/snakeSelfieRoutes.ts';
describe('Snake Party ephemeral selfie',()=>{
 it('uses separate capabilities, only accepts one upload, delivers once and supports cancellation',async()=>{
  const app=express();app.use(express.json());registerSnakeSelfieRoutes(app,()=> 'https://example.com');
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>{if(server.listening)resolve();else server.once('listening',resolve);});
  const address=server.address();if(!address||typeof address==='string')throw Error('Missing port');
  const post=async(path:string,body:object={})=>fetch('http://127.0.0.1:'+address.port+'/api/games/snake-selfie/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  try{
   const created=await post('create');expect(created.ok).toBe(true);expect(created.headers.get('cache-control')).toContain('no-store');
   const session=await created.json();const upload=new URL(session.url).hash.slice(1);
   expect(upload).not.toBe(session.read);expect(session.qr).toMatch(/^data:image\/svg\+xml;base64,/);expect(session.qrSvg).toContain('xmlns="http://www.w3.org/2000/svg"');expect(session.qrSvg).toContain('<path');expect(Buffer.from(session.qr.split(',')[1],'base64').toString('utf8')).toBe(session.qrSvg);
   expect((await post('poll',{token:upload})).status).toBe(410);
   expect((await post('upload',{token:session.read,photo:'invalid'})).status).toBe(410);
   expect((await post('upload',{token:upload,photo:'invalid'})).status).toBe(400);
   const photo='data:image/jpeg;base64,'+Buffer.from([255,216,255,217]).toString('base64');
   expect((await post('upload',{token:upload,photo})).ok).toBe(true);
   expect((await post('upload',{token:upload,photo})).status).toBe(410);
   expect((await (await post('poll',{token:session.read})).json()).photo).toBe(photo);
   expect((await post('poll',{token:session.read})).status).toBe(410);
   const second=await (await post('create')).json();await post('cancel',{token:second.read});
   expect((await post('poll',{token:second.read})).status).toBe(410);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });
});
