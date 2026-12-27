import type { CineStudioSubtitlePreset, CineStudioWordTimestamp } from './cineStudioTypes';

export function captionGroupSize(preset:CineStudioSubtitlePreset):number{
 if(preset==='single_word_flash'||preset==='word_pop')return 1;
 if(preset==='mrbeast_style'||preset==='impact')return 2;
 if(preset==='viral_karaoke'||preset==='bounce'||preset==='neon_pop'||preset==='bold_yellow'||preset==='cinematic_bold'||preset==='kinetic_glow_center')return 3;
 return 4;
}

const LEADING_PUNCT_RE = /^[¿¡(\["'«]+$/;
const TRAILING_PUNCT_RE = /^[.,!?;:…)\]"'»]+$/;

/**
 * Normalizes word timestamps and attaches stray leading/trailing punctuation (¿ ¡ , . …)
 * so punctuation never renders detached on a separate token or line.
 */
export function normalizeCaptionWords(input:readonly CineStudioWordTimestamp[],duration=Infinity):CineStudioWordTimestamp[]{
 const cap=Number.isFinite(duration)?Math.max(0,duration):Infinity;
 const raw=input.filter(w=>typeof w.text==='string'&&w.text.trim()&&Number.isFinite(w.startSec)&&Number.isFinite(w.endSec)&&w.endSec>w.startSec&&w.endSec>0&&w.startSec<cap)
  .map(w=>({text:w.text.trim(),startSec:Math.max(0,w.startSec),endSec:Math.min(cap,w.endSec)}))
  .sort((a,b)=>a.startSec-b.startSec)
  .filter(w=>w.endSec>w.startSec);

 const merged:CineStudioWordTimestamp[]=[];
 let pendingPrefix='';
 for(const item of raw){
  if(LEADING_PUNCT_RE.test(item.text)){
   pendingPrefix+=item.text;
   continue;
  }
  if(TRAILING_PUNCT_RE.test(item.text)&&merged.length>0){
   const prev=merged[merged.length-1];
   prev.text=`${prev.text}${item.text}`;
   prev.endSec=Math.max(prev.endSec,item.endSec);
   continue;
  }
  const text=pendingPrefix?`${pendingPrefix}${item.text}`:item.text;
  pendingPrefix='';
  merged.push({text,startSec:item.startSec,endSec:item.endSec});
 }
 if(pendingPrefix&&merged.length>0){
  merged[merged.length-1].text=`${merged[merged.length-1].text}${pendingPrefix}`;
 }
 return merged;
}

/**
 * Formats a short array of word tokens onto at most `maxLines` (default 2) ASS lines,
 * preventing 1-3 character orphan words from hanging alone on the second line.
 */
export function formatTokensWrapped(tokens:readonly string[],maxLines=2):string{
 const clean=tokens.map(t=>t.trim()).filter(Boolean);
 if(clean.length<=1||maxLines<=1)return clean.join(' ');
 const joined=clean.join(' ');
 // 2-3 short words fit cleanly on a single line if total <= 19 chars
 if(clean.length<=2||(clean.length===3&&joined.length<=19)){
  return joined;
 }
 // Find the most balanced split point across 2 lines without leaving a <=3 char orphan on line 2
 let bestIdx=Math.ceil(clean.length/2);
 let bestPenalty=Infinity;
 for(let split=1;split<clean.length;split+=1){
  const l1=clean.slice(0,split).join(' ');
  const l2=clean.slice(split).join(' ');
  const lastWordLen=clean[clean.length-1].replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g,'').length;
  const isOrphanL2=split===clean.length-1&&lastWordLen<=3;
  const balanceDiff=Math.abs(l1.length-l2.length);
  const penalty=balanceDiff+(isOrphanL2?40:0);
  if(penalty<bestPenalty){
   bestPenalty=penalty;
   bestIdx=split;
  }
 }
 return `${clean.slice(0,bestIdx).join(' ')}\\N${clean.slice(bestIdx).join(' ')}`;
}

export function buildCaptionGroups(words:readonly CineStudioWordTimestamp[],preset:CineStudioSubtitlePreset){
 const sorted=normalizeCaptionWords(words);
 const size=captionGroupSize(preset);
 const minGroupDur=size===1?0.08:0.35;
 const groups:{startSec:number;endSec:number;words:CineStudioWordTimestamp[]}[]=[];
 for(let i=0;i<sorted.length;i+=size){
  let slice=sorted.slice(i,i+size);
  // Avoid leaving a 1-word (<=3 chars) orphan block right at the tail
  if(size>=2&&i+size===sorted.length-1){
   const tailWord=sorted[sorted.length-1];
   const tailAlnum=tailWord.text.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g,'');
   if(tailAlnum.length<=3&&slice.length<4){
    slice=sorted.slice(i);
    i=sorted.length; // consume tail cleanly
   }
  }
  const startSec=slice[0].startSec;
  const nextIdx=i+slice.length;
  const endSec=Math.min(sorted[nextIdx]?.startSec??Infinity,Math.max(slice[slice.length-1].endSec,startSec+minGroupDur));
  if(endSec>startSec)groups.push({startSec,endSec,words:slice});
 }
 return groups;
}
export function getCaptionFrame(groups:ReturnType<typeof buildCaptionGroups>,time:number){
 const group=groups.find(g=>time>=g.startSec&&time<g.endSec);
 if(!group)return null;
 let active=-1;
 for(let i=0;i<group.words.length;i++)if(time>=group.words[i].startSec)active=i;
 return {group,active};
}
/** ASS karaoke advances by cumulative durations. Preserve actual word onset gaps. */
export function karaokeWordCentiseconds(words:readonly CineStudioWordTimestamp[],index:number):number{
 const w=words[index];
 if(!w)return 1;
 const next=words[index+1];
 return Math.max(1,Math.round((Math.max(w.startSec+.01,next?next.startSec:w.endSec)-w.startSec)*100));
}

/**
 * Safely shifts exact TTS word timestamps after leading-silence trimming without collapsing
 * opening words to 0.000s when container/MP3 framing differences exceed the actual pre-speech lead.
 */
export function alignTrimmedWordTimestamps(
 words: readonly CineStudioWordTimestamp[],
 rawDurationSec: number,
 trimmedDurationSec: number
): CineStudioWordTimestamp[] {
 if (!Array.isArray(words) || words.length === 0) return [];
 const safeTrimmedDur = Number.isFinite(trimmedDurationSec) && trimmedDurationSec > 0.1 ? trimmedDurationSec : 0;
 const safeRawDur = Number.isFinite(rawDurationSec) && rawDurationSec > 0 ? rawDurationSec : safeTrimmedDur;
 const firstStart = Number.isFinite(words[0].startSec) ? Math.max(0, words[0].startSec) : 0;
 const rawDelta = Math.max(0, safeRawDur - safeTrimmedDur);
 // Never shift past the first word's real onset (preserve ~15ms headroom so opening word never crushes to 0)
 const maxSafeShift = Math.max(0, Math.min(1.2, firstStart - 0.015));
 const shiftSec = rawDelta > 0.015 ? Math.min(rawDelta, maxSafeShift) : 0;
 const maxEnd = safeTrimmedDur > 0 ? Math.max(0.08, safeTrimmedDur - 0.01) : Number.POSITIVE_INFINITY;

 const shifted: CineStudioWordTimestamp[] = [];
 let cursor = 0;
 for (let i = 0; i < words.length; i += 1) {
  const w = words[i];
  const rawS = Number.isFinite(w.startSec) ? Math.max(0, w.startSec - shiftSec) : cursor;
  const rawE = Number.isFinite(w.endSec) ? Math.max(rawS + 0.04, w.endSec - shiftSec) : rawS + 0.08;
  const s = Math.max(cursor, rawS);
  const e = Math.max(s + 0.04, rawE);
  shifted.push({ text: w.text, startSec: s, endSec: e });
  cursor = s + 0.01;
 }

 const lastEnd = shifted[shifted.length - 1].endSec;
 if (Number.isFinite(maxEnd) && lastEnd > maxEnd && lastEnd > 0.1) {
  const scale = maxEnd / lastEnd;
  let prevStart = 0;
  return shifted.map((w) => {
   const s = Math.min(Math.max(prevStart, w.startSec * scale), Math.max(0, maxEnd - 0.04));
   const e = Math.min(maxEnd, Math.max(s + 0.04, w.endSec * scale));
   prevStart = s + 0.005;
   return {
    text: w.text,
    startSec: Number(s.toFixed(3)),
    endSec: Number(e.toFixed(3)),
   };
  });
 }

 return shifted.map((w) => ({
  text: w.text,
  startSec: Number(w.startSec.toFixed(3)),
  endSec: Number(Math.min(maxEnd, Math.max(w.startSec + 0.04, w.endSec)).toFixed(3)),
 }));
}

/**
 * Normalizes karaoke word timestamps for a rendered scene or exported part cue stream:
 * applies exact voice atempo scaling, lead offset, strictly monotonic start < end ordering,
 * and smooth proportional clamping so zero words drop, invert, or overflow past the cut.
 */
export function normalizeSceneKaraokeWordTimings(opts: {
 words: readonly CineStudioWordTimestamp[];
 finalTargetDur: number;
 leadOffsetSec?: number;
 atempoRatio?: number;
 scaleToWindow?: boolean;
}): CineStudioWordTimestamp[] {
 if (!Array.isArray(opts.words) || opts.words.length === 0) return [];
 const safeTarget = Number.isFinite(opts.finalTargetDur) && opts.finalTargetDur > 0.15 ? opts.finalTargetDur : 1;
 const safeAtempo =
  typeof opts.atempoRatio === 'number' && Number.isFinite(opts.atempoRatio) && opts.atempoRatio >= 0.5 && opts.atempoRatio <= 2.0
   ? opts.atempoRatio
   : 1.0;
 const maxEnd = Math.max(0.12, safeTarget - 0.03);
 const safeLead =
  typeof opts.leadOffsetSec === 'number' && Number.isFinite(opts.leadOffsetSec) && opts.leadOffsetSec > 0
   ? Math.min(opts.leadOffsetSec, Math.max(0, maxEnd - 0.12))
   : 0;

 const cleaned = opts.words
  .filter((w) => typeof w.text === 'string' && w.text.trim().length > 0 && Number.isFinite(w.startSec) && Number.isFinite(w.endSec))
  .map((w) => {
   const s = Math.max(0, w.startSec / safeAtempo);
   const e = Math.max(s + 0.04, w.endSec / safeAtempo);
   return { text: w.text.trim(), startSec: s, endSec: e };
  });
 if (cleaned.length === 0) return [];

 const totalSpan = Math.max(0.08, cleaned[cleaned.length - 1].endSec);
 const availSpan = Math.max(0.1, maxEnd - safeLead);
 const needsFit = Boolean(opts.scaleToWindow) || totalSpan > availSpan;
 const spanScale = needsFit ? availSpan / totalSpan : 1.0;

 const out: CineStudioWordTimestamp[] = [];
 const minStep = Math.min(0.04, availSpan / Math.max(1, cleaned.length));
 let prevStart = safeLead;
 for (let i = 0; i < cleaned.length; i += 1) {
  const w = cleaned[i];
  const remaining = cleaned.length - 1 - i;
  const maxAllowedStart = Math.max(safeLead, maxEnd - Math.max(0.04, remaining * minStep + 0.04));
  const rawS = safeLead + w.startSec * spanScale;
  const s = Math.min(maxAllowedStart, Math.max(i === 0 ? safeLead : prevStart + 0.005, rawS));
  const rawE = safeLead + w.endSec * spanScale;
  const e = Math.min(maxEnd, Math.max(s + Math.min(0.04, Math.max(0.01, maxEnd - s)), rawE));
  out.push({
   text: w.text,
   startSec: Number(s.toFixed(3)),
   endSec: Number(Math.max(s + 0.01, e).toFixed(3)),
  });
  prevStart = s;
 }

 // Prevent overlap between consecutive words while keeping >= 35ms visibility
 for (let i = 0; i < out.length - 1; i += 1) {
  const nextStart = out[i + 1].startSec;
  if (out[i].endSec > nextStart) {
   out[i].endSec = Number(Math.max(out[i].startSec + 0.01, nextStart).toFixed(3));
  }
 }
 return out;
}

export interface WhisperClipSpeechTrimResult {
 shouldTrim: boolean;
 trimLeadSec: number;
 trimTailSec: number;
 trimmedDurationSec: number;
}

/**
 * Computes conservative dead-air leading/trailing trims on an original movie clip
 * using real Whisper word boundaries while strictly honoring minClipDurationSec.
 */
export function computeWhisperClipSpeechTrim(opts: {
 words: readonly CineStudioWordTimestamp[];
 clipDurationSec: number;
 minClipDurationSec?: number;
 leadPadSec?: number;
 tailPadSec?: number;
 minLeadSilenceToTrimSec?: number;
 minTailSilenceToTrimSec?: number;
 maxLeadTrimSec?: number;
 maxTailTrimSec?: number;
}): WhisperClipSpeechTrimResult {
 const safeDur = Number.isFinite(opts.clipDurationSec) && opts.clipDurationSec > 0.5 ? opts.clipDurationSec : 0;
 const noTrim: WhisperClipSpeechTrimResult = {
  shouldTrim: false,
  trimLeadSec: 0,
  trimTailSec: 0,
  trimmedDurationSec: Number(safeDur.toFixed(3)),
 };
 if (safeDur <= 2.2 || !Array.isArray(opts.words) || opts.words.length === 0) {
  return noTrim;
 }
 const validWords = opts.words.filter(
  (w) =>
   typeof w.text === 'string' &&
   w.text.trim().length > 0 &&
   Number.isFinite(w.startSec) &&
   Number.isFinite(w.endSec) &&
   w.endSec > w.startSec
 );
 if (validWords.length === 0) return noTrim;

 const minDur = Math.max(1.8, Number.isFinite(opts.minClipDurationSec) ? (opts.minClipDurationSec ?? 2.0) : 2.0);
 if (safeDur <= minDur + 0.3) return noTrim;

 const leadPad = Math.max(0.08, opts.leadPadSec ?? 0.18);
 const tailPad = Math.max(0.12, opts.tailPadSec ?? 0.28);
 const minLeadSilence = Math.max(leadPad + 0.2, opts.minLeadSilenceToTrimSec ?? 0.65);
 const minTailSilence = Math.max(tailPad + 0.25, opts.minTailSilenceToTrimSec ?? 0.9);
 const maxLeadTrim = Math.max(0, opts.maxLeadTrimSec ?? 1.4);
 const maxTailTrim = Math.max(0, opts.maxTailTrimSec ?? 1.2);

 const firstStart = Math.max(0, validWords[0].startSec);
 const lastEnd = Math.min(safeDur, validWords[validWords.length - 1].endSec);
 if (lastEnd <= firstStart) return noTrim;

 let trimLeadSec =
  firstStart >= minLeadSilence ? Math.min(maxLeadTrim, Math.max(0, firstStart - leadPad)) : 0;
 const tailSilence = Math.max(0, safeDur - lastEnd);
 let trimTailSec =
  tailSilence >= minTailSilence ? Math.min(maxTailTrim, Math.max(0, tailSilence - tailPad)) : 0;

 const maxTotalTrim = Math.max(0, safeDur - minDur);
 if (trimLeadSec + trimTailSec > maxTotalTrim) {
  // Prioritize trimming awkward leading silence first, then tail silence within remaining budget
  trimLeadSec = Math.min(trimLeadSec, maxTotalTrim);
  trimTailSec = Math.min(trimTailSec, Math.max(0, maxTotalTrim - trimLeadSec));
 }

 if (trimLeadSec < 0.2 && trimTailSec < 0.25) {
  return noTrim;
 }

 const trimmedDurationSec = Number(Math.max(minDur, safeDur - trimLeadSec - trimTailSec).toFixed(3));
 return {
  shouldTrim: true,
  trimLeadSec: Number(trimLeadSec.toFixed(3)),
  trimTailSec: Number(trimTailSec.toFixed(3)),
  trimmedDurationSec,
 };
}
