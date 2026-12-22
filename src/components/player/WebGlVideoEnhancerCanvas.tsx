import React, { useEffect, useRef, useState } from 'react';
import {
  getCartoonStrength,
  getDehazeStrength,
  type EnhancerTuningParams,
} from '../../utils/videoImageEnhancer';

interface WebGlVideoEnhancerCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  params: EnhancerTuningParams;
  aspectMode: 'contain' | 'cover' | 'fill';
  splitView: boolean;
  splitPercent: number;
  pausedByThermal?: boolean;
  onEngineReady: () => void;
  onEngineFallback: (reason: 'cors_tainted' | 'webgl_unsupported' | 'low_fps' | 'context_lost') => void;
}

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_stageUv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_stageUv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

in vec2 v_stageUv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_texSize;
uniform vec2 u_quadScale;
uniform float u_sharpen;
uniform float u_hdrTone;
uniform float u_shadowLift;
uniform float u_deblock;
uniform float u_vibrance;
uniform float u_contrast;
uniform float u_brightness;
uniform float u_saturation;
uniform float u_skinProtect;
uniform float u_turfPop;
uniform float u_dehaze;
uniform float u_cartoon;
uniform float u_splitEnabled;
uniform float u_splitX;

float calcLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec2 uv = (v_stageUv - 0.5) / max(u_quadScale, vec2(0.0001)) + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 raw = texture(u_tex, uv).rgb;
  if (u_splitEnabled > 0.5 && v_stageUv.x < u_splitX) {
    outColor = vec4(raw, 1.0);
    return;
  }

  vec2 texel = 1.0 / max(u_texSize, vec2(1.0));
  vec3 n = texture(u_tex, clamp(uv + vec2(0.0, -texel.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 s = texture(u_tex, clamp(uv + vec2(0.0, texel.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 e = texture(u_tex, clamp(uv + vec2(texel.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
  vec3 w = texture(u_tex, clamp(uv + vec2(-texel.x, 0.0), vec2(0.0), vec2(1.0))).rgb;

  // 1) Lightweight edge-preserving deblocking / debanding on flat macroblocks
  float lC = calcLuma(raw);
  float maxGrad = max(
    max(abs(lC - calcLuma(n)), abs(lC - calcLuma(s))),
    max(abs(lC - calcLuma(e)), abs(lC - calcLuma(w)))
  );
  vec3 avg5 = (raw + n + s + e + w) * 0.2;
  float flatMask = 1.0 - smoothstep(0.012, 0.09, maxGrad);
  vec3 base = mix(raw, avg5, clamp(u_deblock, 0.0, 0.75) * flatMask);

  // 2) Contrast Adaptive Sharpening (CAS-inspired 4-tap neighborhood)
  vec3 mn = min(base, min(min(n, s), min(e, w)));
  vec3 mx = max(base, max(max(n, s), max(e, w)));
  vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.0001)), 0.0, 1.0);
  amp = sqrt(amp);
  vec3 sharpenW = -amp * clamp(0.165 * u_sharpen, 0.0, 0.235);
  vec3 sharpened = clamp(
    (base + (n + s + e + w) * sharpenW) / max(vec3(0.15), vec3(1.0) + 4.0 * sharpenW),
    0.0,
    1.0
  );

  // Spatial airlight recovery, inspired by dark-channel estimation. Unlike the
  // other profiles, dehaze does not stack a global HDR S-curve over the result.
  if (u_dehaze > 0.0) {
    // Wider normalized taps capture the veil around a player, rather than only
    // adjacent pixels. Only active in this profile, with no CPU readbacks.
    vec2 radius = vec2(0.014, 0.018);
    vec3 a0 = texture(u_tex, clamp(uv + vec2(radius.x, radius.y), 0.0, 1.0)).rgb;
    vec3 a1 = texture(u_tex, clamp(uv + vec2(-radius.x, radius.y), 0.0, 1.0)).rgb;
    vec3 a2 = texture(u_tex, clamp(uv + vec2(radius.x, -radius.y), 0.0, 1.0)).rgb;
    vec3 a3 = texture(u_tex, clamp(uv - radius, 0.0, 1.0)).rgb;
    vec3 broad = (a0 + a1 + a2 + a3) * 0.25;
    vec3 low = min(min(a0,a1),min(a2,a3));
    float lowDark = min(low.r,min(low.g,low.b));
    float avgDark = min(broad.r,min(broad.g,broad.b));
    float dark = min(raw.r,min(raw.g,raw.b));
    float localFloor = mix(lowDark, avgDark, 0.55);
    float estimatedVeil = clamp((localFloor - 0.035) * u_dehaze * 0.85, 0.0, 0.58);
    // Keep clean, dark areas intact and protect white shirts, overlays and floodlights.
    float brightest = max(raw.r,max(raw.g,raw.b));
    float highlights = 1.0 - smoothstep(0.83,0.99,calcLuma(raw));
    float veil = min(estimatedVeil * highlights, dark * 0.72);
    float transmission = max(0.42, 1.0 - veil);
    vec3 restored = clamp((sharpened - vec3(veil)) / transmission, 0.0, 1.0);
    // Gently strengthen real local edges, without crushing the entire pitch.
    float localDetail = clamp(calcLuma(raw) - calcLuma(broad), -0.18, 0.18);
    float detail = localDetail * u_dehaze * 0.24 * highlights;
    restored = clamp(restored + vec3(detail), 0.0, 1.0);
    float mid = calcLuma(restored);
    restored = mix(vec3(mid), restored, 1.0 + 0.045*u_dehaze);
    // Honor fine contrast adjustment without repeating the original aggressive curve.
    restored += vec3((mid - 0.5) * (u_contrast - 1.0) * 0.13 * highlights);
    restored = mix(restored, raw, smoothstep(0.92,1.0,brightest) * smoothstep(0.78,0.95,calcLuma(raw)));
    outColor = vec4(clamp(restored,0.0,1.0),1.0);
    return;
  }

  // Studio cel-shading / rotoscoped anime broadcast mode (edge-preserving
  // bilateral smoothing + smooth stepped luminance quantization + Sobel ink lines).
  if (u_cartoon > 0.0) {
    float cAmt = clamp(u_cartoon, 0.0, 1.0);
    float radiusMul = mix(1.15, 2.25, cAmt);
    vec2 stepUv = texel * radiusMul;

    // 1) Compact edge-preserving bilateral filter (5x5 sparse star/ring) to melt
    // grass noise and compression blocks into crisp painted cel surfaces.
    float rangeSigma = mix(0.085, 0.165, cAmt);
    float inv2Sigma2 = 1.0 / max(0.0001, 2.0 * rangeSigma * rangeSigma);
    vec3 smoothCol = raw * 1.35;
    float wSum = 1.35;

    vec2 taps[12];
    taps[0] = vec2(-1.0, 0.0);
    taps[1] = vec2(1.0, 0.0);
    taps[2] = vec2(0.0, -1.0);
    taps[3] = vec2(0.0, 1.0);
    taps[4] = vec2(-0.78, -0.78);
    taps[5] = vec2(0.78, -0.78);
    taps[6] = vec2(-0.78, 0.78);
    taps[7] = vec2(0.78, 0.78);
    taps[8] = vec2(-1.95, 0.0);
    taps[9] = vec2(1.95, 0.0);
    taps[10] = vec2(0.0, -1.95);
    taps[11] = vec2(0.0, 1.95);

    for (int i = 0; i < 12; i++) {
      vec3 samp = texture(u_tex, clamp(uv + taps[i] * stepUv, vec2(0.0), vec2(1.0))).rgb;
      float dL = calcLuma(samp) - lC;
      vec3 dC = samp - raw;
      float colorDist2 = dot(dC, dC) * 0.55 + dL * dL * 0.9;
      float spatialW = i < 4 ? 1.0 : (i < 8 ? 0.8 : 0.48);
      float w = spatialW * exp(-colorDist2 * inv2Sigma2);
      smoothCol += samp * w;
      wSum += w;
    }
    vec3 painted = smoothCol / max(wSum, 0.001);

    // 2) Second gentle micro-polish pass via pre-fetched neighbors to keep silhouettes sharp
    vec3 crispEdge = (n + s + e + w) * 0.25;
    float localContrast = abs(lC - calcLuma(crispEdge));
    painted = mix(painted, raw, smoothstep(0.06, 0.20, localContrast) * 0.22);

    // 3) Smooth luminance cel quantization (preserves hue so jerseys & pitch stay authentic)
    float pLuma = calcLuma(painted);
    float levels = mix(11.0, 5.2, cAmt) - clamp((u_hdrTone - 0.5) * 2.4, -1.4, 1.4);
    levels = clamp(levels, 4.0, 13.0);
    float scaled = pLuma * levels;
    float qFloor = floor(scaled);
    float frac = scaled - qFloor;
    // Soft transition width prevents harsh digital banding on faces and sky gradients
    float edgeWidth = mix(0.24, 0.09, cAmt);
    float celFrac = smoothstep(0.5 - edgeWidth, 0.5 + edgeWidth, frac);
    float qLuma = (qFloor + celFrac) / levels;
    float celBlend = mix(0.45, 0.88, cAmt);
    float targetLuma = mix(pLuma, qLuma, celBlend);
    vec3 cel = painted * (targetLuma / max(pLuma, 0.02));
    cel = clamp(cel, 0.0, 1.0);

    // 4) Studio color grading: vivid anime palette with natural skin & emerald turf balance
    float cMax = max(cel.r, max(cel.g, cel.b));
    float cMin = min(cel.r, min(cel.g, cel.b));
    float cSat = cMax - cMin;
    float skinMask = smoothstep(0.02, 0.14, cel.r - cel.g) * smoothstep(0.0, 0.11, cel.g - cel.b);
    float turfMask = smoothstep(0.02, 0.14, cel.g - max(cel.r, cel.b));
    float satBoost = (u_saturation + u_vibrance * (1.0 - cSat) * (1.0 - 0.58 * skinMask)) * mix(1.02, 1.18, cAmt);
    cel = mix(vec3(targetLuma), cel, satBoost);
    // Warm sunlit highlights + cool indigo-tinted shadows (classic anime broadcast palette)
    vec3 coolShadow = vec3(0.90, 0.94, 1.09);
    vec3 warmHighlight = vec3(1.06, 1.02, 0.95);
    float shadowMask = (1.0 - smoothstep(0.06, 0.52, targetLuma)) * mix(0.18, 0.42, cAmt);
    float hiMask = smoothstep(0.58, 0.94, targetLuma) * mix(0.12, 0.28, cAmt);
    cel = mix(cel, cel * coolShadow, shadowMask);
    cel = mix(cel, cel * warmHighlight, hiMask);
    // Crisp stadium turf greens without neon clipping
    cel.g = mix(cel.g, clamp(cel.g * 1.05, 0.0, 1.0), turfMask * 0.45);
    // Contrast calibration honoring the HDR slider
    cel = clamp(((cel - 0.5) * mix(1.04, u_contrast, 0.72) + 0.5) * u_brightness, 0.0, 1.0);

    // 5) Subtle comic shadow halftone (only at strong pro/max levels inside deep shadows)
    if (cAmt > 0.7) {
      vec2 dotCell = fract((gl_FragCoord.xy / max(1.0, 5.2)) * vec2(0.86, 1.0)) - 0.5;
      float dotDist = length(dotCell);
      float dotMask = 1.0 - smoothstep(0.16, 0.28, dotDist);
      float deepShadow = (1.0 - smoothstep(0.08, 0.30, targetLuma)) * smoothstep(0.7, 1.0, cAmt);
      cel *= 1.0 - dotMask * deepShadow * 0.10;
    }

    // 6) Clean studio ink outlines from multi-channel Sobel on slightly smoothed taps
    vec2 inkOff = texel * mix(1.05, 1.48, cAmt);
    vec3 tl = texture(u_tex, clamp(uv + vec2(-inkOff.x, -inkOff.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 tc = texture(u_tex, clamp(uv + vec2(0.0, -inkOff.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 tr = texture(u_tex, clamp(uv + vec2(inkOff.x, -inkOff.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 ml = texture(u_tex, clamp(uv + vec2(-inkOff.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
    vec3 mr = texture(u_tex, clamp(uv + vec2(inkOff.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
    vec3 bl = texture(u_tex, clamp(uv + vec2(-inkOff.x, inkOff.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 bc = texture(u_tex, clamp(uv + vec2(0.0, inkOff.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 br = texture(u_tex, clamp(uv + vec2(inkOff.x, inkOff.y), vec2(0.0), vec2(1.0))).rgb;

    vec3 gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    vec3 gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float edgeLuma = length(vec2(calcLuma(gx), calcLuma(gy)));
    float edgeChroma = (length(gx) + length(gy)) * 0.34;
    float edgeMag = max(edgeLuma, edgeChroma);

    // Sharpness slider adjusts ink sensitivity so users can dial thicker or finer line art
    float sharpDrive = clamp(u_sharpen / 0.72, 0.45, 1.85);
    float edgeLow = mix(0.24, 0.145, cAmt) / sharpDrive;
    float edgeHigh = edgeLow + mix(0.18, 0.115, cAmt);
    float inkMask = smoothstep(edgeLow, edgeHigh, edgeMag);
    // Suppress speckled black lines inside noisy mid-pitch grass while keeping jerseys/lines crisp
    float turfNoiseGuard = 1.0 - turfMask * (1.0 - smoothstep(edgeLow * 1.45, edgeHigh * 1.45, edgeMag)) * 0.65;
    // Slight protection on bright stadium floodlights / scoreboard whites
    float highlightGuard = 1.0 - smoothstep(0.90, 1.0, cMax) * 0.45;
    float inkAlpha = clamp(inkMask * turfNoiseGuard * highlightGuard * mix(0.55, 0.90, cAmt), 0.0, 0.92);

    // Rich dark charcoal-indigo studio ink (never harsh flat #000)
    vec3 inkColor = vec3(0.075, 0.072, 0.115);
    vec3 finalCartoon = mix(cel, inkColor, inkAlpha);

    // Crisp cel specular rim highlight on top bright accents (ball, jerseys, stadium lights)
    float specRim = smoothstep(0.84, 0.96, targetLuma) * (1.0 - inkAlpha) * mix(0.03, 0.08, cAmt);
    finalCartoon = clamp(finalCartoon + vec3(specRim, specRim * 0.98, specRim * 0.92), 0.0, 1.0);

    outColor = vec4(finalCartoon, 1.0);
    return;
  }

  // 3) Synthetic HDR inverse tone-mapping + shadow lift preserving pure OLED blacks
  float luma = calcLuma(sharpened);
  vec3 hdr = sharpened;
  // Toe shadow lift (0.0 stays 0.0 so OLED black bars & night shadows stay clean)
  hdr += u_shadowLift * 0.28 * hdr * (1.0 - hdr) * (1.0 - luma);
  // Highlight shoulder rolloff to preserve bright jerseys/lights
  vec3 over = max(hdr - vec3(0.72), vec3(0.0));
  hdr = hdr / (vec3(1.0) + over * (0.35 * u_hdrTone));
  // Cinematic S-curve blend
  vec3 sCurve = smoothstep(0.0, 1.0, hdr);
  hdr = mix(hdr, sCurve, u_hdrTone * 0.42);
  // Contrast & brightness calibration
  hdr = clamp(((hdr - 0.5) * u_contrast + 0.5) * u_brightness, 0.0, 1.0);

  // 4) Selective vibrance with skin-tone protection and turf/jersey separation
  float cMax = max(hdr.r, max(hdr.g, hdr.b));
  float cMin = min(hdr.r, min(hdr.g, hdr.b));
  float sat = cMax - cMin;
  float postLuma = calcLuma(hdr);

  // Detect warm skin-tone range (R > G > B) so cinema faces remain natural
  float skinMask = smoothstep(0.0, 0.14, hdr.r - hdr.g) * smoothstep(0.0, 0.12, hdr.g - hdr.b);
  float vibranceProtect = 1.0 - 0.62 * u_skinProtect * skinMask;

  // Mild midtone green/cyan micro-separation for football broadcasts
  float turfMask = smoothstep(0.02, 0.15, hdr.g - max(hdr.r, hdr.b));
  hdr.g = clamp(hdr.g * (1.0 + 0.03 * u_turfPop * turfMask), 0.0, 1.0);

  float satFactor = u_saturation + u_vibrance * (1.0 - sat) * vibranceProtect;
  vec3 finalColor = clamp(mix(vec3(postLuma), hdr, satFactor), 0.0, 1.0);

  outColor = vec4(finalColor, 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const SOFTWARE_WEBGL_RENDERER_RE =
  /swiftshader|llvmpipe|softpipe|subzero|microsoft basic render/i;

function isSoftwareWebGlRenderer(gl: WebGL2RenderingContext): boolean {
  try {
    const renderer = String(gl.getParameter(gl.RENDERER) || '');
    if (SOFTWARE_WEBGL_RENDERER_RE.test(renderer)) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const unmasked = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (SOFTWARE_WEBGL_RENDERER_RE.test(unmasked)) return true;
    }
  } catch {
    // ignore debug extension errors
  }
  return false;
}

export const WebGlVideoEnhancerCanvas: React.FC<WebGlVideoEnhancerCanvasProps> = ({
  videoRef,
  params,
  aspectMode,
  splitView,
  splitPercent,
  pausedByThermal = false,
  onEngineReady,
  onEngineFallback,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);

  const latestPropsRef = useRef({
    params,
    aspectMode,
    splitView,
    splitPercent,
    pausedByThermal,
    onEngineReady,
    onEngineFallback,
  });
  latestPropsRef.current = {
    params,
    aspectMode,
    splitView,
    splitPercent,
    pausedByThermal,
    onEngineReady,
    onEngineFallback,
  };

  const renderOnceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      desynchronized: true,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
    });

    if (!gl || isSoftwareWebGlRenderer(gl)) {
      latestPropsRef.current.onEngineFallback('webgl_unsupported');
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      latestPropsRef.current.onEngineFallback('webgl_unsupported');
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      latestPropsRef.current.onEngineFallback('webgl_unsupported');
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      latestPropsRef.current.onEngineFallback('webgl_unsupported');
      return;
    }

    gl.useProgram(program);

    // Fullscreen quad
    const quadBuffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const uniforms = {
      tex: gl.getUniformLocation(program, 'u_tex'),
      texSize: gl.getUniformLocation(program, 'u_texSize'),
      quadScale: gl.getUniformLocation(program, 'u_quadScale'),
      sharpen: gl.getUniformLocation(program, 'u_sharpen'),
      hdrTone: gl.getUniformLocation(program, 'u_hdrTone'),
      shadowLift: gl.getUniformLocation(program, 'u_shadowLift'),
      deblock: gl.getUniformLocation(program, 'u_deblock'),
      vibrance: gl.getUniformLocation(program, 'u_vibrance'),
      contrast: gl.getUniformLocation(program, 'u_contrast'),
      brightness: gl.getUniformLocation(program, 'u_brightness'),
      saturation: gl.getUniformLocation(program, 'u_saturation'),
      skinProtect: gl.getUniformLocation(program, 'u_skinProtect'),
      turfPop: gl.getUniformLocation(program, 'u_turfPop'),
      dehaze: gl.getUniformLocation(program, 'u_dehaze'),
      cartoon: gl.getUniformLocation(program, 'u_cartoon'),
      splitEnabled: gl.getUniformLocation(program, 'u_splitEnabled'),
      splitX: gl.getUniformLocation(program, 'u_splitX'),
    };
    gl.uniform1i(uniforms.tex, 0);

    let disposed = false;
    let rafId: number | null = null;
    let markedReady = false;
    let slowFramesStreak = 0;
    let lastFrameAt = 0;
    let cssWidth = Math.max(1, canvas.clientWidth || 1);
    let cssHeight = Math.max(1, canvas.clientHeight || 1);

    const syncCanvasBackingSize = () => {
      // Use clientWidth/clientHeight (pre-CSS-transform layout box) so rotated fullscreen
      // containers (transform: rotate(90deg)) keep landscape dimensions instead of swapped
      // post-transform getBoundingClientRect() bounds.
      let nextCssWidth = Math.round(canvas.clientWidth || canvas.offsetWidth || 0);
      let nextCssHeight = Math.round(canvas.clientHeight || canvas.offsetHeight || 0);
      if (nextCssWidth <= 0 || nextCssHeight <= 0) {
        const rect = canvas.getBoundingClientRect();
        nextCssWidth = Math.max(1, Math.round(rect.width || 1));
        nextCssHeight = Math.max(1, Math.round(rect.height || 1));
      }
      cssWidth = Math.max(1, nextCssWidth);
      cssHeight = Math.max(1, nextCssHeight);
      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.75);
      const targetW = Math.max(2, Math.round(cssWidth * dpr));
      const targetH = Math.max(2, Math.round(cssHeight * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    syncCanvasBackingSize();

    const drawFrame = () => {
      if (disposed) return;
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) {
        return;
      }

      const {
        params: p,
        aspectMode: mode,
        splitView: isSplit,
        splitPercent: splitPct,
      } = latestPropsRef.current;

      syncCanvasBackingSize();

      try {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
        if (!markedReady) {
          const probe = new Uint8Array(4);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
        }
      } catch {
        disposed = true;
        latestPropsRef.current.onEngineFallback('cors_tainted');
        return;
      }

      const canvasAspect = cssWidth / Math.max(1, cssHeight);
      const videoAspect = vid.videoWidth / Math.max(1, vid.videoHeight);
      let scaleX = 1;
      let scaleY = 1;
      if (mode === 'contain') {
        if (videoAspect > canvasAspect) {
          scaleY = canvasAspect / videoAspect;
        } else {
          scaleX = videoAspect / canvasAspect;
        }
      } else if (mode === 'cover') {
        if (videoAspect > canvasAspect) {
          scaleX = videoAspect / canvasAspect;
        } else {
          scaleY = canvasAspect / videoAspect;
        }
      }

      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uniforms.texSize, vid.videoWidth, vid.videoHeight);
      gl.uniform2f(uniforms.quadScale, scaleX, scaleY);
      gl.uniform1f(uniforms.sharpen, p.sharpen);
      gl.uniform1f(uniforms.hdrTone, p.hdrTone);
      gl.uniform1f(uniforms.shadowLift, p.shadowLift);
      gl.uniform1f(uniforms.deblock, p.deblock);
      gl.uniform1f(uniforms.vibrance, p.vibrance);
      gl.uniform1f(uniforms.contrast, p.contrast);
      gl.uniform1f(uniforms.brightness, p.brightness);
      gl.uniform1f(uniforms.saturation, p.saturation);
      gl.uniform1f(uniforms.skinProtect, p.skinProtect);
      gl.uniform1f(uniforms.turfPop, p.turfPop);
      gl.uniform1f(uniforms.dehaze, p.effectiveProfile === 'dehaze' ? getDehazeStrength(p.intensity) : 0);
      gl.uniform1f(uniforms.cartoon, p.effectiveProfile === 'cartoon' ? getCartoonStrength(p.intensity) : 0);
      gl.uniform1f(uniforms.splitEnabled, isSplit ? 1 : 0);
      gl.uniform1f(uniforms.splitX, Math.max(0.05, Math.min(0.95, splitPct / 100)));

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!markedReady) {
        if (gl.getError() !== gl.NO_ERROR) {
          disposed = true;
          setHasRenderedFrame(false);
          latestPropsRef.current.onEngineFallback('webgl_unsupported');
          return;
        }
        markedReady = true;
        setHasRenderedFrame(true);
        latestPropsRef.current.onEngineReady();
      }
    };

    renderOnceRef.current = drawFrame;

    const cancelLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameAt = 0;
    };

    const tick = (now: number) => {
      if (disposed) return;
      const vid = videoRef.current;
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (!vid || hidden || latestPropsRef.current.pausedByThermal) {
        rafId = null;
        return;
      }

      if (lastFrameAt > 0 && !vid.paused && !vid.ended) {
        const dt = now - lastFrameAt;
        if (dt >= 600) {
          disposed = true;
          cancelLoop();
          latestPropsRef.current.onEngineFallback('low_fps');
          return;
        }
        if (dt > 56) {
          slowFramesStreak += 1;
          if (slowFramesStreak >= 8) {
            disposed = true;
            cancelLoop();
            latestPropsRef.current.onEngineFallback('low_fps');
            return;
          }
        } else if (dt <= 42) {
          slowFramesStreak = Math.max(0, slowFramesStreak - 1);
        }
      }
      lastFrameAt = now;

      drawFrame();

      if (!vid.paused && !vid.ended) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const ensureLoopOrSingleFrame = () => {
      if (disposed) return;
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (hidden || latestPropsRef.current.pausedByThermal) {
        cancelLoop();
        return;
      }
      drawFrame();
      const vid = videoRef.current;
      if (vid && !vid.paused && !vid.ended && rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      disposed = true;
      cancelLoop();
      latestPropsRef.current.onEngineFallback('context_lost');
    };

    const handleVisibility = () => {
      if (document.hidden) {
        cancelLoop();
      } else {
        ensureLoopOrSingleFrame();
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            drawFrame();
          })
        : null;
    resizeObserver?.observe(canvas);

    canvas.addEventListener('webglcontextlost', handleContextLost);
    document.addEventListener('visibilitychange', handleVisibility);
    video.addEventListener('play', ensureLoopOrSingleFrame);
    video.addEventListener('playing', ensureLoopOrSingleFrame);
    video.addEventListener('loadeddata', ensureLoopOrSingleFrame);
    video.addEventListener('seeked', drawFrame);
    video.addEventListener('pause', drawFrame);

    ensureLoopOrSingleFrame();

    return () => {
      disposed = true;
      renderOnceRef.current = null;
      cancelLoop();
      resizeObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      document.removeEventListener('visibilitychange', handleVisibility);
      video.removeEventListener('play', ensureLoopOrSingleFrame);
      video.removeEventListener('playing', ensureLoopOrSingleFrame);
      video.removeEventListener('loadeddata', ensureLoopOrSingleFrame);
      video.removeEventListener('seeked', drawFrame);
      video.removeEventListener('pause', drawFrame);
      gl.deleteTexture(texture);
      gl.deleteBuffer(quadBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, [videoRef]);

  // Redraw immediately when user drags split slider or tweaks enhancer sliders while paused
  useEffect(() => {
    renderOnceRef.current?.();
  }, [params, aspectMode, splitView, splitPercent, pausedByThermal]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-webgl-enhancer-ready={hasRenderedFrame ? 'true' : 'false'}
      className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-150 ${
        hasRenderedFrame ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};
