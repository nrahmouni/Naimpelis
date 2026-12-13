function startTvForestDrive(scr) {
scr.innerHTML = '<div id="forest-drive-host" style="position:relative;width:100%;height:100%;min-height:300px;flex:1"></div>';
var forestHost=scr.querySelector('#forest-drive-host');
if (!window.RiffanTvGames || !window.RiffanTvGames.mountForestDrive) throw new Error('Forest Drive engine unavailable');
window.forestDriveHandle=window.RiffanTvGames.mountForestDrive(forestHost,{tv:true,onExit:closeTvGame});
if (!window.forestDriveHandle) throw new Error('WebGL unavailable');
tvGameKeyHandler=function(e,c){return window.forestDriveHandle && window.forestDriveHandle.key(e,c,true);};
tvGameKeyUpHandler=function(e,c){return window.forestDriveHandle && window.forestDriveHandle.key(e,c,false);};
}

window.startTvForestDrive = startTvForestDrive;
