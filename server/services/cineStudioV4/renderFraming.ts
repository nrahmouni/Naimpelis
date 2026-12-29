import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute } from 'node:path';
import type { Shot } from './types.ts';

// One local decoder, no network sources. Sample across the entire shot and only
// recommend a crop for the primary subject, with a visual-saliency fallback.
const detector = `
import sys,json,cv2,os
import numpy as np
cv2.setNumThreads(1)
file=sys.argv[1]
if not os.path.isfile(file): sys.exit(1)
cap=cv2.VideoCapture(file,cv2.CAP_FFMPEG)
assert cap.isOpened()
roots=[]
for root in (getattr(getattr(cv2,"data",None),"haarcascades",None),"/usr/share/opencv4/haarcascades","/usr/share/opencv/haarcascades"):
    if root and root not in roots: roots.append(root)
models=[]
for name,profile in (("haarcascade_frontalface_default.xml",False),("haarcascade_frontalface_alt2.xml",False),("haarcascade_profileface.xml",True)):
    for root in roots:
        path=os.path.join(root,name)
        if not os.path.isfile(path) or not hasattr(cv2,"CascadeClassifier"): continue
        try:
            model=cv2.CascadeClassifier(path)
            if not model.empty():
                models.append((model,profile))
                break
        except cv2.error:
            continue

def faces(gray):
    height,width=gray.shape[:2]
    enhanced=cv2.createCLAHE(clipLimit=2.0,tileGridSize=(8,8)).apply(gray)
    minimum=max(16,round(min(width,height)*0.09))
    found=[]
    for model,profile in models:
        for flipped in ((False,True) if profile else (False,)):
            image=cv2.flip(enhanced,1) if flipped else enhanced
            try:
                rects=model.detectMultiScale(image,1.1,5,minSize=(minimum,minimum))
            except cv2.error:
                continue
            for x,y,w,h in rects:
                x,y,w,h=float(x),float(y),float(w),float(h)
                if flipped: x=width-x-w
                if w<minimum or h<minimum or not 0.65<=w/h<=1.5: continue
                if x<0 or y<0 or x+w>width or y+h>height: continue
                found.append([(x+w/2)/width,(y+h/2)/height,w/width,h/height])
    return max(found,key=lambda p:p[2]*p[3]) if found else None

def saliency(gray):
    height,width=gray.shape[:2]
    smooth=cv2.GaussianBlur(gray,(5,5),0).astype(np.float32)
    gx=cv2.Sobel(smooth,cv2.CV_32F,1,0,ksize=3)
    gy=cv2.Sobel(smooth,cv2.CV_32F,0,1,ksize=3)
    gradient=cv2.magnitude(gx,gy)
    contrast=np.abs(smooth-cv2.GaussianBlur(smooth,(0,0),max(3.0,min(width,height)/10)))
    energy=gradient+2.0*contrast
    if float(np.percentile(energy,95))<12.0: return None
    yy,xx=np.mgrid[0:height,0:width].astype(np.float32)
    xx=(xx+0.5)/width
    yy=(yy+0.5)/height
    prior=0.65+0.35*np.exp(-(((xx-0.5)**2+(yy-0.5)**2)/0.32))
    energy=cv2.GaussianBlur(energy*prior,(0,0),max(2.0,min(width,height)/30))
    threshold=float(np.percentile(energy,80))
    weights=np.where(energy>=threshold,energy,0.0)
    total=float(weights.sum())
    if total<=0: return None
    x=float((weights*xx).sum()/total)
    y=float((weights*yy).sum()/total)
    return [x,y,0.16,0.18]

def sample(start,duration):
    detected=[]
    fallback=[]
    for f in (0.12,0.31,0.5,0.69,0.88):
        cap.set(cv2.CAP_PROP_POS_MSEC,start+duration*f)
        ok,img=cap.read()
        if not ok or img is None or img.size==0: continue
        gray=cv2.cvtColor(cv2.resize(img,(416,max(1,round(img.shape[0]*416/img.shape[1])))),cv2.COLOR_BGR2GRAY)
        face=faces(gray)
        if face is not None: detected.append(face)
        region=saliency(gray)
        if region is not None: fallback.append(region)
    if len(detected)>=2: return detected
    return fallback

try:
    print(json.dumps([sample(*args) for args in json.loads(sys.argv[2])]))
finally:
    cap.release()
`;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function safeZoom(points: number[][]) {
  if (
    points.length < 2 ||
    points.length > 5 ||
    points.some(
      (p) =>
        !Array.isArray(p) ||
        p.length !== 4 ||
        !p.every(Number.isFinite) ||
        p[0] < 0 ||
        p[0] > 1 ||
        p[1] < 0 ||
        p[1] > 1 ||
        p[2] <= 0 ||
        p[3] <= 0,
    )
  )
    return '';

  const center = (items: number[][]) => [0, 1].map((i) => median(items.map((p) => p[i])));
  const [mx, my] = center(points);
  const consensus = points.filter(([a, b]) => Math.abs(a - mx) <= 0.15 && Math.abs(b - my) <= 0.15);
  if (consensus.length < points.length) {
    // Ignore occasional outliers only when a strong majority remains.
    if (consensus.length < 3 || consensus.length <= points.length / 2) return '';
  }
  if (consensus.some(([, , w, h]) => w > 0.56 || h > 0.62)) return '';

  const [x, y] = center(consensus);
  const clamp = (v: number) => Math.max(0, Math.min(0.14, v));
  let left = clamp(x - 0.43);
  let top = clamp(y - 0.4);

  // Shift the crop just enough to retain every consistent subject and its margin.
  const minX = Math.min(...consensus.map(([a, , w]) => a - w * 0.65));
  const maxX = Math.max(...consensus.map(([a, , w]) => a + w * 0.65));
  const minY = Math.min(...consensus.map(([, b, , h]) => b - h * 0.65));
  const maxY = Math.max(...consensus.map(([, b, , h]) => b + h * 0.65));
  if (minX < 0 || minY < 0 || maxX > 1 || maxY > 1 || maxX - minX > 0.86 || maxY - minY > 0.86)
    return '';
  if (minX < left) left = clamp(minX);
  if (maxX > left + 0.86) left = clamp(maxX - 0.86);
  if (minY < top) top = clamp(minY);
  if (maxY > top + 0.86) top = clamp(maxY - 0.86);
  const epsilon = 1e-9;
  if (
    minX < left - epsilon ||
    maxX > left + 0.86 + epsilon ||
    minY < top - epsilon ||
    maxY > top + 0.86 + epsilon
  )
    return '';
  return `crop=trunc(iw*0.43)*2:trunc(ih*0.43)*2:iw*${left.toFixed(5)}:ih*${top.toFixed(5)},`;
}

/**
 * Recorte vertical 9:16 real cuando el origen es más ancho que alto.
 * Usa el centro normalizado del sujeto (mismo consenso que `safeZoom`) para
 * centrar el crop sin temblores. Si el origen ya es vertical o no hay sujeto
 * fiable devuelve '' (se mantiene el encuadre híbrido con fondo difuminado).
 */
export function verticalCrop(points: number[][], sourceRatio: number): string {
  if (!(sourceRatio >= 1.2)) return '';
  if (
    points.length < 2 ||
    points.some(
      (p) =>
        !Array.isArray(p) ||
        p.length !== 4 ||
        !p.every(Number.isFinite) ||
        p[0] < 0 ||
        p[0] > 1 ||
        p[1] < 0 ||
        p[1] > 1 ||
        p[2] <= 0 ||
        p[3] <= 0,
    )
  )
    return '';
  const sortedX = points.map((p) => p[0]).sort((a, b) => a - b);
  const cx = sortedX[Math.floor(sortedX.length / 2)];
  // Ancho del crop 9:16 en fracción del alto → en fracción del ancho es (9/16)/ratio.
  const cropW = Math.min(1, 9 / 16 / sourceRatio);
  const minX = Math.max(0, Math.min(1 - cropW, cx - cropW / 2));
  return (
    `crop=w='trunc(ih*9/16)/2*2':h='trunc(ih/2)*2':` +
    `x='trunc(min(max(iw*${minX.toFixed(5)},0),iw-ih*9/16))':y='trunc((ih-trunc(ih/2)*2)/2)',`
  );
}

/** Anade un micro-zoom de acercamiento 1.0 → 1.06 por toma, centrado. */
export function microZoom(durationMs: number): string {
  const frames = Math.max(1, Math.round((durationMs / 1000) * 30));
  return (
    `zoompan=z='min(1.06,1+0.06*on/${frames})':` +
    `x='trunc((iw-iw/zoom)/2)/2*2':y='trunc((ih-ih/zoom)/2)/2*2':d=1:s=1080x1920:fps=30,`
  );
}

export async function framingDetection(file: string, shots: Shot[], signal: AbortSignal) {
  if (!isAbsolute(file)) return [] as number[][][];
  try {
    const { stdout } = await promisify(execFile)(
      process.env.CINESTUDIO_V4_PYTHON || 'python3',
      ['-c', detector, file, JSON.stringify(shots.map((s) => [s.startMs, s.durationMs]))],
      { signal, timeout: 60000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024, encoding: 'utf8' },
    );
    return JSON.parse(stdout) as number[][][];
  } catch {
    signal.throwIfAborted();
    return [] as number[][][];
  }
}

export async function smartZoom(file: string, shots: Shot[], signal: AbortSignal) {
  return (await framingDetection(file, shots, signal)).map(safeZoom);
}
