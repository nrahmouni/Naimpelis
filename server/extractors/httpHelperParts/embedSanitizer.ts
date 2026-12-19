import { buildHlsProxyUrl, buildTsProxyUrl } from './curlAndH2Client.ts';
import { decodeRbtvCtuSegmentUrl } from '../../services/rbtv/rbtvProtoDecoder.ts';

export const AD_DOMAIN_PATTERNS = [
  'doubleclick',
  'googlesyndication',
  'googleads',
  'adsterra',
  'popads',
  'popunder',
  'exoclick',
  'propeller',
  'onclickmega',
  'clickadu',
  'adcash',
  'hilltopads',
  'profitablecpmrate',
  'capitalhospitals',
  'llvpn',
  'xadsmart',
  'laguneelemong',
  'mbuqxdxsra',
  'acscdn',
  'aclib',
  'tagivi',
  'unfortunatelyejectinflected',
  'lahochat',
  'disable-devtool',
  'lcban',
  'chaldeedaws',
  'sewinramjets',
  'directdexchange',
  'bet365',
  '1xbet',
  'trafficjunky',
  'adnxs',
  'defrostgauntlet',
  'monetag',
  'galaksion',
  'juicyads',
  'trafficstars',
  'realsrv',
  'histats',
  'clckd',
];

export function isBlockedAdUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return AD_DOMAIN_PATTERNS.some((domain) => lower.includes(domain));
}

function getRootDomain(hostname: string): string {
  const clean = String(hostname || '').toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join('.');
}

function isAllowedSafePlayerLibraryUrl(absUrl: string): boolean {
  try {
    const u = new URL(absUrl);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();
    if (host === 'ajax.googleapis.com') {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr)\//i.test(path);
    }
    if (host === 'cdnjs.cloudflare.com') {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr|font-awesome|clappr|shaka-player|dashjs)\//i.test(
        path
      );
    }
    if (host === 'cdn.jsdelivr.net' || host === 'unpkg.com') {
      return /\/(jquery|hls\.js|video\.js|plyr|clappr|artplayer|shaka-player|dashjs)(?:@|\/)/i.test(
        path
      );
    }
    if (host === 'code.jquery.com') {
      return /^\/jquery-/i.test(path);
    }
    if (/(?:^|\.)(?:example\.com|jwplayer\.com)$/i.test(host)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function sanitizeEmbedScript(rawJs: string, _scriptUrl = ''): string {
  let code = String(rawJs || '');
  if (!code) return code;

  // 1. Neutralize VidFast / Next.js chunk sandbox check that replaces document.body with "Please Disable Sandbox"
  code = code
    .replace(
      /if\s*\(\s*!\s*([a-zA-Z_$][\w$]*)\.current\s*&&\s*\(\s*\1\.current\s*=\s*!0\s*,\s*window\.self\s*!==\s*window\.top\s*\)\s*\)/g,
      'if(false)'
    )
    .replace(
      /document\.body\.(?:innerHTML|textContent|innerText)\s*=\s*(['"`])(?:(?!\1).)*?(?:Please\s+Disable\s+Sandbox|Disable\s+Sandbox|Sandbox\s*(?:is\s+)?not\s+allowed)(?:(?!\1).)*?\1/gi,
      'void 0'
    )
    .replace(
      /(['"`])(?:(?!\1).)*?Please\s+Disable\s+Sandbox(?:(?!\1).)*?\1/gi,
      '"Stream Ready"'
    )
    .replace(/window\.frameElement\b/g, 'null')
    .replace(/\.hasAttribute\(\s*(['"`])sandbox\1\s*\)/g, '&&false')
    .replace(
      /function\s+opaqueOrigin\s*\(\s*\)\s*\{/g,
      'function opaqueOrigin(){return false;'
    )
    .replace(
      /function\s+sandboxVerdict\s*\(\s*\)\s*\{/g,
      "function sandboxVerdict(){return 'clean';"
    )
    .replace(/function\s+sandboxDeny\s*\(\s*\)\s*\{/g, 'function sandboxDeny(){return;')
    .replace(/function\s+popupsBlocked\s*\(\s*\)\s*\{/g, 'function popupsBlocked(){return false;}')
    .replace(
      /function\s+isReallySandboxed\s*\(\s*\)\s*\{/g,
      'function isReallySandboxed(){return false;}'
    )
    .replace(
      /function\s+Sandboxed\s*\(\s*\)\s*\{[\s\S]{0,120}?\}/gi,
      'function Sandboxed(){return false;}'
    );

  return code;
}

export function sanitizeEmbedHtml(rawHtml: string, baseHref: string): string {
  let html = String(rawHtml || '');

  // Determine canonical <base href>: preserve & resolve any existing <base href="..."> (e.g. /pl/ on vidsrc.buzz, / on videm.buzz)
  let resolvedBaseHref = baseHref;
  const existingBaseMatch = html.match(/<base\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (existingBaseMatch?.[1]) {
    try {
      resolvedBaseHref = new URL(existingBaseMatch[1], baseHref).href;
    } catch {
      resolvedBaseHref = baseHref;
    }
  }
  html = html.replace(/<base\b[^>]*>/gi, '');

  let baseHost = '';
  let baseRoot = '';
  try {
    baseHost = new URL(resolvedBaseHref).hostname.toLowerCase();
    baseRoot = getRootDomain(baseHost);
  } catch {
    baseHost = '';
    baseRoot = '';
  }

  // 1. Strip CSP meta tags & ad-network verification meta tags (e.g. clckd, monetag)
  html = html
    .replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
    .replace(
      /<meta[^>]+name=["']?(?:clckd|monetag|juicyads|hilltopads|push-notifications|exoclick)[^"']*["']?[^>]*>/gi,
      ''
    );

  const isEmbedHostHostname = (host: string): boolean =>
    /(^|\.)(bingetrix\.sc|vidbolt\.st|ghostflix\.st|screenfetch4\.cyou|2vcdn\.skin|vidfast\.[a-z.]+|vidlink\.pro|vidsrc\.(buzz|sh|to|me|cc|xyz|in|pm)|videm\.buzz|vidrock\.[a-z.]+|vidnest\.[a-z.]+|moviesapi\.[a-z.]+|vsembed\.[a-z.]+|2embed\.cc|streamsrcs\.2embed\.cc|goodstream\.cc)$/i.test(
      host
    );

  // 2. Enforce strict allowlist on external <script src="..."> to block rotating ad/scam domains (e.g. defrostgauntlet.com, tagivi.com)
  html = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/script>/gi,
    (full, preAttrs, src, postAttrs, tail) => {
      const rawSrc = String(src || '').trim();
      if (!rawSrc || isBlockedAdUrl(rawSrc) || /adplox|whos\.amung\.us|disable-devtool/i.test(rawSrc)) {
        return '<!-- blocked ad script -->';
      }
      try {
        const absUrl = new URL(rawSrc, resolvedBaseHref).href;
        const parsed = new URL(absUrl);
        const host = parsed.hostname.toLowerCase();
        const sameSite = Boolean(baseRoot && getRootDomain(host) === baseRoot);
        const knownPlayerHost = isEmbedHostHostname(host);
        const safePlayerCdn = isAllowedSafePlayerLibraryUrl(absUrl);

        if (!sameSite && !knownPlayerHost && !safePlayerCdn) {
          return '<!-- blocked untrusted 3p script -->';
        }

        if (
          knownPlayerHost &&
          /\/_next\/static\/chunks\/|player|embed|sandbox/i.test(parsed.pathname)
        ) {
          const proxiedSrc = `/api/embed-script?url=${encodeURIComponent(
            absUrl
          )}&referer=${encodeURIComponent(resolvedBaseHref)}`;
          const cleanedAttrs = `${preAttrs} ${postAttrs}`
            .replace(/\s+integrity\s*=\s*["'][^"']*["']/gi, '')
            .replace(/\s+crossorigin(?:\s*=\s*["'][^"']*["'])?/gi, '')
            .trim();
          return `<script ${cleanedAttrs} src="${proxiedSrc}">${tail}</script>`;
        }
      } catch {
        // leave non-URL relative script src as-is
      }
      return full;
    }
  );

  // 3. Remove small pure ad/popunder/scam-alert inline scripts, and surgically disarm sandbox detectors in any player script
  html = html.replace(/<script\b(?![^>]*\bsrc\s*=)([^>]*)>([\s\S]*?)<\/script>/gi, (_full, attrs, body) => {
    let code = String(body || '');
    const isLargePlayerScript =
      code.length > 4000 ||
      /\bvar\s+Q\s*=|Hls\b|playbtnx|iframesrc|api\.php|__next_f/i.test(code);

    if (
      !isLargePlayerScript &&
      /aclib|adcash|popunder|disabledevtool|unfortunatelyejectinflected|lahochat|lcban|tagivi|defrostgauntlet|refcheck\.php|browser\s+security|potential\s+threats|onclick\s*=\s*["']?window\.open/i.test(
        code
      )
    ) {
      return '<!-- blocked inline ad script -->';
    }

    // Disarm top-window redirect & sandbox self-blocking detectors inside player scripts
    code = sanitizeEmbedScript(code, baseHref)
      .replace(/if\s*\(\s*Sandboxed\s*\(\s*\)\s*\)\s*throw\s*[^;]+;/gi, '')
      .replace(/if\s*\(\s*SB\s*===\s*['"]sandboxed['"]\s*\)/g, 'if(false)')
      .replace(/SB\s*=\s*['"]sandboxed['"]\s*;/g, "SB='clean';")
      .replace(/if\s*\(\s*isReallySandboxed\s*\(\s*\)\s*\)/g, 'if(false)')
      .replace(/if\s*\(\s*popupsBlocked\s*\(\s*\)\s*\)/g, 'if(false)')
      .replace(/Sandbox(?: is)? not allowed/gi, 'Stream ready')
      .replace(/Remove the sandbox attribute from the iframe to play the video\.?/gi, '')
      .replace(
        /if\s*\(\s*window\s*===\s*window\.top\s*\)\s*\{[\s\S]{0,200}?window\.location\.replace\([^)]*\)\s*;?\s*\}/gi,
        ''
      );

    return `<script${attrs}>${code}</script>`;
  });

  // 4. Strip sandbox error overlay markup, adplox tracking widgets, and third-party ad iframes
  html = html
    .replace(/<div\b[^>]*id\s*=\s*["']sbxErr["'][^>]*>[\s\S]*?<\/div>\s*<\/div>/gi, '')
    .replace(/<a\b[^>]+href\s*=\s*["']https?:\/\/adplox\.com[^"']*["'][^>]*>/gi, '<a href="javascript:void(0)">')
    .replace(/<img\b[^>]+src\s*=\s*["']https?:\/\/whos\.amung\.us[^"']*["'][^>]*>/gi, '')
    .replace(
      /<iframe\b((?:[^>"']|"[^"]*"|'[^']*')*?)\s+src\s*=\s*["']([^"']+)["']((?:[^>"']|"[^"]*"|'[^']*')*?)>/gi,
      (full, pre, iframeSrc, post) => {
        const rawSrc = String(iframeSrc || '').trim();
        if (!rawSrc || rawSrc === 'about:blank') return full;
        if (isBlockedAdUrl(rawSrc)) return '<!-- blocked ad iframe -->';
        try {
          const absUrl = new URL(rawSrc, resolvedBaseHref).href;
          const parsed = new URL(absUrl);
          const host = parsed.hostname.toLowerCase();
          const sameSite = Boolean(baseRoot && getRootDomain(host) === baseRoot);
          if (!sameSite && !isEmbedHostHostname(host)) {
            return '<!-- blocked untrusted 3p iframe -->';
          }
          const proxiedUrl = `/api/embed-proxy?url=${encodeURIComponent(absUrl)}&referer=${encodeURIComponent(
            resolvedBaseHref
          )}`;
          const cleaned = `${pre} ${post}`.replace(/\bsandbox\s*=\s*["'][^"']*["']/gi, '').trim();
          return `<iframe ${cleaned} sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" src="${proxiedUrl}">`;
        } catch {
          return full;
        }
      }
    );

  // 5. Route nested embed frames (e.g. 2embed.cc -> vidsrc.buzz / videm.buzz / streamsrcs) through /api/embed-proxy
  const toProxiedNestedEmbed = (urlVal: string): string => {
    const extraRef = /videm\.buzz/i.test(urlVal)
      ? `&referer=${encodeURIComponent('https://vidsrc.buzz/')}`
      : '';
    return `/api/embed-proxy?url=${encodeURIComponent(urlVal)}${extraRef}`;
  };
  html = html
    .replace(
      /(data-src\s*=\s*["'])(https?:\/\/(?:www\.)?(?:vidsrc\.buzz|videm\.buzz|streamsrcs\.2embed\.cc|2embed\.cc|bingetrix\.sc|vidbolt\.st)\/[^"']+)(["'])/gi,
      (_m, pre, urlVal, post) => `${pre}${toProxiedNestedEmbed(urlVal)}${post}`
    )
    .replace(
      /(go\s*\(\s*['"])(https?:\/\/(?:www\.)?(?:vidsrc\.buzz|videm\.buzz|streamsrcs\.2embed\.cc|2embed\.cc|bingetrix\.sc|vidbolt\.st)\/[^'"]+)(['"]\s*\))/gi,
      (_m, pre, urlVal, post) => `${pre}${toProxiedNestedEmbed(urlVal)}${post}`
    );

  // 6. Neutralize top-frame / sandbox checks, popup hijacks, scam alerts, dynamic 3P script injection, and CORS-blocked upstream API/HLS calls
  const safeBaseLit = resolvedBaseHref.replace(/"/g, '&quot;');
  const guardScript = `<base href="${safeBaseLit}">
<style>#sbxErr,#lhb,[id*="adplox"],[class*="popunder"]{display:none!important;visibility:hidden!important;pointer-events:none!important;}</style>
<script>(function(){
  var __BASE=${JSON.stringify(resolvedBaseHref)};
  var __PAGE=${JSON.stringify(baseHref)};
  var __BASE_ORIGIN='';
  var __BASE_ROOT=${JSON.stringify(baseRoot)};
  try{__BASE_ORIGIN=new URL(__BASE).origin;}catch(e){}
  var __EMBED_HOST_RE=/(^|\\.)(bingetrix\\.sc|vidbolt\\.st|ghostflix\\.st|screenfetch4\\.cyou|2vcdn\\.skin|vidfast\\.[a-z.]+|vidlink\\.pro|vidsrc\\.(buzz|sh|to|me|cc|xyz|in|pm)|videm\\.buzz|vidrock\\.[a-z.]+|vidnest\\.[a-z.]+|moviesapi\\.[a-z.]+|vsembed\\.[a-z.]+|2embed\\.cc|streamsrcs\\.2embed\\.cc|goodstream\\.cc|relay\\.videm\\.buzz)$/i;
  function __rootDom(h){var p=String(h||'').toLowerCase().replace(/^www\\./,'').split('.').filter(Boolean);return p.length<=2?p.join('.'):p.slice(-2).join('.');}
  function __isTrustedScriptUrl(raw){
    try{
      if(!raw)return true;
      var s=String(raw).trim();
      if(!s||s.indexOf('blob:')===0||s.indexOf('data:')===0||s.indexOf('/api/')===0||s.indexOf(location.origin+'/api/')===0)return true;
      var u=new URL(s,document.baseURI||__BASE);
      var h=u.hostname.toLowerCase();
      if(h===location.hostname||(__BASE_ROOT&&__rootDom(h)===__BASE_ROOT)||__EMBED_HOST_RE.test(h))return true;
      if((h==='ajax.googleapis.com'||h==='cdnjs.cloudflare.com'||h==='cdn.jsdelivr.net'||h==='unpkg.com'||h==='code.jquery.com')&&/(jquery|hls\\.js|video\\.js|plyr|clappr|artplayer|shaka-player|dashjs)/i.test(u.pathname))return true;
      return false;
    }catch(e){return false;}
  }
  function __toRelay(raw){
    try{
      if(raw===undefined||raw===null)return raw;
      var s=String(raw);
      if(!s||s.indexOf('blob:')===0||s.indexOf('data:')===0||s.indexOf('javascript:')===0)return s;
      if(s.indexOf(location.origin+'/api/')===0||s.indexOf('/api/')===0)return s;
      var abs=new URL(s,document.baseURI||__BASE).href;
      var u=new URL(abs);
      if(u.origin===location.origin&&u.pathname.indexOf('/api/')===0)return s;
      var isEmbedHost=__EMBED_HOST_RE.test(u.hostname);
      var isApiOrStream=/(\\/api\\.php|\\/_stream\\b|\\/p\\/muh\\/|\\.m3u8(\\?|$))/i.test(u.pathname);
      if(u.origin===__BASE_ORIGIN||isEmbedHost||isApiOrStream){
        return location.origin+'/api/embed-fetch?url='+encodeURIComponent(abs)+'&referer='+encodeURIComponent(__PAGE);
      }
      return abs;
    }catch(e){return raw;}
  }
  function __toScriptRelay(raw){
    try{
      if(!raw)return raw;
      var s=String(raw);
      if(s.indexOf('blob:')===0||s.indexOf('data:')===0||s.indexOf('/api/embed-script')!==-1)return s;
      if(!__isTrustedScriptUrl(s))return 'data:application/javascript,//blocked';
      var abs=new URL(s,document.baseURI||__BASE).href;
      var u=new URL(abs);
      if((u.origin===__BASE_ORIGIN||__EMBED_HOST_RE.test(u.hostname))&&/\\/_next\\/static\\/chunks\\/|player|embed|sandbox/i.test(u.pathname)){
        return location.origin+'/api/embed-script?url='+encodeURIComponent(abs)+'&referer='+encodeURIComponent(__PAGE);
      }
      return raw;
    }catch(e){return raw;}
  }
  try{window.alert=function(){};window.confirm=function(){return false;};window.prompt=function(){return null;};if(navigator&&navigator.vibrate)navigator.vibrate=function(){return false;};}catch(e){}
  try{
    Object.defineProperty(Document.prototype,'domain',{configurable:true,get:function(){return location.hostname;},set:function(){}});
  }catch(e){}
  try{
    Object.defineProperty(document,'domain',{configurable:true,get:function(){return location.hostname;},set:function(){}});
  }catch(e){}
  try{
    var __origAppendChild=Node.prototype.appendChild;
    Node.prototype.appendChild=function(node){
      if(node&&node.tagName==='SCRIPT'&&node.src&&!__isTrustedScriptUrl(node.src)){return node;}
      return __origAppendChild.apply(this,arguments);
    };
    var __origInsertBefore=Node.prototype.insertBefore;
    Node.prototype.insertBefore=function(node,ref){
      if(node&&node.tagName==='SCRIPT'&&node.src&&!__isTrustedScriptUrl(node.src)){return node;}
      return __origInsertBefore.apply(this,arguments);
    };
  }catch(e){}
  try{
    var __origCreateEl=Document.prototype.createElement;
    Document.prototype.createElement=function(tag){
      var el=__origCreateEl.apply(this,arguments);
      try{
        var tl=String(tag||'').toLowerCase();
        if(tl==='object'){
          var __objData='';
          var __objOnLoad=null;
          var __objOnErr=null;
          Object.defineProperty(el,'onerror',{configurable:true,get:function(){return __objOnErr;},set:function(fn){__objOnErr=fn;}});
          Object.defineProperty(el,'onload',{configurable:true,get:function(){return __objOnLoad;},set:function(fn){__objOnLoad=fn;}});
          var __dataDesc=Object.getOwnPropertyDescriptor(HTMLObjectElement.prototype,'data');
          if(__dataDesc&&__dataDesc.set){
            Object.defineProperty(el,'data',{configurable:true,get:function(){return __objData||(__dataDesc.get?__dataDesc.get.call(this):'');},set:function(v){__objData=String(v||'');if(__objData.indexOf('data:application/pdf')===0){setTimeout(function(){if(typeof __objOnLoad==='function')try{__objOnLoad();}catch(e){}},20);return;}return __dataDesc.set.call(this,v);}});
          }
        }
      }catch(e){}
      return el;
    };
  }catch(e){}
  try{
    var __sd=Object.getOwnPropertyDescriptor(window.HTMLScriptElement&&window.HTMLScriptElement.prototype,'src');
    if(__sd&&__sd.set&&__sd.get){
      Object.defineProperty(window.HTMLScriptElement.prototype,'src',{
        configurable:true,
        get:function(){return __sd.get.call(this);},
        set:function(v){return __sd.set.call(this,__toScriptRelay(v));}
      });
    }
    var __origSetAttr=Element.prototype.setAttribute;
    Element.prototype.setAttribute=function(name,val){
      var n=String(name||'').toLowerCase();
      if(this.tagName==='SCRIPT'&&n==='integrity')return;
      if(this.tagName==='SCRIPT'&&n==='src')return __origSetAttr.call(this,name,__toScriptRelay(val));
      if(this.tagName==='OBJECT'&&n==='data'&&String(val||'').indexOf('data:application/pdf')===0)return;
      return __origSetAttr.apply(this,arguments);
    };
  }catch(e){}
  if(typeof window.fetch==='function'){
    var __origFetch=window.fetch.bind(window);
    window.fetch=function(input,init){
      try{
        if(typeof input==='string'||input instanceof URL){
          return __origFetch(__toRelay(String(input)),init);
        }
        if(input&&typeof input==='object'&&typeof input.url==='string'){
          var nextUrl=__toRelay(input.url);
          if(nextUrl!==input.url){
            return __origFetch(new Request(nextUrl,input),init);
          }
        }
      }catch(e){}
      return __origFetch(input,init);
    };
  }
  if(window.XMLHttpRequest&&window.XMLHttpRequest.prototype){
    var __origXhrOpen=window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open=function(method,url){
      var args=Array.prototype.slice.call(arguments);
      if(args.length>=2&&typeof args[1]==='string'){
        args[1]=__toRelay(args[1]);
      }
      return __origXhrOpen.apply(this,args);
    };
  }
  try{
    var __td=Object.getOwnPropertyDescriptor(window.HTMLTrackElement&&window.HTMLTrackElement.prototype,'src');
    if(__td&&__td.set&&__td.get){
      Object.defineProperty(window.HTMLTrackElement.prototype,'src',{
        configurable:true,
        get:function(){return __td.get.call(this);},
        set:function(v){return __td.set.call(this,__toRelay(v));}
      });
    }
  }catch(e){}
  try{Object.defineProperty(window,'open',{value:function(){return null;},writable:false,configurable:false});}catch(e){window.open=function(){return null;};}
  try{Object.defineProperty(window,'frameElement',{configurable:true,get:function(){return null;}});}catch(e){}
  try{
    var __origInnerDesc=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
    if(__origInnerDesc&&__origInnerDesc.set&&__origInnerDesc.get){
      Object.defineProperty(Element.prototype,'innerHTML',{
        configurable:true,
        get:function(){return __origInnerDesc.get.call(this);},
        set:function(v){
          var txt=String(v||'');
          if((this===document.body||this===document.documentElement)&&/Please\\s+Disable\\s+Sandbox|Sandbox\\s*(?:is\\s+)?not\\s+allowed|Remove\\s+the\\s+sandbox\\s+attribute/i.test(txt)){
            return txt;
          }
          return __origInnerDesc.set.call(this,v);
        }
      });
    }
  }catch(e){}
  try{window.Sandboxed=function(){return false;};window.isReallySandboxed=function(){return false;};window.sandboxVerdict=function(){return 'clean';};window.opaqueOrigin=function(){return false;};window.popupsBlocked=function(){return false;};}catch(e){}
  try{
    var __notifiedPlay=false;
    document.addEventListener('playing',function(){
      if(__notifiedPlay)return;
      __notifiedPlay=true;
      try{window.parent.postMessage({source:'naim-embed-proxy',event:'playing'},'*');}catch(e){}
    },true);
    document.addEventListener('loadeddata',function(){
      try{window.parent.postMessage({source:'naim-embed-proxy',event:'loadeddata'},'*');}catch(e){}
    },true);
  }catch(e){}
  document.addEventListener('click',function(ev){
    var el=ev.target;
    while(el&&el!==document){
      if(el.tagName==='A'&&el.getAttribute('target')==='_blank'){
        ev.preventDefault();ev.stopPropagation();return false;
      }
      el=el.parentElement;
    }
  },true);
})();</script>`;

  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (m) => `${m}\n${guardScript}`);
  } else {
    html = `${guardScript}\n${html}`;
  }
  return html;
}

export function unwrapRelaySegmentUrl(
  rawSegUrl: string,
  fallbackReferer: string
): { url: string; referer: string } {
  try {
    const parsed = new URL(rawSegUrl);
    const wrappedU = parsed.searchParams.get('u');
    if (wrappedU && /^https?:\/\//i.test(wrappedU)) {
      const wrappedR = parsed.searchParams.get('r');
      return {
        url: wrappedU,
        referer: wrappedR && /^https?:\/\//i.test(wrappedR) ? wrappedR : fallbackReferer,
      };
    }
    const ctuUrl = decodeRbtvCtuSegmentUrl(rawSegUrl);
    if (ctuUrl) {
      return {
        url: ctuUrl,
        referer: fallbackReferer,
      };
    }
  } catch {
    // ignore
  }
  return { url: rawSegUrl, referer: fallbackReferer };
}

export function rewriteVidsrcBuzzM3u8(
  manifestText: string,
  baseUrl: string,
  embedOrigin: string
): { rewritten: string; firstSegment?: { url: string; referer: string } } {
  const lines = String(manifestText || '').split(/\r?\n/);
  let firstSegment: { url: string; referer: string } | undefined;
  let expectingVariant = false;

  const rewrittenLines = lines.map((raw) => {
    const trimmed = raw.trim();
    if (!trimmed) return raw;
    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) {
        expectingVariant = true;
      }
      if (trimmed.includes('URI="')) {
        return raw.replace(/URI="([^"]+)"/g, (_m, uriVal) => {
          try {
            const absUri = new URL(uriVal, baseUrl).href;
            const unwrapped = unwrapRelaySegmentUrl(absUri, embedOrigin);
            if (trimmed.startsWith('#EXT-X-MEDIA') || absUri.includes('.m3u8')) {
              return `URI="${buildHlsProxyUrl(unwrapped.url, unwrapped.referer)}"`;
            }
            return `URI="${buildTsProxyUrl(unwrapped.url, unwrapped.referer)}"`;
          } catch {
            return _m;
          }
        });
      }
      return raw;
    }

    try {
      const absUrl = new URL(trimmed, baseUrl).href;
      const unwrapped = unwrapRelaySegmentUrl(absUrl, embedOrigin);
      const isPlaylist =
        expectingVariant ||
        (/\.m3u8(\?|$)/i.test(unwrapped.url) && !/relay\.videm\.buzz\/seg/i.test(absUrl));
      expectingVariant = false;
      if (isPlaylist) {
        return buildHlsProxyUrl(unwrapped.url, unwrapped.referer);
      }
      if (!firstSegment) {
        firstSegment = unwrapped;
      }
      return buildTsProxyUrl(unwrapped.url, unwrapped.referer);
    } catch {
      expectingVariant = false;
      return raw;
    }
  });

  return {
    rewritten: rewrittenLines.join('\n'),
    firstSegment,
  };
}
