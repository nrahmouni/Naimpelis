import crypto from 'node:crypto';
import type express from 'express';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';

type Session = { read: string; upload: string; expires: number; photo?: string };
const TTL = 5 * 60_000;
const LIMIT = 150;
const token = () => crypto.randomBytes(24).toString('hex');
export function registerSnakeSelfieRoutes(app: express.Application, getOrigin: (req: express.Request) => string) {
  const sessions = new Map<string, Session>();
  const uploads = new Map<string, Session>();
  const creates = new Map<string, {count:number; until:number}>();
  const erase = (s: Session) => { sessions.delete(s.read); uploads.delete(s.upload); delete s.photo; };
  const reap = () => { const now = Date.now(); for (const s of sessions.values()) if (s.expires <= now) erase(s); for (const [k,v] of creates) if(v.until<=now)creates.delete(k); };
  const timer = setInterval(reap, 15_000); timer.unref();
  const valid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{48}$/.test(v);
  const headers = (res: express.Response) => { res.set('Cache-Control', 'no-store, private'); res.set('Referrer-Policy', 'no-referrer'); };
  app.post('/api/games/snake-selfie/create', (req, res) => {
    headers(res); reap();
    const ip=req.ip||'unknown';let rate=creates.get(ip);if(!rate){if(creates.size>=1000)return res.status(429).json({error:'Inténtalo más tarde'});rate={count:0,until:Date.now()+60_000};creates.set(ip,rate);}if(++rate.count>8)return res.status(429).json({error:'Demasiadas solicitudes'});
    if (sessions.size >= LIMIT) return res.status(429).json({error:'Sesiones ocupadas. Inténtalo más tarde.'});
    let origin: URL; try { origin = new URL(getOrigin(req)); } catch { return res.status(400).json({error:'Origen no válido'}); }
    if (!['https:','http:'].includes(origin.protocol)) return res.status(400).json({error:'Origen no válido'});
    const s: Session = {read:token(),upload:token(),expires:Date.now()+TTL};
    const url = new URL('/games/snakeclassic/selfie.html', origin.origin); url.hash=s.upload;
    const qr = renderToStaticMarkup(React.createElement(QRCodeSVG,{value:url.href,size:256,level:'M',marginSize:4,xmlns:'http://www.w3.org/2000/svg'}));
    sessions.set(s.read,s);uploads.set(s.upload,s);
    return res.json({read:s.read,url:url.href,qr:'data:image/svg+xml;base64,'+Buffer.from(qr).toString('base64'),qrSvg:qr,expires:s.expires});
  });
  app.post('/api/games/snake-selfie/upload', (req,res) => {
    headers(res); reap();const key=req.body?.token;
    const s=valid(key)?uploads.get(key):undefined;
    if(!s||s.photo) return res.status(410).json({error:'Código caducado o utilizado'});
    const photo=req.body?.photo;
    if(typeof photo!=='string'||photo.length>125_000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))return res.status(400).json({error:'Imagen no válida'});
    const bytes=Buffer.from(photo.slice(23),'base64');
    if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.status(400).json({error:'Imagen no válida'});
    s.photo=photo;uploads.delete(s.upload);
    return res.json({ok:true});
  });
  app.post('/api/games/snake-selfie/poll',(req,res)=>{
    headers(res);reap();const key=req.body?.token;const s=valid(key)?sessions.get(key):undefined;
    if(!s)return res.status(410).json({error:'Código caducado'});
    if(!s.photo)return res.json({pending:true});
    const photo=s.photo;erase(s);return res.json({photo});
  });
  app.post('/api/games/snake-selfie/cancel',(req,res)=>{
    headers(res);const key=req.body?.token;const s=valid(key)?sessions.get(key):undefined;if(s)erase(s);
    return res.json({ok:true});
  });
}
