import type express from 'express';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseTurboRoutes, isTurboHls, safeTurboPath, sealTurboTicket, openTurboTicket, rewriteTurboManifest, hasCompleteTurboMediaTimeline, TURBO_GATEWAY_ORIGIN, type TurboRoute } from '../../services/turboStreamRouting.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './proxyUtils.ts';
import { TurboRecoveryPolicy, shouldPenalizeTurboFailure } from '../../services/turboRecoveryPolicy.ts';

const MODE = process.env.TURBOSTREAM_MODE === 'on';
const EDGE = process.env.TURBOSTREAM_EDGE_ENABLED === '1';
function readPrivateRouting(): { key?: string; routes?: unknown } {
  if (!MODE) return {};
  try {
    const file = process.env.TURBOSTREAM_PRIVATE_FILE || join(process.env.DATA_DIR || '/app/data', 'turbostream-private.json');
    const info = lstatSync(file);
    if (!info.isFile() || info.size > 1_100_000 || (info.mode & 0o077) !== 0) return {};
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed as { key?: string; routes?: unknown } : {};
  } catch { return {}; }
}
const privateRouting = readPrivateRouting();
const KEY_HEX = process.env.TURBOSTREAM_TICKET_KEY || privateRouting.key || '';
const KEY = typeof KEY_HEX === 'string' && /^[a-fA-F0-9]{64}$/.test(KEY_HEX) ? Buffer.from(KEY_HEX,'hex') : null;
const routes = MODE && KEY ? parseTurboRoutes(process.env.TURBOSTREAM_ROUTES_JSON || JSON.stringify(privateRouting.routes || [])) : new Map<string,TurboRoute>();
const routesById = new Map([...routes.values()].map(route=>[route.id,route]));
const recovery = new TurboRecoveryPolicy();
const counters = { attempts:0, successes:0, initialFallbacks:0, resourceFailures:0, edgeHandoffs:0, deliveredResources:0 };
const routeDecisions = {
  hls: { disabled:0, requiresLegacy:0, excluded:0, unapproved:0, formatMismatch:0, cooling:0, approved:0 },
  binary: { disabled:0, requiresLegacy:0, excluded:0, unapproved:0, formatMismatch:0, cooling:0, approved:0 },
};
const MAX_MANIFEST = 512*1024;
const MAX_IN_FLIGHT = 24;
const ENTRY_TIMEOUT_MS = 1800;
// A shared HLS entry can be a fast synthetic master; the first child
// manifest performs origin acquisition and needs its own startup budget.
const CHILD_MANIFEST_TIMEOUT_MS = 10000;
const CHILD_MEDIA_TIMEOUT_MS = 8000;
const failureCounts = new Map<string,number>();
function recordFailure(error: unknown) {
  const known = error instanceof Error ? error.message : '';
  const reason = /^(?:Gateway HTTP [1-5][0-9]{2}|Gateway deadline|Gateway unavailable|Gateway capacity|Gateway cooling|Unsupported range|Unsupported manifest request|Unsupported master layout|Invalid HLS|Foreign HLS resource|Unsupported HLS variable|Unsupported encrypted or dynamic HLS|Unsupported URI attribute|Non-media gateway response|Unexpected compression|Invalid range response|Missing media body|Empty manifest|Oversize manifest|Not MP4|Closed)$/.test(known) ? known : 'Gateway transport failure';
  const count = (failureCounts.get(reason) || 0) + 1;
  failureCounts.set(reason,count);
  if(count===1 || count%25===0) console.warn('[TurboStream]',reason,'count',count);
}
let active = 0;

export function getTurboStreamSnapshot() {
  return { enabled:MODE && !!KEY, edgeRedirect:EDGE && MODE && !!KEY, approvedRoutes:routes.size, active, coolingRoutes:recovery.coolingCount(), ...counters, routeDecisions:{hls:{...routeDecisions.hls},binary:{...routeDecisions.binary}}, failures:Object.fromEntries(failureCounts) };
}
function isCooling(route:TurboRoute) { return recovery.isCooling(route.id); }
function publicPrefix():string {
  try {
    const url=new URL(process.env.PUBLIC_BASE_URL || '');
    return url.protocol==='https:' && !url.username && !url.password ? url.origin : '';
  }catch{return '';}
}
async function readManifest(response:Response):Promise<string> {
  const reader=response.body?.getReader();
  if(!reader)throw new Error('Empty manifest');
  const chunks:Uint8Array[]=[];let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>MAX_MANIFEST)throw new Error('Oversize manifest');
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  }finally{await reader.cancel().catch(()=>undefined);}
}
async function deliver(req:express.Request,res:express.Response,route:TurboRoute,path:string,initial:boolean):Promise<void> {
  const key=KEY;
  if(!key || safeTurboPath(path)!==path)throw new Error('Gateway unavailable');
  if(active>=MAX_IN_FLIGHT)throw new Error('Gateway capacity');
  const range=typeof req.headers.range==='string'?req.headers.range:'';
  if(range && !/^bytes=(?:\d+-\d*|-\d+)$/i.test(range))throw new Error('Unsupported range');
  const ctrl=new AbortController();
  const closed=()=>{if(!res.writableEnded)ctrl.abort();};
  res.once('close',closed);
  const budget = initial ? ENTRY_TIMEOUT_MS : (/\.m3u8(?:\?|$)/i.test(path) ? CHILD_MANIFEST_TIMEOUT_MS : CHILD_MEDIA_TIMEOUT_MS);
  let deadlineExpired=false;
  const timeout=setTimeout(()=>{deadlineExpired=true;ctrl.abort();},budget);
  timeout.unref?.();
  let upstream:Response|undefined;
  let idleTimer:ReturnType<typeof setTimeout>|undefined;
  const resetIdle=()=>{clearTimeout(idleTimer);idleTimer=setTimeout(()=>ctrl.abort(),20_000);idleTimer.unref?.();};
  active++;
  try{
    upstream=await fetch(TURBO_GATEWAY_ORIGIN+path,{
      method:req.method==='HEAD'?'HEAD':'GET',redirect:'error',signal:ctrl.signal,
      headers:{'Accept-Encoding':'identity',...(range?{Range:range}:{})}
    });
    if(!upstream.ok || (range && upstream.status!==206))throw new Error('Gateway HTTP '+upstream.status);
    const ct=(upstream.headers.get('content-type')||'').toLowerCase();
    const isManifest=ct.includes('mpegurl') || /\.m3u8(?:\?|$)/i.test(path) || (initial && isTurboHls(route));
    if(isManifest){
      if(req.method==='HEAD' || range)throw new Error('Unsupported manifest request');
      const body=await readManifest(upstream);
      const rewritten=rewriteTurboManifest(body,path,child=>publicPrefix()+'/api/turbostream/media/'+sealTurboTicket(key,route,child));
      // Validate the actual media timeline before committing the master response.
      // Tuliprox can return HTTP 200 for a synthetic master even when the
      // origin subsequently fails or emits a custom error playlist.
      if(initial && isTurboHls(route)){
        const lines=body.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
        if(lines.some(line=>line.startsWith('#EXT-X-STREAM-INF:'))){
          const variants=lines.filter(line=>!line.startsWith('#'));
          // Only the single shared variant is qualified here. Do not silently
          // strip alternate audio, subtitles or quality options.
          if(variants.length!==1 || lines.some(line=>/^#EXT-X-(?:MEDIA|I-FRAME-STREAM-INF|IMAGE-STREAM-INF):/i.test(line)))throw new Error('Unsupported master layout');
          const child=safeTurboPath(variants[0],TURBO_GATEWAY_ORIGIN+path);
          if(!child || child===path)throw new Error('Foreign HLS resource');
          clearTimeout(timeout);
          const childTimeout=setTimeout(()=>{deadlineExpired=true;ctrl.abort();},5000);
          childTimeout.unref?.();
          let childResponse:Response|undefined;
          try{
            childResponse=await fetch(TURBO_GATEWAY_ORIGIN+child,{
              redirect:'error',signal:ctrl.signal,headers:{'Accept-Encoding':'identity'}
            });
            if(!childResponse.ok)throw new Error('Gateway HTTP '+childResponse.status);
            const media=await readManifest(childResponse);
            rewriteTurboManifest(media,child,p=>p);
            if(!hasCompleteTurboMediaTimeline(media))throw new Error('Invalid HLS');
          }finally{
            clearTimeout(childTimeout);
            if(childResponse?.body && !childResponse.body.locked)await childResponse.body.cancel().catch(()=>undefined);
          }
        }else if(!hasCompleteTurboMediaTimeline(body)){
          throw new Error('Invalid HLS');
        }
      }
      if(!initial && !hasCompleteTurboMediaTimeline(body))throw new Error('Invalid HLS');
      if(ctrl.signal.aborted || res.destroyed)throw new Error('Closed');
      applyProxyCorsHeaders(res,getOrCreateRequestId(req));
      res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Content-Type','application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('X-Riffan-Media-Route','turbostream');
      res.status(200).send(rewritten);
      return;
    }
    if(!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct))throw new Error('Non-media gateway response');
    if(initial && route.kind==='vod-mp4' && !/^(?:video\/mp4|application\/octet-stream)/i.test(ct))throw new Error('Not MP4');
    const encoding=upstream.headers.get('content-encoding');
    if(encoding && encoding!=='identity')throw new Error('Unexpected compression');
    const contentRange=upstream.headers.get('content-range');
    if(upstream.status===206 && (!contentRange || !/^bytes \d+-\d+\/(?:\d+|\*)$/i.test(contentRange)))throw new Error('Invalid range response');
    if(req.method!=='HEAD' && !upstream.body)throw new Error('Missing media body');
    clearTimeout(timeout);
    if(ctrl.signal.aborted || res.destroyed)throw new Error('Closed');
    applyProxyCorsHeaders(res,getOrCreateRequestId(req));
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Type',ct);
    res.setHeader('X-Riffan-Media-Route','turbostream');
    for(const header of ['content-length','content-range','accept-ranges']){
      const value=upstream.headers.get(header);
      if(value)res.setHeader(header,value);
    }
    res.status(upstream.status);
    if(req.method==='HEAD'){res.end();return;}
    res.flushHeaders();
    resetIdle();
    const watchdog=new Transform({transform(chunk,_encoding,callback){resetIdle();callback(null,chunk);}});
    await pipeline(Readable.fromWeb(upstream.body! as Parameters<typeof Readable.fromWeb>[0]),watchdog,res,{signal:ctrl.signal});
  }catch(error){
    if(deadlineExpired)throw new Error('Gateway deadline');
    throw error;
  }finally{
    clearTimeout(timeout);
    clearTimeout(idleTimer);
    res.off('close',closed);
    if(upstream?.body && !upstream.body.locked)await upstream.body.cancel().catch(()=>undefined);
    active--;
  }
}

/** Keep all legacy handling intact unless the exact source is explicitly provisioned. */
export async function tryTurboStream(req:express.Request,res:express.Response,sourceUrl:string,format:'hls'|'binary',requiresLegacy:boolean):Promise<boolean>{
  // Count fixed, non-identifying decision categories only. No URLs, hosts,
  // query values, credentials or per-viewer identifiers are retained.
  const decisions=routeDecisions[format];
  if(req.method!=='GET' || req.query.probe==='1' || req.headers['x-riffan-probe']==='1' ||
     req.query.raw_dvb==='1' || req.query.turbo_bypass==='1' || req.query.bypass_cooldown==='1' || req.query.channelId || res.destroyed){decisions.excluded++;return false;}
  if(!MODE || !KEY){decisions.disabled++;return false;}
  if(requiresLegacy){decisions.requiresLegacy++;return false;}
  const route=routes.get(sourceUrl);
  if(!route){decisions.unapproved++;return false;}
  if(isTurboHls(route)!==(format==='hls')){decisions.formatMismatch++;return false;}
  if(isCooling(route)){decisions.cooling++;return false;}
  decisions.approved++;
  counters.attempts++;
  if(EDGE && KEY) {
    counters.edgeHandoffs++;
    // Start the HLS lease on the same worker that will request its children.
    // Splitting the master and media playlist between Docker clients can break upstream session admission.
    applyProxyCorsHeaders(res,getOrCreateRequestId(req));
    res.setHeader('Cache-Control','private, no-store');
    res.redirect(307, publicPrefix()+'/api/turbostream/media/'+sealTurboTicket(KEY,route,route.gatewayPath,Date.now(),true));
    return true;
  }
  try{
    await deliver(req,res,route,route.gatewayPath,true);
    recovery.recover(route.id);
    counters.successes++;
    return true;
  }catch(error){
    if(!res.destroyed && !req.aborted){
      recordFailure(error);
      if(shouldPenalizeTurboFailure(error,false)) recovery.fail(route.id);
      counters.initialFallbacks++;
    }
    if(res.headersSent || res.destroyed){if(!res.destroyed)res.destroy();return true;}
    return false;
  }
}
export async function handleTurboMedia(req:express.Request,res:express.Response):Promise<void>{
  const ticket=KEY?openTurboTicket(KEY,String(req.params.ticket||'')):null;
  const route=ticket?routesById.get(ticket.id):undefined;
  if(!ticket || !route || (ticket.initial && ticket.path!==route.gatewayPath)){res.status(404).end();return;}
  try{
    if(ticket.initial && isCooling(route))throw new Error('Gateway cooling');
    await deliver(req,res,route,ticket.path,Boolean(ticket.initial));
    counters.deliveredResources++;
    if(ticket.initial){recovery.recover(route.id);counters.successes++;}
  }
  catch(error){
    if(!res.destroyed && !req.aborted){
      recordFailure(error);
      if(shouldPenalizeTurboFailure(error,false)) recovery.fail(route.id);
      counters.resourceFailures++;
    }
    if(res.headersSent || res.destroyed){if(!res.destroyed)res.destroy();return;}
    if(ticket.initial) {
      counters.initialFallbacks++;
      applyProxyCorsHeaders(res,getOrCreateRequestId(req));
      res.setHeader('Cache-Control','private, no-store');
      const params = new URLSearchParams({url:route.sourceUrl,turbo_bypass:'1'});
      const legacyPath = isTurboHls(route) ? '/api/hls-proxy' : '/api/ts-proxy/'+(route.kind==='vod-mp4'?'segment.m4s':'segment.ts');
      res.redirect(307,publicPrefix()+legacyPath+'?'+params.toString());
      return;
    }
    res.status(502).end();
  }
}
