import type {
  CineStudioEmotion,
  CineStudioPartBannerStyle,
  CineStudioWordTimestamp,
} from './cineStudioTypes.ts';

export type ViralHudEmotion = CineStudioEmotion | 'action' | 'twist' | 'climax';

export interface ViralCalloutChip {
  text: string;
  kind: 'stat' | 'twist';
  startSec: number;
  endSec: number;
}

export interface BuildViralRetentionHudAssOptions {
  width: number;
  height: number;
  durationSec: number;
  isVertical: boolean;
  isEnglish: boolean;
  partNumber: number;
  totalParts: number;
  sceneIndexInPart: number;
  totalScenesInPart: number;
  isOpeningScene: boolean;
  isClosingScene: boolean;
  showPartNumber: boolean;
  showMovieTitle: boolean;
  movieTitle?: string;
  hookTitle?: string;
  beatLabel?: string;
  actTitle?: string;
  emotion?: ViralHudEmotion;
  spokenText?: string;
  explicitCalloutText?: string;
  wordTimestamps?: readonly CineStudioWordTimestamp[];
  watermarkText?: string;
  watermarkEnabled?: boolean;
  isStandaloneClip?: boolean;
  fontName?: string;
}

export function isPurpleCowHudStyle(style: CineStudioPartBannerStyle | undefined): boolean {
  return style === 'floating_pill' || style === 'purple_cow_dots';
}

function formatAssTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const cs = Math.round(safe * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const rem = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rem).padStart(2, '0')}`;
}

function sanitizeAssText(raw: string, maxLen: number): string {
  return String(raw || '')
    .replace(/[\u0000-\u001f\u007f\\{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function wrapBalancedLines(text: string, maxCharsPerLine: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (maxLines <= 1 || text.length <= maxCharsPerLine) return [text];

  const line1: string[] = [];
  const line2: string[] = [];
  for (const w of words) {
    const candidate1 = line1.length ? `${line1.join(' ')} ${w}` : w;
    if (line2.length === 0 && (line1.length === 0 || candidate1.length <= maxCharsPerLine)) {
      line1.push(w);
    } else {
      const candidate2 = line2.length ? `${line2.join(' ')} ${w}` : w;
      if (candidate2.length <= maxCharsPerLine + 4 || line2.length === 0) {
        line2.push(w);
      }
    }
  }
  return [line1.join(' '), line2.join(' ')].filter(Boolean);
}

/**
 * Generates an ASS \p1 cubic-bezier rounded rectangle strictly in positive coordinates [0..widthPx, 0..heightPx].
 * libass normalizes \p1 drawings to their positive bounding box, so positive coordinates paired with
 * \an7\pos(cx - w/2, cy - h/2) keep pills, shadows, and centered \an5 text pixel-locked 1:1.
 */
function buildAssRoundedRectVector(widthPx: number, heightPx: number, radiusPx: number): string {
  const w = Math.max(16, Math.round(widthPx));
  const h = Math.max(16, Math.round(heightPx));
  const r = Math.max(2, Math.min(Math.round(radiusPx), Math.floor(w / 2) - 2, Math.floor(h / 2) - 2));
  const c = Math.round(r * 0.552);

  return [
    `m ${r} 0`,
    `l ${w - r} 0`,
    `b ${w - r + c} 0 ${w} ${r - c} ${w} ${r}`,
    `l ${w} ${h - r}`,
    `b ${w} ${h - r + c} ${w - r + c} ${h} ${w - r} ${h}`,
    `l ${r} ${h}`,
    `b ${r - c} ${h} 0 ${h - r + c} 0 ${h - r}`,
    `l 0 ${r}`,
    `b 0 ${r - c} ${r - c} 0 ${r} 0`,
  ].join(' ');
}

/**
 * Generates an ASS \p1 vector circle strictly in positive coordinates [0..2*r, 0..2*r].
 */
function buildAssCircleVector(radiusPx: number): string {
  const r = Math.max(3, Math.round(radiusPx));
  const d = r * 2;
  const c = Math.round(r * 0.552);
  return [
    `m ${r} 0`,
    `b ${r + c} 0 ${d} ${r - c} ${d} ${r}`,
    `b ${d} ${r + c} ${r + c} ${d} ${r} ${d}`,
    `b ${r - c} ${d} 0 ${r + c} 0 ${r}`,
    `b 0 ${r - c} ${r - c} 0 ${r} 0`,
  ].join(' ');
}

function placeCenteredRectTopLeftTag(cx: number, cy: number, widthPx: number, heightPx: number): string {
  const x = Math.round(cx - Math.round(widthPx) / 2);
  const y = Math.round(cy - Math.round(heightPx) / 2);
  return `\\an7\\pos(${x},${y})`;
}

const GENERIC_ACT_TITLES_RE =
  /^(narraci[oó]n|escena\s+original|clip\s+original|escena\s*\d*|narration|original\s+scene|clip\s*\d*|parte\s*\d+|part\s*\d+)$/i;

/**
 * Resolves a concise, non-generic 2-4 word chapter/beat label displayed under the live progress dots.
 * Long descriptive sentences (e.g., seg.reason) are rejected so the top HUD stays punchy and never truncates.
 */
export function resolveSceneBeatLabel(opts: {
  beatLabel?: string;
  actTitle?: string;
  emotion?: ViralHudEmotion;
  sceneIndexInPart: number;
  totalScenesInPart: number;
  isEnglish: boolean;
  isStandaloneClip?: boolean;
}): string {
  const explicit = sanitizeAssText(opts.beatLabel || '', 28);
  if (explicit) return explicit;

  const act = sanitizeAssText(opts.actTitle || '', 48);
  const actWords = act ? act.split(/\s+/).filter(Boolean).length : 0;
  if (act && act.length <= 24 && actWords <= 4 && !GENERIC_ACT_TITLES_RE.test(act)) {
    return act;
  }

  if (opts.isStandaloneClip) {
    return opts.isEnglish ? 'Iconic Scene' : 'Escena icónica';
  }

  const ratio =
    opts.totalScenesInPart > 1
      ? opts.sceneIndexInPart / Math.max(1, opts.totalScenesInPart - 1)
      : 0;

  if (opts.emotion === 'twist' || opts.emotion === 'surprise') {
    return opts.isEnglish ? 'The Twist' : 'El giro';
  }
  if (opts.emotion === 'climax') return opts.isEnglish ? 'The Climax' : 'El clímax';
  if (opts.emotion === 'action' || opts.emotion === 'urgency') {
    return opts.isEnglish ? 'No Turning Back' : 'Sin vuelta atrás';
  }
  if (opts.emotion === 'emotional' || opts.emotion === 'sadness') {
    return opts.isEnglish ? 'Breaking Point' : 'Punto de quiebre';
  }

  if (opts.sceneIndexInPart === 0) return opts.isEnglish ? 'The Hook' : 'El inicio';
  if (ratio >= 0.85) return opts.isEnglish ? 'The Turning Point' : 'El punto crítico';
  if (ratio >= 0.55) return opts.isEnglish ? 'Everything Changes' : 'Todo cambia';
  if (ratio >= 0.25) return opts.isEnglish ? 'Rising Tension' : 'Crece la tensión';
  return opts.isEnglish ? 'The Trap' : 'La trampa';
}

const STAKE_NUMBER_PATTERNS: readonly RegExp[] = [
  /(?:[$€£]\s?\d+(?:[.,]\d+)?(?:\s?(?:millones?|millions?|mil|k|m|b))?|\d+(?:[.,]\d+)?\s?(?:millones?|millions?|dólares?|euros?|dollars?))/i,
  /\b\d+(?:[.,]\d+)?\s?(?:horas?|hours?|minutos?|minutes?|segundos?|seconds?|d[ií]as?|days?|a[ñn]os?|years?|meses?|months?|semanas?|weeks?)\b/i,
  /\b\d+(?:[.,]\d+)?\s?%/,
];

/**
 * Extracts at most ONE crisp Purple-Cow micro-callout chip per scene (either explicit from JSON V3,
 * a concrete numeric stake/timer synced to the spoken word, or a subtle twist/climax accent chip).
 */
export function extractViralCalloutChip(opts: {
  explicitCalloutText?: string;
  spokenText?: string;
  emotion?: ViralHudEmotion;
  durationSec: number;
  wordTimestamps?: readonly CineStudioWordTimestamp[];
  isOpeningScene?: boolean;
  isClosingScene?: boolean;
  isEnglish?: boolean;
}): ViralCalloutChip | null {
  const dur = Number.isFinite(opts.durationSec) ? opts.durationSec : 0;
  if (dur < 2.1) return null;
  // Never stack a second white callout pill on a short opening scene that already displays the hook card
  if (opts.isOpeningScene && dur < 4.2) return null;

  const minStart = opts.isOpeningScene ? Math.max(2.25, dur * 0.46) : 0.35;
  const maxEnd = opts.isClosingScene ? dur - 1.65 : Math.max(minStart + 0.9, dur - 0.2);
  if (maxEnd - minStart < 0.85) return null;

  const isTwistOrClimax =
    opts.emotion === 'twist' || opts.emotion === 'surprise' || opts.emotion === 'climax';

  const findOnsetForSnippet = (snippet: string): number => {
    if (!opts.wordTimestamps || opts.wordTimestamps.length === 0) {
      return minStart;
    }
    const tokens = snippet
      .toLowerCase()
      .replace(/[^a-z0-9áéíóúüñ$€%]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length > 0) {
      const firstTok = tokens[0];
      const hit = opts.wordTimestamps.find((w) =>
        w.text.toLowerCase().replace(/[^a-z0-9áéíóúüñ$€%]+/g, '').includes(firstTok)
      );
      if (hit && Number.isFinite(hit.startSec)) {
        return Math.max(minStart, Math.min(maxEnd - 0.95, hit.startSec));
      }
    }
    return minStart;
  };

  const explicit = sanitizeAssText(opts.explicitCalloutText || '', 26);
  if (explicit) {
    const startSec = findOnsetForSnippet(explicit);
    const endSec = Math.min(maxEnd, startSec + 1.85);
    if (endSec - startSec >= 0.85) {
      return {
        text: explicit.toUpperCase(),
        kind: isTwistOrClimax ? 'twist' : 'stat',
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
      };
    }
  }

  const spoken = sanitizeAssText(opts.spokenText || '', 260);
  if (spoken) {
    for (const pattern of STAKE_NUMBER_PATTERNS) {
      const m = spoken.match(pattern);
      if (m && m[0]) {
        const badgeText = sanitizeAssText(m[0], 22).toUpperCase();
        if (badgeText.length >= 2) {
          const startSec = findOnsetForSnippet(m[0]);
          const endSec = Math.min(maxEnd, startSec + 1.8);
          if (endSec - startSec >= 0.85) {
            return {
              text: badgeText,
              kind: 'stat',
              startSec: Number(startSec.toFixed(2)),
              endSec: Number(endSec.toFixed(2)),
            };
          }
        }
      }
    }
  }

  if (!opts.isOpeningScene && isTwistOrClimax) {
    const startSec = Math.max(minStart, Math.min(maxEnd - 1.1, dur * 0.25));
    const endSec = Math.min(maxEnd, startSec + 1.6);
    if (endSec - startSec >= 0.9) {
      return {
        text:
          opts.emotion === 'climax'
            ? opts.isEnglish
              ? 'CLIMAX'
              : 'CLÍMAX'
            : opts.isEnglish
              ? 'THE TWIST'
              : 'EL GIRO',
        kind: 'twist',
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
      };
    }
  }

  return null;
}

/**
 * Builds a single featherweight ASS v4+ vector HUD document inspired by top 10M+ retention edits:
 * - 0.0-2.1s clean white rounded-pill opening hook card (1.7s scroll stopper)
 * - Live story-beat progress dots (● ● ○ ○ ○) + clean eyebrow + bold beat title safely above cinema window
 * - Timed Purple-Cow micro-callout chip on numeric stakes / twists
 * - Closing Next-Part pill badge on Parts 1..N-1 cliffhangers
 */
export function buildViralRetentionHudAss(opts: BuildViralRetentionHudAssOptions): string {
  const w = Math.max(320, Math.round(opts.width));
  const h = Math.max(320, Math.round(opts.height));
  const dur = Math.max(0.5, Number.isFinite(opts.durationSec) ? opts.durationSec : 3);
  const scale = h / 1280;
  const cx = Math.round(w / 2);

  const hudFont =
    String(opts.fontName || '')
      .replace(/[,\r\n{}]/g, '')
      .trim()
      .slice(0, 48) || 'DejaVu Sans';

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: HudVec,${hudFont},20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: HookDark,${hudFont},${Math.round(28 * scale)},&H00181111,&H00181111,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
    `Style: Eyebrow,${hudFont},${Math.round(18 * scale)},&H26FFFFFF,&H26FFFFFF,&H55000000,&H00000000,-1,0,0,0,100,100,1.2,0,1,0.8,1.2,5,0,0,0,1`,
    `Style: BeatTitle,${hudFont},${Math.round(26 * scale)},&H00FFFFFF,&H00FFFFFF,&H45000000,&H00000000,-1,0,0,0,100,100,0,0,1,0.9,1.4,5,0,0,0,1`,
    `Style: ChipDark,${hudFont},${Math.round(22 * scale)},&H00181111,&H00181111,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0.4,0,1,0,0,5,0,0,0,1`,
    `Style: ChipLight,${hudFont},${Math.round(22 * scale)},&H00FFFFFF,&H00FFFFFF,&H55000000,&H00000000,-1,0,0,0,100,100,0.6,0,1,0,0,5,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events: string[] = [];
  const startAll = formatAssTime(0);
  const endAll = formatAssTime(dur);

  // 1. Opening White Rounded-Pill Hook Card (clean thumb-stopper inside top blurred band, y=0.124)
  const cleanHook = opts.isOpeningScene ? sanitizeAssText(opts.hookTitle || '', 54) : '';
  const hasOpeningHookCard = Boolean(cleanHook && dur >= 1.2);
  const hookEndSec = hasOpeningHookCard
    ? dur >= 2.3
      ? 2.15
      : Math.max(0.95, dur - 0.1)
    : 0;

  if (hasOpeningHookCard) {
    const hookLines = wrapBalancedLines(cleanHook, 25, 2);
    const maxChars = Math.max(...hookLines.map((l) => l.length), 10);
    const fontPx = Math.round(27 * scale);
    const pillW = Math.min(
      Math.round(w * 0.88),
      Math.max(Math.round(250 * scale), Math.round(maxChars * fontPx * 0.68 + 56 * scale))
    );
    const pillH = Math.round((hookLines.length > 1 ? 98 : 62) * scale);
    const pillY = Math.round(h * (opts.isVertical ? 0.124 : 0.115));
    const pillRadius = Math.round(18 * scale);
    const rectVec = buildAssRoundedRectVector(pillW, pillH, pillRadius);
    const hookEndStr = formatAssTime(hookEndSec);
    // Clean fade keeps \an7 pill, shadow, and \an5 centered text pixel-locked 1:1 on every frame
    const fadeTag = '\\fad(70,140)';

    events.push(
      `Dialogue: 10,${startAll},${hookEndStr},HudVec,,0,0,0,,{${placeCenteredRectTopLeftTag(cx, pillY + Math.round(4 * scale), pillW, pillH)}\\1c&H000000&\\1a&H96&\\blur4\\bord0${fadeTag}\\p1}${rectVec}{\\p0}`
    );
    events.push(
      `Dialogue: 11,${startAll},${hookEndStr},HudVec,,0,0,0,,{${placeCenteredRectTopLeftTag(cx, pillY, pillW, pillH)}\\1c&HFFFFFF&\\1a&H0A&\\bord0${fadeTag}\\p1}${rectVec}{\\p0}`
    );
    events.push(
      `Dialogue: 12,${startAll},${hookEndStr},HookDark,,0,0,0,,{\\an5\\pos(${cx},${pillY})\\fs${fontPx}${fadeTag}}${hookLines.join('\\N')}`
    );
  }

  // 2. Live Progress Dots + Clean Eyebrow + Concise Beat Title (safely above y=17.5% cinema window edge)
  const dotsStartSec = hasOpeningHookCard ? Math.min(hookEndSec + 0.04, dur - 0.35) : 0;
  if (dur - dotsStartSec >= 0.4 && (opts.showPartNumber || opts.totalScenesInPart > 1 || opts.isStandaloneClip)) {
    const dotsStartStr = formatAssTime(dotsStartSec);
    const dotCount = opts.isStandaloneClip
      ? Math.max(3, Math.min(5, opts.totalScenesInPart || 3))
      : Math.max(4, Math.min(6, opts.totalScenesInPart || 5));
    const activeDotIdx =
      opts.totalScenesInPart <= 1
        ? 0
        : Math.min(
            dotCount - 1,
            Math.max(0, Math.round((opts.sceneIndexInPart / Math.max(1, opts.totalScenesInPart - 1)) * (dotCount - 1)))
          );
    const dotsY = Math.round(h * (opts.isVertical ? 0.100 : 0.080));
    const dotRadius = Math.max(4, Math.round(5 * scale));
    const dotDiam = dotRadius * 2;
    const dotSpacing = Math.round(24 * scale);
    const rowStartX = cx - Math.round(((dotCount - 1) * dotSpacing) / 2);
    const circleVec = buildAssCircleVector(dotRadius);
    const introFade = hasOpeningHookCard ? '\\fad(120,80)' : '\\fad(60,60)';

    for (let i = 0; i < dotCount; i += 1) {
      const dx = rowStartX + i * dotSpacing;
      const isCurrent = i === activeDotIdx;
      const isPassed = i < activeDotIdx;
      const posTag = placeCenteredRectTopLeftTag(dx, dotsY, dotDiam, dotDiam);
      if (isCurrent) {
        events.push(
          `Dialogue: 14,${dotsStartStr},${endAll},HudVec,,0,0,0,,{${posTag}\\1c&HFFFFFF&\\1a&H00&\\bord1.2\\3c&HFFFFFF&\\3a&H80&\\blur1${introFade}\\p1}${circleVec}{\\p0}`
        );
      } else if (isPassed) {
        events.push(
          `Dialogue: 14,${dotsStartStr},${endAll},HudVec,,0,0,0,,{${posTag}\\1c&HFFFFFF&\\1a&H55&\\bord0${introFade}\\p1}${circleVec}{\\p0}`
        );
      } else {
        events.push(
          `Dialogue: 14,${dotsStartStr},${endAll},HudVec,,0,0,0,,{${posTag}\\1c&H000000&\\1a&HD8&\\bord1.4\\3c&HFFFFFF&\\3a&H45&${introFade}\\p1}${circleVec}{\\p0}`
        );
      }
    }

    const eyebrowParts: string[] = [];
    if (opts.showMovieTitle && opts.movieTitle) {
      eyebrowParts.push(sanitizeAssText(opts.movieTitle.toUpperCase(), 22));
    }
    if (opts.isStandaloneClip) {
      eyebrowParts.push(opts.isEnglish ? 'VIRAL CLIP' : 'CLIP VIRAL');
    } else if (opts.showPartNumber && opts.totalParts > 1) {
      eyebrowParts.push(
        opts.isEnglish
          ? `PART ${opts.partNumber} / ${opts.totalParts}`
          : `PARTE ${opts.partNumber} / ${opts.totalParts}`
      );
    }
    const eyebrowText = eyebrowParts.filter(Boolean).join(' · ');
    const eyebrowY = Math.round(h * (opts.isVertical ? 0.120 : 0.102));
    if (eyebrowText) {
      events.push(
        `Dialogue: 15,${dotsStartStr},${endAll},Eyebrow,,0,0,0,,{\\an5\\pos(${cx},${eyebrowY})${introFade}}${eyebrowText}`
      );
    }

    const beatTitle = resolveSceneBeatLabel({
      beatLabel: opts.beatLabel,
      actTitle: opts.actTitle,
      emotion: opts.emotion,
      sceneIndexInPart: opts.sceneIndexInPart,
      totalScenesInPart: opts.totalScenesInPart,
      isEnglish: opts.isEnglish,
      isStandaloneClip: opts.isStandaloneClip,
    });
    const beatTitleY = Math.round(h * (opts.isVertical ? 0.145 : 0.130));
    if (beatTitle) {
      events.push(
        `Dialogue: 16,${dotsStartStr},${endAll},BeatTitle,,0,0,0,,{\\an5\\pos(${cx},${beatTitleY})${introFade}}${beatTitle}`
      );
    }
  }

  // 3. Timed Purple-Cow Micro-Callout Chip (upper safe band y ~ 21.6%, generous pill padding)
  const chip = extractViralCalloutChip({
    explicitCalloutText: opts.explicitCalloutText,
    spokenText: opts.spokenText,
    emotion: opts.emotion,
    durationSec: dur,
    wordTimestamps: opts.wordTimestamps,
    isOpeningScene: hasOpeningHookCard,
    isClosingScene: opts.isClosingScene && opts.partNumber < opts.totalParts,
    isEnglish: opts.isEnglish,
  });
  if (chip) {
    const chipY = Math.round(h * (opts.isVertical ? 0.216 : 0.195));
    const chipFontPx = Math.round(22 * scale);
    const chipW = Math.min(
      Math.round(w * 0.78),
      Math.max(Math.round(150 * scale), Math.round(chip.text.length * chipFontPx * 0.68 + 52 * scale))
    );
    const chipH = Math.round(46 * scale);
    const chipVec = buildAssRoundedRectVector(chipW, chipH, Math.round(16 * scale));
    const cStart = formatAssTime(chip.startSec);
    const cEnd = formatAssTime(chip.endSec);
    const chipFade = '\\fad(70,140)';
    // ASS BGR color for Purple Cow violet (#7C3AED -> &HED3A7C&) vs crisp white stat pill
    const bgColor = chip.kind === 'twist' ? '&HED3A7C&' : '&HFFFFFF&';
    const textStyle = chip.kind === 'twist' ? 'ChipLight' : 'ChipDark';

    events.push(
      `Dialogue: 20,${cStart},${cEnd},HudVec,,0,0,0,,{${placeCenteredRectTopLeftTag(cx, chipY + Math.round(4 * scale), chipW, chipH)}\\1c&H000000&\\1a&H92&\\blur4\\bord0${chipFade}\\p1}${chipVec}{\\p0}`
    );
    events.push(
      `Dialogue: 21,${cStart},${cEnd},HudVec,,0,0,0,,{${placeCenteredRectTopLeftTag(cx, chipY, chipW, chipH)}\\1c${bgColor}\\1a&H0C&\\bord0${chipFade}\\p1}${chipVec}{\\p0}`
    );
    events.push(
      `Dialogue: 22,${cStart},${cEnd},${textStyle},,0,0,0,,{\\an5\\pos(${cx},${chipY})\\fs${chipFontPx}${chipFade}}${chip.text}`
    );
  }

  // 4. Closing Next-Part / Follow Pill Card on Parts 1..N-1 cliffhanger (last 1.65s)
  if (opts.isClosingScene && !opts.isStandaloneClip && opts.partNumber < opts.totalParts && dur >= 2.2) {
    const nextPartNum = opts.partNumber + 1;
    const handle = opts.watermarkEnabled && opts.watermarkText?.trim()
      ? sanitizeAssText(opts.watermarkText.trim(), 18)
      : '';
    const ctaText = opts.isEnglish
      ? handle
        ? `▶ PART ${nextPartNum} · ${handle}`
        : `▶ FOLLOW FOR PART ${nextPartNum}`
      : handle
        ? `▶ PARTE ${nextPartNum} · ${handle}`
        : `▶ SIGUE PARA LA PARTE ${nextPartNum}`;
    const ctaStart = formatAssTime(Math.max(0.4, dur - 1.65));
    const ctaY = Math.round(h * (opts.isVertical ? 0.216 : 0.195));
    const ctaFontPx = Math.round(21 * scale);
    const ctaW = Math.min(
      Math.round(w * 0.86),
      Math.max(Math.round(220 * scale), Math.round(ctaText.length * ctaFontPx * 0.68 + 52 * scale))
    );
    const ctaH = Math.round(48 * scale);
    const ctaVec = buildAssRoundedRectVector(ctaW, ctaH, Math.round(18 * scale));
    const ctaFade = '\\fad(80,100)';

    events.push(
      `Dialogue: 24,${ctaStart},${endAll},HudVec,,0,0,0,,{${placeCenteredRectTopLeftTag(cx, ctaY + Math.round(4 * scale), ctaW, ctaH)}\\1c&H000000&\\1a&H90&\\blur4\\bord0${ctaFade}\\p1}${ctaVec}{\\p0}`
    );
    events.push(
      `Dialogue: 25,${ctaStart},${endAll},HudVec,,0,0,0,,{${placeCenteredRectTopLeftTag(cx, ctaY, ctaW, ctaH)}\\1c&HFFFFFF&\\1a&H08&\\bord0${ctaFade}\\p1}${ctaVec}{\\p0}`
    );
    events.push(
      `Dialogue: 26,${ctaStart},${endAll},ChipDark,,0,0,0,,{\\an5\\pos(${cx},${ctaY})\\fs${ctaFontPx}${ctaFade}}${ctaText}`
    );
  }

  if (events.length === 0) return '';
  return [...header, ...events, ''].join('\n');
}

export interface HudAssBoundsReport {
  ok: boolean;
  issues: string[];
}

/**
 * Lightweight QA gate verifying that all ASS HUD \pos anchors and \p1 vector shapes
 * remain strictly non-negative and within the [0..width, 0..height] canvas bounds.
 */
export function validateViralHudAssBounds(
  assText: string,
  width: number,
  height: number
): HudAssBoundsReport {
  const issues: string[] = [];
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const lines = String(assText || '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.startsWith('Dialogue:')) continue;

    const posMatch = line.match(/\\pos\((-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\)/);
    let px = 0;
    let py = 0;
    if (posMatch) {
      px = Number(posMatch[1]);
      py = Number(posMatch[2]);
      if (px < 0 || px > w || py < 0 || py > h) {
        issues.push(`line ${i + 1}: pos(${px},${py}) outside ${w}x${h}`);
      }
    }

    if (line.includes('\\p1}')) {
      const drawingMatch = line.match(/\\p1\}([^\{]+)\{\\p0\}/);
      if (!drawingMatch) {
        issues.push(`line ${i + 1}: malformed \\p1 drawing`);
        continue;
      }
      const nums = (drawingMatch[1].match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      let maxX = 0;
      let maxY = 0;
      for (let j = 0; j < nums.length; j += 1) {
        const val = nums[j];
        if (val < 0) {
          issues.push(`line ${i + 1}: negative vector coord ${val}`);
          break;
        }
        if (j % 2 === 0 && val > maxX) maxX = val;
        if (j % 2 === 1 && val > maxY) maxY = val;
      }
      if (posMatch && (px + maxX > w + 2 || py + maxY > h + 2)) {
        issues.push(`line ${i + 1}: vector extent (${px + maxX},${py + maxY}) exceeds ${w}x${h}`);
      }
    }
  }

  return { ok: issues.length === 0, issues };
}
