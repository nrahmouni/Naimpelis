export interface Input { framing?:'cinema'|'smart';
 title:string; origTitle?:string; year?:number; tmdbId?:number; catalogId?:string;
 mediaType:'movie'|'tv'; season?:number; episode?:number;
 preferLang:'es'|'lat'|'en'|'vose'; voiceId:string; timedSubtitlesText?:string;
 partCount:number; partDurationSec:number; clipCount:number; clipDurationSec:number;
 spoilerFree?:boolean;
 srtOffsetMs?:number; srtDriftRatio?:number; imdbId?:string;
}
export interface SourceManifest { path:string; fingerprint:string; durationMs:number; provider:string; language:string; audioIndex?:number }
export interface Cue { startMs:number; endMs:number; text:string }
export interface Scene { id:string; startMs:number; endMs:number; text:string; framePath?:string }
export interface MovieMemory { scenes:Scene[]; cues:Cue[] }
export interface Voice { path:string; durationMs:number; cues:Cue[] }
export interface Shot { startMs:number; durationMs:number }
export interface Segment { shots:Shot[]; voice?:Voice; cues:Cue[] } // cues relative to segment
export interface RenderInput { framing?:'cinema'|'smart'; source:SourceManifest; segments:Segment[]; hook:string; minMs:number; output:string; signal:AbortSignal }
export interface QualityReport { lufs?:number; truePeakDb?:number; avDriftMs?:number; width?:number; height?:number; ok:boolean; durationMs:number; errors:string[] }
