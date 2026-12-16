import express from 'express';
import { handleTurboMedia, getTurboStreamSnapshot } from './routes/proxies/turboStreamProxy.ts';
import { applyProxyCorsHeaders, getOrCreateRequestId } from './routes/proxies/proxyUtils.ts';

const app = express();
app.disable('x-powered-by');
app.use('/api/turbostream/media',(_req,res,next)=>{res.setHeader('X-Riffan-Turbo-Edge','1');next();});
app.get('/health', (_req,res)=>{
  const snap=getTurboStreamSnapshot();
  res.status(snap.enabled && snap.approvedRoutes>0 ? 200 : 503).json({ok:snap.enabled && snap.approvedRoutes>0,role:'riffan-turbo-edge'});
});
app.options('/api/turbostream/media/:ticket',(req,res)=>{
  applyProxyCorsHeaders(res,getOrCreateRequestId(req));
  res.status(204).end();
});
app.get('/api/turbostream/media/:ticket',handleTurboMedia);
app.head('/api/turbostream/media/:ticket',handleTurboMedia);
app.use((_req,res)=>{res.status(404).end();});
const server=app.listen(3002,'0.0.0.0');
process.once('SIGTERM',()=>{server.close();server.closeIdleConnections();setTimeout(()=>process.exit(0),10000).unref();});
