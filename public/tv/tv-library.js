/* Receiver-only library: guest storage and authenticated same-origin user sync.
   No account tokens or passwords are persisted by this module. */
var tvLibrary = { checked:false, loading:false, user:null, watchlist:[], history:[], error:'', seq:0, busy:false };
var tvHistoryActive = null;
var tvGuestLibraryKey = 'riffan_tv_guest_library_v1';
function tvLibraryKey(item, history) {
  var series = item.mediaType === 'tv';
  var prefix = series ? (history ? 'tv' : 'series') : 'movie';
  var identity = Number(item.tmdbId) > 0 ? String(Number(item.tmdbId)) : String(item.id || item.title || 'item').replace(/^(?:(?:movie|series|tv|es-movie|bingetrix-movie)-)+/i,'');
  if (history && series && Number(item.tmdbId)>0) identity += '-'+(item.season||1)+'-'+(item.episode||1);
  return (prefix+'-'+identity).replace(/[^a-zA-Z0-9_-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,80) || 'item-1';
}
function tvLibraryGuestRead() {
  var data = {};
  try { data = JSON.parse(localStorage.getItem(tvGuestLibraryKey)||'{}') || {}; } catch(e) {}
  return {watchlist:Array.isArray(data.watchlist)?data.watchlist:[],history:Array.isArray(data.history)?data.history:[]};
}
function tvLibraryGuestSave() {
  try { localStorage.setItem(tvGuestLibraryKey,JSON.stringify({watchlist:tvLibrary.watchlist,history:tvLibrary.history})); }
  catch(e) { tvLibrary.error = tvLivingCopy('No se pudo guardar en este dispositivo.','No s’ha pogut desar en aquest dispositiu.','Could not save on this device.'); }
}
function tvLibraryRedraw() {
  if(activeScreen!=='hub' || document.getElementById('tv-movie-details') || seriesModal.style.display==='block') return;
  if(activeHubTab==='library') renderHubContent();
  else if(activeHubTab==='home') {
    var resume=document.getElementById('tv-home-resume');
    if(resume && !resume.contains(document.activeElement)){resume.innerHTML='';tvAppendContinueWatching(resume);if(typeof invalidateTvFocusCache==='function')invalidateTvFocusCache();}
  }
}
function tvLibraryRefresh(callback) {
  if(tvLibrary.loading || tvLibrary.busy) return;
  var seq=++tvLibrary.seq; tvLibrary.loading=true; tvLibrary.error='';
  xhrJson('GET','/api/auth/me',null,function(err,data){
    if(seq!==tvLibrary.seq)return;
    tvLibrary.checked=true;
    if(err || !data || !data.ok) {
      tvLibrary.loading=false;tvLibrary.user=null;tvLibrary.checked=false;
      tvLibrary.watchlist=[];tvLibrary.history=[];
      tvLibrary.error=tvLivingCopy('No se pudo comprobar la sesión.','No s’ha pogut comprovar la sessió.','Could not check session.');
      tvLibraryRedraw();if(callback)callback();return;
    }
    if(!data.authenticated || !data.user) {
      tvLibrary.user=null;var guest=tvLibraryGuestRead();
      tvLibrary.watchlist=guest.watchlist;tvLibrary.history=guest.history;tvLibrary.loading=false;
      tvLibraryRedraw();if(callback)callback();return;
    }
    tvLibrary.user=data.user;tvLibrary.watchlist=[];tvLibrary.history=[];
    xhrJson('GET','/api/user/sync',null,function(syncErr,sync){
      if(seq!==tvLibrary.seq)return;
      tvLibrary.loading=false;
      if(!syncErr && sync && sync.ok && sync.data){
        tvLibrary.watchlist=Array.isArray(sync.data.watchlist)?sync.data.watchlist:[];
        tvLibrary.history=Array.isArray(sync.data.watchHistory)?sync.data.watchHistory:[];
      }else tvLibrary.error=tvLivingCopy('No se pudo sincronizar la biblioteca.','No s’ha pogut sincronitzar la biblioteca.','Could not sync your library.');
      tvLibraryRedraw();if(callback)callback();
    });
  });
}
function tvLibraryFavorite(item) {
  var key=tvLibraryKey(item,false);
  for(var i=0;i<tvLibrary.watchlist.length;i++) if(tvLibraryKey(tvLibrary.watchlist[i],false)===key)return tvLibrary.watchlist[i];
  return null;
}
function tvFavoriteButton(item) {
  var button=tvLivingButton('',function(){
    if(!tvLibrary.checked || tvLibrary.loading || tvLibrary.busy)return;
    var old=tvLibraryFavorite(item);
    var payload={};
    Object.keys(item).forEach(function(k){if(k.charAt(0)!=='_')payload[k]=item[k];});
    payload.favId=tvLibraryKey(item,false);payload.id=item.id||payload.favId;
    var saved=tvLibrary.watchlist.filter(function(x){return tvLibraryKey(x,false)!==payload.favId;});
    if(!old)saved.unshift(payload);
    function done(){tvLibrary.watchlist=saved.slice(0,150);update();}
    if(!tvLibrary.user){done();tvLibraryGuestSave();return;}
    tvLibrary.busy=true;button.disabled=true;
    xhrJson(old?'DELETE':'PUT',old?'/api/user/favorites/'+encodeURIComponent(old.favId||payload.favId):'/api/user/favorites/catalog',old?null:payload,function(err,data){
      tvLibrary.busy=false;button.disabled=false;
      if(!err&&data&&data.ok)done();
      else showToast(tvLivingCopy('No se guardó el cambio.','No s’ha desat el canvi.','Change was not saved.'));
    });
  },'tv-btn tv-library-favorite');
  function update(){
    var saved=!!tvLibraryFavorite(item);
    button.textContent=saved?tvLivingCopy('✓ En mi lista','✓ A la meva llista','✓ In my list'):tvLivingCopy('+ Mi lista','+ La meva llista','+ My list');
    button.setAttribute('aria-pressed',saved?'true':'false');button.disabled=!tvLibrary.checked||tvLibrary.loading;
  }
  update();
  if(!tvLibrary.checked&&!tvLibrary.loading)tvLibraryRefresh(update);
  else if(tvLibrary.loading){var timer=setInterval(function(){if(!document.body.contains(button)){clearInterval(timer);return;}if(!tvLibrary.loading){clearInterval(timer);update();}},250);}
  return button;
}
function tvAttachSeriesFavorite(item,after){
  var old=document.getElementById('tv-series-favorite');if(old&&old.parentNode)old.parentNode.removeChild(old);
  var button=tvFavoriteButton(item);button.id='tv-series-favorite';after.parentNode.insertBefore(button,after.nextSibling);
}
function tvMakeHistory(item,lang,ep){
  var data={};
  ['id','tmdbId','title','year','poster','backdrop','movidyUrl','gnulaUrl','vestUrl','bingetrixUrl','directPlaybackUrl','originalTitle'].forEach(function(k){if(item[k]!==undefined)data[k]=item[k];});
  data.mediaType=ep?'tv':(item.mediaType==='tv'?'tv':'movie');data.preferLang=lang||'ES';
  if(ep){data.season=ep.seasonNumber;data.episode=ep.episodeNumber;data.episodeTitle=ep.title||'';}
  data.id=tvLibraryKey(data,true);return data;
}
function tvHistoryResume(sec,duration){
  sec=Number(sec)||0;duration=Number(duration)||0;
  return duration>120&&sec/duration>=0.96?0:Math.max(0,Math.floor(sec));
}
function tvBeginHistory(item,resume){
  tvHistoryActive={item:item,account:tvLibrary.user&&tvLibrary.user.uid||null,lastWrite:0,started:false,initial:Number(resume)||0};
}
function tvWriteHistory(force){
  var h=tvHistoryActive;
  if(!h||!h.started||!videoEl||!isLocalPlayback||activeLiveChannel||currentIsLive)return;
  var sec=Number(videoEl.currentTime),dur=Number(videoEl.duration);
  if(!isFinite(sec)||!isFinite(dur)||dur<=0||sec<5||(!force&&Date.now()-h.lastWrite<30000))return;
  if(!tvLibrary.checked||tvLibrary.loading||(tvLibrary.user&&tvLibrary.user.uid||null)!==h.account)return;
  if(h.initial>5&&sec<h.initial-5)return;
  h.lastWrite=Date.now();h.initial=0;
  var record={};Object.keys(h.item).forEach(function(k){record[k]=h.item[k];});record.resumeTimeSec=tvHistoryResume(sec,dur);record.durationSec=Math.floor(dur);record.watchedAt=Date.now();
  tvLibrary.history=[record].concat(tvLibrary.history.filter(function(x){return x.id!==record.id;})).slice(0,80);
  if(!h.account)tvLibraryGuestSave();
  else xhrJson('PUT','/api/user/watch-history',record,function(err,data){if(err||!data||!data.ok)tvLibrary.error=tvLivingCopy('Progreso sin sincronizar.','Progrés sense sincronitzar.','Progress not synced.');});
}
function tvFinishHistory(){tvWriteHistory(true);tvHistoryActive=null;}
function tvResumeHistoryItem(item){
  unlockAudio();
  var resume=tvHistoryResume(item.resumeTimeSec,item.durationSec);
  if(item.mediaType!=='tv'){playMovieOnTv(item,item.preferLang,resume);return;}
  if(!item.tmdbId||!item.season||!item.episode){openSeriesModalOnTv(item);return;}
  var values={mediaType:'tv',tmdbId:item.tmdbId,season:item.season,episode:item.episode,title:item.title,episodeTitle:item.episodeTitle||'',preferLang:item.preferLang||'ES'};
  ['movidyUrl','gnulaUrl','vestUrl','year','originalTitle'].forEach(function(k){if(item[k])values[k==='originalTitle'?'origTitle':k]=item[k];});
  var query=Object.keys(values).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(String(values[k]));}).join('&');
  playLocalStream(item.title,item.episodeTitle||'',query,item,resume);
}
function tvAppendContinueWatching(parent){
  if(!tvLibrary.checked||tvLibrary.loading)return;
  var items=tvLibrary.history.filter(function(x){return tvHistoryResume(x.resumeTimeSec,x.durationSec)>5;}).map(function(x){var y={};Object.keys(x).forEach(function(k){y[k]=x[k];});y._tvResume=true;return y;});
  appendSection(parent,tvLivingCopy('Seguir viendo','Continua mirant','Continue watching'),'',items,'media',false);
}
function renderTvLibraryInto(parent){
  parent.appendChild(tvLivingEl('h1','tv-music-title',tvT('tabLibrary')));
  if(!tvLibrary.checked&&!tvLibrary.loading&&!tvLibrary.error)tvLibraryRefresh();
  if(tvLibrary.loading){parent.appendChild(tvLivingEl('p','tv-empty-state',tvLivingCopy('Cargando biblioteca…','Carregant biblioteca…','Loading library…')));return;}
  var status=tvLivingEl('p','tv-living-meta',tvLibrary.user?tvLivingCopy('Biblioteca de tu cuenta','Biblioteca del teu compte','Your account library'):tvLivingCopy('Invitado · datos guardados solo en este televisor','Convidat · dades només en aquest televisor','Guest · data on this TV only'));
  parent.appendChild(status);
  if(tvLibrary.error)parent.appendChild(tvLivingEl('p','tv-empty-state',tvLibrary.error));
  var actions=tvLivingEl('div','tv-living-actions');
  actions.appendChild(tvLivingButton(tvLivingCopy('Actualizar','Actualitzar','Refresh'),function(){tvLibraryRefresh();tvLibraryRedraw();}));
  if(tvLibrary.user){
    actions.appendChild(tvLivingButton(tvLivingCopy('Cerrar sesión','Tancar sessió','Sign out'),function(){
      if(tvLibrary.busy)return;tvLibrary.busy=true;
      xhrJson('POST','/api/auth/logout',{},function(err,data){
        tvLibrary.busy=false;
        if(!err&&data&&data.ok){tvLibrary.checked=false;tvLibrary.user=null;tvLibrary.watchlist=[];tvLibrary.history=[];tvLibraryRefresh();tvLibraryRedraw();}
        else showToast(tvLivingCopy('No se cerró la sesión.','No s’ha tancat la sessió.','Sign out failed.'));
      });
    }));
  }
  parent.appendChild(actions);
  if(!tvLibrary.user&&tvLibrary.checked&&location.protocol==='https:'){
    var form=tvLivingEl('form','tv-library-login');
    var email=tvLivingEl('input','tv-search-input');email.type='email';email.placeholder='Email';email.autocomplete='username';email.required=true;email.setAttribute('aria-label','Email');
    var password=tvLivingEl('input','tv-search-input');password.type='password';password.placeholder=tvLivingCopy('Contraseña','Contrasenya','Password');password.autocomplete='current-password';password.required=true;password.setAttribute('aria-label',password.placeholder);
    var login=tvLivingButton(tvLivingCopy('Iniciar sesión','Iniciar sessió','Sign in'),null,'tv-btn-primary');login.type='submit';
    form.appendChild(email);form.appendChild(password);form.appendChild(login);
    form.onsubmit=function(e){e.preventDefault();if(!email.value||!password.value||tvLibrary.busy)return false;tvLibrary.busy=true;login.disabled=true;
      var credentials={email:email.value,password:password.value};password.value='';
      xhrJson('POST','/api/auth/login',credentials,function(err,data){tvLibrary.busy=false;login.disabled=false;
        if(!err&&data&&data.ok){tvLibrary.checked=false;tvLibraryRefresh();tvLibraryRedraw();}
        else showToast(tvLivingCopy('No se pudo iniciar sesión.','No s’ha pogut iniciar sessió.','Sign in failed.'));
      });credentials.password='';return false;};
    parent.appendChild(form);
  }
  tvAppendContinueWatching(parent);
  appendSection(parent,tvLivingCopy('Guardados','Desats','Saved'),'',tvLibrary.watchlist,'media',true);
  if(!tvLibrary.watchlist.length&&!tvLibrary.history.length)parent.appendChild(tvLivingEl('p','tv-empty-state',tvLivingCopy('Añade películas o series a tu lista.','Afegeix pel·lícules o sèries a la llista.','Save movies or series to your list.')));
}
function installTvLibrary(){
  if(!videoEl)return;
  videoEl.addEventListener('playing',function(){if(tvHistoryActive)tvHistoryActive.started=true;});
  videoEl.addEventListener('timeupdate',function(){tvWriteHistory(false);});
  videoEl.addEventListener('pause',function(){tvWriteHistory(true);});
  videoEl.addEventListener('ended',function(){tvWriteHistory(true);});
  window.addEventListener('pagehide',function(){tvWriteHistory(true);});
  tvLibraryRefresh();
}
if(typeof window!=='undefined'&&typeof videoEl!=='undefined')installTvLibrary();
