import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute } from 'node:path';
import type { Shot } from './types.ts';

// One local decoder, no network sources. Sample across the entire shot and only
// recommend a crop for a single consistently visible subject.
const detector = `
import sys,json,cv2,os
cv2.setNumThreads(1)
file=sys.argv[1]
if not os.path.isfile(file): sys.exit(1)
cap=cv2.VideoCapture(file,cv2.CAP_FFMPEG)
root=getattr(getattr(cv2,"data",None),"haarcascades","/usr/share/opencv4/haarcascades")
model=cv2.CascadeClassifier(os.path.join(root,"haarcascade_frontalface_default.xml"))
assert cap.isOpened() and not model.empty()
def sample(start,duration):
    points=[]
    for f in (0.1,0.3,0.5,0.7,0.9):
        cap.set(cv2.CAP_PROP_POS_MSEC,start+duration*f)
        ok,img=cap.read()
        if not ok: continue
        gray=cv2.cvtColor(cv2.resize(img,(416,round(img.shape[0]*416/img.shape[1]))),cv2.COLOR_BGR2GRAY)
        rects=model.detectMultiScale(gray,1.1,4,minSize=(24,24))
        if len(rects)==0: continue
        x,y,w,h=map(float,max(rects,key=lambda r:r[2]*r[3]))
        points.append([(x+w/2)/416,(y+h/2)/len(gray),w/416,h/len(gray)])
    return points if len(points)>=3 else []
print(json.dumps([sample(*args) for args in json.loads(sys.argv[2])]))
`;

export function safeZoom(points: number[][]) {
  if (points.length < 3 || points.some((p) => p.length !== 4 || !p.every(Number.isFinite))) return '';
  const [x, y] = [0, 1].map((i) => points.reduce((s, p) => s + p[i], 0) / points.length);
  if (points.some(([a, b, w, h]) => Math.abs(a - x) > 0.15 || Math.abs(b - y) > 0.15 || w > 0.55 || h > 0.62))
    return '';
  const left = Math.max(0, Math.min(0.14, x - 0.43));
  const top = Math.max(0, Math.min(0.14, y - 0.4));
  if (
    points.some(
      ([a, b, w, h]) =>
        a - w * 0.65 < left || a + w * 0.65 > left + 0.86 || b - h * 0.65 < top || b + h * 0.65 > top + 0.86,
    )
  )
    return '';
  return `crop=trunc(iw*0.43)*2:trunc(ih*0.43)*2:iw*${left.toFixed(5)}:ih*${top.toFixed(5)},`;
}

export async function smartZoom(file: string, shots: Shot[], signal: AbortSignal) {
  if (!isAbsolute(file)) return [];
  try {
    const { stdout } = await promisify(execFile)(
      process.env.CINESTUDIO_V4_PYTHON || 'python3',
      ['-c', detector, file, JSON.stringify(shots.map((s) => [s.startMs, s.durationMs]))],
      { signal, timeout: 60000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024, encoding: 'utf8' },
    );
    return (JSON.parse(stdout) as number[][][]).map(safeZoom);
  } catch {
    signal.throwIfAborted();
    return [];
  }
}
