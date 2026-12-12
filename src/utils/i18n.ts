import type { AppLanguage } from '../types';
import { lookupRifTranslation } from './rifTranslations';
import { lookupZhTranslation } from './zhTranslations';

export interface LocalizedStrings {
  es: string;
  ca: string;
  en: string;
  zh?: string;
  rif?: string;
}

export function pickLang(lang: AppLanguage | string, map: LocalizedStrings): string {
  if (lang === 'ca') return map.ca;
  if (lang === 'en') return map.en;
  if (lang === 'zh') {
    if (map.zh) return map.zh;
    return lookupZhTranslation(map.en, map.es) ?? map.en;
  }
  if (lang === 'rif') {
    if (map.rif) return map.rif;
    return lookupRifTranslation(map.en, map.es) ?? map.es;
  }
  return map.es;
}

export function formatRoomTitle(lang: AppLanguage, ownerName: string): string {
  const clean = (ownerName || '').trim() || 'Riffan';
  return pickLang(lang, {
    es: `Sala de ${clean}`,
    ca: `Sala de ${clean}`,
    en: `${clean}'s Room`,
    zh: `${clean}的放映室`,
    rif: `Taxxamt n ${clean}`,
  });
}

export interface UiCopyDictionary {
  addToQueue: string;
  audioTrackEmbedded: string;
  audioTrackLabel: string;
  chatPlaceholder: string;
  closeModal: string;
  copied: string;
  extractingSub: string;
  extractingTitle: string;
  hostLabel: string;
  invite: string;
  leaveRoom: string;
  liveNow: string;
  modLabel: string;
  openCloudBtn: string;
  openWebBtn: string;
  participants: string;
  playNativeBtn: string;
  qualityAuto: string;
  qualityLabel: string;
  standbySub: string;
  standbyTitle: string;
  switchNativeHd: string;
  tabChat: string;
  tabMovies: string;
  tabRoom: string;
  tabSeries: string;
  tabSports: string;
  tabTdt: string;
  you: string;
}

const ES_COPY: UiCopyDictionary = {
  addToQueue: 'A la cola',
  audioTrackEmbedded: 'Audio integrado',
  audioTrackLabel: 'Pista de audio',
  chatPlaceholder: 'Escribe un mensaje a la sala...',
  closeModal: 'Cerrar',
  copied: 'Copiado',
  extractingSub: 'Sincronizando señal directa en alta definición...',
  extractingTitle: 'Conectando señal…',
  hostLabel: 'Anfitrión',
  invite: 'Invitar',
  leaveRoom: 'Salir',
  liveNow: 'EN DIRECTO',
  modLabel: 'Co-anfitrión',
  openCloudBtn: 'Abrir Cloud',
  openWebBtn: 'Abrir web',
  participants: 'En la sala',
  playNativeBtn: 'Ver ahora',
  qualityAuto: 'Auto',
  qualityLabel: 'Calidad de vídeo',
  standbySub: 'Elige una película, serie, partido o canal en directo para empezar.',
  standbyTitle: 'Sala lista para proyectar',
  switchNativeHd: 'Cambiar a HD nativo',
  tabChat: 'Chat',
  tabMovies: 'Películas',
  tabRoom: 'Sala',
  tabSeries: 'Series',
  tabSports: 'Fútbol',
  tabTdt: 'TV',
  you: 'Tú',
};

const CA_COPY: UiCopyDictionary = {
  addToQueue: 'A la cua',
  audioTrackEmbedded: 'Àudio integrat',
  audioTrackLabel: 'Pista d’àudio',
  chatPlaceholder: 'Escriu un missatge a la sala...',
  closeModal: 'Tancar',
  copied: 'Copiat',
  extractingSub: 'Sincronitzant senyal directe en alta definició...',
  extractingTitle: 'Connectant senyal…',
  hostLabel: 'Amfitrió',
  invite: 'Convidar',
  leaveRoom: 'Sortir',
  liveNow: 'EN DIRECTE',
  modLabel: 'Co-amfitrió',
  openCloudBtn: 'Obrir Cloud',
  openWebBtn: 'Obrir web',
  participants: 'A la sala',
  playNativeBtn: 'Veure ara',
  qualityAuto: 'Auto',
  qualityLabel: 'Qualitat de vídeo',
  standbySub: 'Tria una pel·lícula, sèrie, partit o canal en directe per començar.',
  standbyTitle: 'Sala llesta per projectar',
  switchNativeHd: 'Canviar a HD nadiu',
  tabChat: 'Xat',
  tabMovies: 'Pel·lícules',
  tabRoom: 'Sala',
  tabSeries: 'Sèries',
  tabSports: 'Futbol',
  tabTdt: 'TV',
  you: 'Tu',
};

const EN_COPY: UiCopyDictionary = {
  addToQueue: 'Add to queue',
  audioTrackEmbedded: 'Embedded audio',
  audioTrackLabel: 'Audio track',
  chatPlaceholder: 'Message your room...',
  closeModal: 'Close',
  copied: 'Copied',
  extractingSub: 'Synchronizing direct HD stream...',
  extractingTitle: 'Connecting signal…',
  hostLabel: 'Host',
  invite: 'Invite',
  leaveRoom: 'Leave',
  liveNow: 'LIVE',
  modLabel: 'Co-host',
  openCloudBtn: 'Open Cloud',
  openWebBtn: 'Open Web',
  participants: 'Friends in room',
  playNativeBtn: 'Watch now',
  qualityAuto: 'Auto',
  qualityLabel: 'Video quality',
  standbySub: 'Pick a movie, series, live match, or TV channel to start watching.',
  standbyTitle: 'RiffanTV ready to screen',
  switchNativeHd: 'Switch to Native HD',
  tabChat: 'Chat',
  tabMovies: 'Movies',
  tabRoom: 'Room',
  tabSeries: 'Series',
  tabSports: 'Sports',
  tabTdt: 'Live TV',
  you: 'You',
};

const ZH_COPY: UiCopyDictionary = {
  addToQueue: '加入队列',
  audioTrackEmbedded: '内置音轨',
  audioTrackLabel: '音轨',
  chatPlaceholder: '在放映室发送消息...',
  closeModal: '关闭',
  copied: '已复制',
  extractingSub: '正在同步高清直连信号...',
  extractingTitle: '正在连接信号…',
  hostLabel: '房主',
  invite: '邀请',
  leaveRoom: '离开',
  liveNow: '直播中',
  modLabel: '联合房主',
  openCloudBtn: '云端打开',
  openWebBtn: '网页打开',
  participants: '房间成员',
  playNativeBtn: '立即观看',
  qualityAuto: '自动',
  qualityLabel: '视频画质',
  standbySub: '选择电影、剧集、赛事或直播频道开始观看。',
  standbyTitle: '放映室已就绪',
  switchNativeHd: '切换至原生高清',
  tabChat: '聊天',
  tabMovies: '电影',
  tabRoom: '房间',
  tabSeries: '剧集',
  tabSports: '体育',
  tabTdt: '电视',
  you: '你',
};

const RIF_COPY: UiCopyDictionary = {
  addToQueue: 'Rnu ɣer llista',
  audioTrackEmbedded: "L'odiyo",
  audioTrackLabel: "L'odiyo",
  chatPlaceholder: 'Aru ca n umyaz i taxxamt...',
  closeModal: 'Mdel',
  copied: 'Yenkopya',
  extractingSub: 'Amtawi aked taxxamt-ik...',
  extractingTitle: 'Ttwaqqan ssinyal…',
  hostLabel: 'Bab n texxamt',
  invite: 'Eɛreḍ',
  leaveRoom: 'Ffeɣ',
  liveNow: 'DIREKT',
  modLabel: 'Aɛewwan',
  openCloudBtn: 'Ldi Cloud',
  openWebBtn: 'Ldi web',
  participants: 'Di taxxamt',
  playNativeBtn: 'Xzar tura',
  qualityAuto: 'Otomatek',
  qualityLabel: 'Lkaliti n uvidyu',
  standbySub: 'Xtar film, siri, lmatch neɣ talfaza direkt.',
  standbyTitle: 'Taxxamt twejjed ad tprojiti',
  switchNativeHd: 'Beddel ɣer HD',
  tabChat: 'Ccat',
  tabMovies: 'Lafilmat',
  tabRoom: 'Taxxamt',
  tabSeries: 'Siriyat',
  tabSports: 'Takurt',
  tabTdt: 'Talfaza',
  you: 'Cek',
};

export const UI_COPY: Record<AppLanguage, UiCopyDictionary> = {
  es: ES_COPY,
  ca: CA_COPY,
  en: EN_COPY,
  zh: ZH_COPY,
  rif: RIF_COPY,
};
