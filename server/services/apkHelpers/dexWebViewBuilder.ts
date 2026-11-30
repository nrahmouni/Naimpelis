import crypto from 'crypto';
import { adler32, pad4, writeUleb128 } from './androidBinaryXmlAndArsc.ts';

interface MethodRefSpec {
  cls: string;
  name: string;
  ret: string;
  params: string[];
}

export function buildWebViewMainActivityDex(launchUrl: string): Buffer {
  const MAIN_CLS = 'Lcom/naimcine/app/MainActivity;';
  const SUPER_CLS = 'Landroid/app/Activity;';
  const WVC_CLS = 'Lcom/naimcine/app/NaimWebViewClient;';
  const WVC_SUPER_CLS = 'Landroid/webkit/WebViewClient;';
  const RENDER_GONE_CLS = 'Landroid/webkit/RenderProcessGoneDetail;';
  const CHROME_CLS = 'Lcom/naimcine/app/NaimWebChromeClient;';
  const CHROME_SUPER_CLS = 'Landroid/webkit/WebChromeClient;';
  const PERM_REQ_CLS = 'Landroid/webkit/PermissionRequest;';
  const PROMPT_RES_CLS = 'Landroid/webkit/JsPromptResult;';
  const BUILD_VER_CLS = 'Landroid/os/Build$VERSION;';
  const STR_ARR_CLS = '[Ljava/lang/String;';

  const BACK_JS_URL =
    'javascript:window.__riffanAndroidBackPress&&window.__riffanAndroidBackPress()';

  const methodSpecs: MethodRefSpec[] = [
    { cls: SUPER_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'onCreate', ret: 'V', params: ['Landroid/os/Bundle;'] },
    { cls: SUPER_CLS, name: 'getWindow', ret: 'Landroid/view/Window;', params: [] },
    { cls: SUPER_CLS, name: 'setContentView', ret: 'V', params: ['Landroid/view/View;'] },
    { cls: SUPER_CLS, name: 'checkSelfPermission', ret: 'I', params: ['Ljava/lang/String;'] },
    { cls: SUPER_CLS, name: 'requestPermissions', ret: 'V', params: [STR_ARR_CLS, 'I'] },
    { cls: SUPER_CLS, name: 'onBackPressed', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'onPause', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'onResume', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'onUserLeaveHint', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'enterPictureInPictureMode', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'finish', ret: 'V', params: [] },
    { cls: 'Landroid/view/Window;', name: 'setStatusBarColor', ret: 'V', params: ['I'] },
    { cls: 'Landroid/view/Window;', name: 'setNavigationBarColor', ret: 'V', params: ['I'] },
    { cls: 'Landroid/webkit/WebView;', name: '<init>', ret: 'V', params: ['Landroid/content/Context;'] },
    { cls: 'Landroid/webkit/WebView;', name: 'setBackgroundColor', ret: 'V', params: ['I'] },
    { cls: 'Landroid/webkit/WebView;', name: 'getSettings', ret: 'Landroid/webkit/WebSettings;', params: [] },
    { cls: 'Landroid/webkit/WebView;', name: 'setWebViewClient', ret: 'V', params: ['Landroid/webkit/WebViewClient;'] },
    { cls: 'Landroid/webkit/WebView;', name: 'setWebChromeClient', ret: 'V', params: [CHROME_SUPER_CLS] },
    { cls: 'Landroid/webkit/WebView;', name: 'loadUrl', ret: 'V', params: ['Ljava/lang/String;'] },
    { cls: 'Landroid/webkit/WebView;', name: 'onResume', ret: 'V', params: [] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setJavaScriptEnabled', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setDomStorageEnabled', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setDatabaseEnabled', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setUseWideViewPort', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setLoadWithOverviewMode', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setMediaPlaybackRequiresUserGesture', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setMixedContentMode', ret: 'V', params: ['I'] },
    { cls: WVC_SUPER_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: WVC_CLS, name: '<init>', ret: 'V', params: [] },
    {
      cls: WVC_CLS,
      name: 'onRenderProcessGone',
      ret: 'Z',
      params: ['Landroid/webkit/WebView;', RENDER_GONE_CLS],
    },
    { cls: CHROME_SUPER_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: PERM_REQ_CLS, name: 'getResources', ret: STR_ARR_CLS, params: [] },
    { cls: PERM_REQ_CLS, name: 'grant', ret: 'V', params: [STR_ARR_CLS] },
    { cls: PROMPT_RES_CLS, name: 'confirm', ret: 'V', params: ['Ljava/lang/String;'] },
    { cls: 'Ljava/lang/String;', name: 'equals', ret: 'Z', params: ['Ljava/lang/Object;'] },
    { cls: CHROME_CLS, name: '<init>', ret: 'V', params: [MAIN_CLS] },
    { cls: CHROME_CLS, name: 'onPermissionRequest', ret: 'V', params: [PERM_REQ_CLS] },
    {
      cls: CHROME_CLS,
      name: 'onJsPrompt',
      ret: 'Z',
      params: [
        'Landroid/webkit/WebView;',
        'Ljava/lang/String;',
        'Ljava/lang/String;',
        'Ljava/lang/String;',
        PROMPT_RES_CLS,
      ],
    },
    { cls: MAIN_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: MAIN_CLS, name: 'onBackPressed', ret: 'V', params: [] },
    { cls: MAIN_CLS, name: 'onCreate', ret: 'V', params: ['Landroid/os/Bundle;'] },
    { cls: MAIN_CLS, name: 'onPause', ret: 'V', params: [] },
    { cls: MAIN_CLS, name: 'onResume', ret: 'V', params: [] },
    { cls: MAIN_CLS, name: 'onUserLeaveHint', ret: 'V', params: [] },
  ];

  const rawFieldSpecs = [
    { cls: MAIN_CLS, type: 'Landroid/webkit/WebView;', name: 'webView' },
    { cls: MAIN_CLS, type: 'Z', name: 'pipArmed' },
    { cls: CHROME_CLS, type: MAIN_CLS, name: 'activity' },
    { cls: BUILD_VER_CLS, type: 'I', name: 'SDK_INT' },
  ];

  const typeSet = new Set<string>([
    MAIN_CLS,
    SUPER_CLS,
    WVC_CLS,
    WVC_SUPER_CLS,
    RENDER_GONE_CLS,
    CHROME_CLS,
    CHROME_SUPER_CLS,
    BUILD_VER_CLS,
    STR_ARR_CLS,
    'Ljava/lang/Object;',
  ]);
  const stringSet = new Set<string>([
    launchUrl,
    BACK_JS_URL,
    '__riffan_pip__',
    '__riffan_pip_armed__',
    '__riffan_exit__',
    '1',
    'ok',
    'android.permission.RECORD_AUDIO',
  ]);

  const protoShorty = (ret: string, params: string[]) => {
    const ch = (t: string) => (t.length === 1 ? t : 'L');
    return ch(ret) + params.map(ch).join('');
  };

  for (const f of rawFieldSpecs) {
    typeSet.add(f.cls);
    typeSet.add(f.type);
    stringSet.add(f.cls);
    stringSet.add(f.type);
    stringSet.add(f.name);
  }

  for (const m of methodSpecs) {
    typeSet.add(m.cls);
    typeSet.add(m.ret);
    stringSet.add(m.cls);
    stringSet.add(m.ret);
    stringSet.add(m.name);
    stringSet.add(protoShorty(m.ret, m.params));
    for (const p of m.params) {
      typeSet.add(p);
      stringSet.add(p);
    }
  }
  typeSet.forEach((t) => stringSet.add(t));

  const strings = Array.from(stringSet).sort((a, b) =>
    Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))
  );
  const strIdx = new Map<string, number>();
  strings.forEach((s, i) => strIdx.set(s, i));

  const types = Array.from(typeSet).sort((a, b) => strIdx.get(a)! - strIdx.get(b)!);
  const typeIdx = new Map<string, number>();
  types.forEach((t, i) => typeIdx.set(t, i));

  const fieldSpecs = [...rawFieldSpecs].sort((a, b) => {
    const cDiff = typeIdx.get(a.cls)! - typeIdx.get(b.cls)!;
    if (cDiff !== 0) return cDiff;
    const nDiff = strIdx.get(a.name)! - strIdx.get(b.name)!;
    if (nDiff !== 0) return nDiff;
    return typeIdx.get(a.type)! - typeIdx.get(b.type)!;
  });
  const fId = (cls: string, name: string): number => {
    const found = fieldSpecs.findIndex((f) => f.cls === cls && f.name === name);
    if (found < 0) throw new Error(`Missing DEX field ${cls}.${name}`);
    return found;
  };

  const protoMap = new Map<string, { shorty: string; ret: string; params: string[] }>();
  for (const m of methodSpecs) {
    const key = `${m.ret}(${m.params.join(',')})`;
    if (!protoMap.has(key)) {
      protoMap.set(key, { shorty: protoShorty(m.ret, m.params), ret: m.ret, params: m.params });
    }
  }
  const protos = Array.from(protoMap.entries())
    .sort(([, a], [, b]) => {
      const rDiff = typeIdx.get(a.ret)! - typeIdx.get(b.ret)!;
      if (rDiff !== 0) return rDiff;
      const minLen = Math.min(a.params.length, b.params.length);
      for (let i = 0; i < minLen; i++) {
        const pDiff = typeIdx.get(a.params[i])! - typeIdx.get(b.params[i])!;
        if (pDiff !== 0) return pDiff;
      }
      return a.params.length - b.params.length;
    })
    .map(([key, val]) => ({ key, ...val }));
  const protoIdx = new Map<string, number>();
  protos.forEach((p, i) => protoIdx.set(p.key, i));

  const methods = [...methodSpecs].sort((a, b) => {
    const cDiff = typeIdx.get(a.cls)! - typeIdx.get(b.cls)!;
    if (cDiff !== 0) return cDiff;
    const nDiff = strIdx.get(a.name)! - strIdx.get(b.name)!;
    if (nDiff !== 0) return nDiff;
    const pa = protoIdx.get(`${a.ret}(${a.params.join(',')})`)!;
    const pb = protoIdx.get(`${b.ret}(${b.params.join(',')})`)!;
    return pa - pb;
  });
  const mId = (cls: string, name: string, ret: string, params: string[] = []): number => {
    const pKey = `${ret}(${params.join(',')})`;
    const found = methods.findIndex(
      (m) => m.cls === cls && m.name === name && `${m.ret}(${m.params.join(',')})` === pKey
    );
    if (found < 0) throw new Error(`Missing DEX method ${cls}.${name}${pKey}`);
    return found;
  };

  const emitU16 = (arr: number[], val: number) => {
    arr.push(val & 0xffff);
  };
  const invoke35c = (arr: number[], opcode: number, methodIndex: number, regs: number[]) => {
    const count = regs.length;
    const reg4 = regs[4] ?? 0;
    emitU16(arr, (opcode & 0xff) | (count << 12) | (reg4 << 8));
    emitU16(arr, methodIndex);
    const r0 = regs[0] ?? 0;
    const r1 = regs[1] ?? 0;
    const r2 = regs[2] ?? 0;
    const r3 = regs[3] ?? 0;
    emitU16(arr, r0 | (r1 << 4) | (r2 << 8) | (r3 << 12));
  };

  const mainWebViewFieldIdx = fId(MAIN_CLS, 'webView');
  const mainPipArmedFieldIdx = fId(MAIN_CLS, 'pipArmed');
  const chromeActivityFieldIdx = fId(CHROME_CLS, 'activity');
  const sdkIntFieldIdx = fId(BUILD_VER_CLS, 'SDK_INT');

  // Method 1: MainActivity.<init>()V
  const initInsns: number[] = [];
  invoke35c(initInsns, 0x70, mId(SUPER_CLS, '<init>', 'V'), [0]);
  emitU16(initInsns, 0x000e);

  // Method 2: MainActivity.onCreate(Bundle)V
  const onCreateInsns: number[] = [];
  invoke35c(onCreateInsns, 0x6f, mId(SUPER_CLS, 'onCreate', 'V', ['Landroid/os/Bundle;']), [4, 5]);
  const onCreateTryStart = onCreateInsns.length;
  emitU16(onCreateInsns, 0x0022);
  emitU16(onCreateInsns, typeIdx.get('Landroid/webkit/WebView;')!);
  invoke35c(onCreateInsns, 0x70, mId('Landroid/webkit/WebView;', '<init>', 'V', ['Landroid/content/Context;']), [0, 4]);
  // Store WebView instance into this.webView: iput-object v0, v4
  emitU16(onCreateInsns, 0x405b);
  emitU16(onCreateInsns, mainWebViewFieldIdx);
  emitU16(onCreateInsns, 0x0114);
  emitU16(onCreateInsns, 0x0000);
  emitU16(onCreateInsns, 0xff00);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebView;', 'setBackgroundColor', 'V', ['I']), [0, 1]);
  invoke35c(onCreateInsns, 0x6e, mId(SUPER_CLS, 'getWindow', 'Landroid/view/Window;'), [4]);
  emitU16(onCreateInsns, 0x020c);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/view/Window;', 'setStatusBarColor', 'V', ['I']), [2, 1]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/view/Window;', 'setNavigationBarColor', 'V', ['I']), [2, 1]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebView;', 'getSettings', 'Landroid/webkit/WebSettings;'), [0]);
  emitU16(onCreateInsns, 0x020c);
  emitU16(onCreateInsns, 0x1312);
  emitU16(onCreateInsns, 0x0112);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setJavaScriptEnabled', 'V', ['Z']), [2, 3]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setDomStorageEnabled', 'V', ['Z']), [2, 3]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setDatabaseEnabled', 'V', ['Z']), [2, 3]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setUseWideViewPort', 'V', ['Z']), [2, 3]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setLoadWithOverviewMode', 'V', ['Z']), [2, 1]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setMediaPlaybackRequiresUserGesture', 'V', ['Z']), [2, 1]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebSettings;', 'setMixedContentMode', 'V', ['I']), [2, 1]);
  emitU16(onCreateInsns, 0x0222);
  emitU16(onCreateInsns, typeIdx.get(WVC_CLS)!);
  invoke35c(onCreateInsns, 0x70, mId(WVC_CLS, '<init>', 'V'), [2]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebView;', 'setWebViewClient', 'V', [WVC_SUPER_CLS]), [0, 2]);
  emitU16(onCreateInsns, 0x0222);
  emitU16(onCreateInsns, typeIdx.get(CHROME_CLS)!);
  invoke35c(onCreateInsns, 0x70, mId(CHROME_CLS, '<init>', 'V', [MAIN_CLS]), [2, 4]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebView;', 'setWebChromeClient', 'V', [CHROME_SUPER_CLS]), [0, 2]);
  emitU16(onCreateInsns, 0x021a);
  emitU16(onCreateInsns, strIdx.get(launchUrl)!);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/webkit/WebView;', 'loadUrl', 'V', ['Ljava/lang/String;']), [0, 2]);
  invoke35c(onCreateInsns, 0x6e, mId(SUPER_CLS, 'setContentView', 'V', ['Landroid/view/View;']), [4, 0]);
  emitU16(onCreateInsns, 0x011a);
  emitU16(onCreateInsns, strIdx.get('android.permission.RECORD_AUDIO')!);
  invoke35c(onCreateInsns, 0x6e, mId(SUPER_CLS, 'checkSelfPermission', 'I', ['Ljava/lang/String;']), [4, 1]);
  emitU16(onCreateInsns, 0x000a);
  const ifGrantedIdx = onCreateInsns.length;
  emitU16(onCreateInsns, 0x0038);
  emitU16(onCreateInsns, 0);
  emitU16(onCreateInsns, 0x1012);
  emitU16(onCreateInsns, 0x0212);
  emitU16(onCreateInsns, 0x0323);
  emitU16(onCreateInsns, typeIdx.get(STR_ARR_CLS)!);
  emitU16(onCreateInsns, 0x014d);
  emitU16(onCreateInsns, 0x0203);
  emitU16(onCreateInsns, 0x0013);
  emitU16(onCreateInsns, 101);
  invoke35c(onCreateInsns, 0x6e, mId(SUPER_CLS, 'requestPermissions', 'V', [STR_ARR_CLS, 'I']), [4, 3, 0]);
  const grantedTargetIdx = onCreateInsns.length;
  onCreateInsns[ifGrantedIdx + 1] = (grantedTargetIdx - ifGrantedIdx) & 0xffff;
  emitU16(onCreateInsns, 0x000e); // return-void
  const onCreateTryEnd = onCreateInsns.length;
  const onCreateCatchAddr = onCreateInsns.length;
  emitU16(onCreateInsns, 0x000d); // move-exception v0
  emitU16(onCreateInsns, 0x000e); // return-void

  // Method 3: NaimWebChromeClient.<init>(MainActivity)V
  // v0 = this, v1 = activity
  const chromeInitInsns: number[] = [];
  invoke35c(chromeInitInsns, 0x70, mId(CHROME_SUPER_CLS, '<init>', 'V'), [0]);
  emitU16(chromeInitInsns, 0x015b); // iput-object v1, v0, chromeActivityFieldIdx
  emitU16(chromeInitInsns, chromeActivityFieldIdx);
  emitU16(chromeInitInsns, 0x000e);

  // Method 4: NaimWebChromeClient.onPermissionRequest(PermissionRequest)V
  const chromePermInsns: number[] = [];
  const chromePermTryStart = chromePermInsns.length;
  const ifNullReqIdx = chromePermInsns.length;
  emitU16(chromePermInsns, 0x0238);
  emitU16(chromePermInsns, 0);
  invoke35c(chromePermInsns, 0x6e, mId(PERM_REQ_CLS, 'getResources', STR_ARR_CLS), [2]);
  emitU16(chromePermInsns, 0x000c);
  const ifNullResIdx = chromePermInsns.length;
  emitU16(chromePermInsns, 0x0038);
  emitU16(chromePermInsns, 0);
  invoke35c(chromePermInsns, 0x6e, mId(PERM_REQ_CLS, 'grant', 'V', [STR_ARR_CLS]), [2, 0]);
  const permRetIdx = chromePermInsns.length;
  chromePermInsns[ifNullReqIdx + 1] = (permRetIdx - ifNullReqIdx) & 0xffff;
  chromePermInsns[ifNullResIdx + 1] = (permRetIdx - ifNullResIdx) & 0xffff;
  emitU16(chromePermInsns, 0x000e);
  const chromePermTryEnd = chromePermInsns.length;
  const chromePermCatchAddr = chromePermInsns.length;
  emitU16(chromePermInsns, 0x000d); // move-exception v0
  emitU16(chromePermInsns, 0x000e); // return-void

  // Method 5: NaimWebChromeClient.onJsPrompt(WebView, String, String, String, JsPromptResult)Z
  // v0,v1 local; v2=this, v3=webView, v4=url, v5=message, v6=defaultValue, v7=result
  const chromePromptInsns: number[] = [];
  const chromePromptTryStart = chromePromptInsns.length;
  const ifNullMsgIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0538); // if-eqz v5, +retFalse
  emitU16(chromePromptInsns, 0);
  emitU16(chromePromptInsns, 0x001a); // const-string v0, "__riffan_pip__"
  emitU16(chromePromptInsns, strIdx.get('__riffan_pip__')!);
  invoke35c(chromePromptInsns, 0x6e, mId('Ljava/lang/String;', 'equals', 'Z', ['Ljava/lang/Object;']), [0, 5]);
  emitU16(chromePromptInsns, 0x000a); // move-result v0
  const ifNotPipIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +checkExit
  emitU16(chromePromptInsns, 0);
  emitU16(chromePromptInsns, 0x0060); // sget v0, Build$VERSION.SDK_INT
  emitU16(chromePromptInsns, sdkIntFieldIdx);
  emitU16(chromePromptInsns, 0x0113); // const/16 v1, 24
  emitU16(chromePromptInsns, 24);
  const ifOldSdkIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x1034); // if-lt v0, v1, +afterPip
  emitU16(chromePromptInsns, 0);
  emitU16(chromePromptInsns, 0x2054); // iget-object v0, v2, activity
  emitU16(chromePromptInsns, chromeActivityFieldIdx);
  const ifNullActPipIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +afterPip
  emitU16(chromePromptInsns, 0);
  invoke35c(chromePromptInsns, 0x6e, mId(SUPER_CLS, 'enterPictureInPictureMode', 'V'), [0]);
  const afterPipIdx = chromePromptInsns.length;
  chromePromptInsns[ifOldSdkIdx + 1] = (afterPipIdx - ifOldSdkIdx) & 0xffff;
  chromePromptInsns[ifNullActPipIdx + 1] = (afterPipIdx - ifNullActPipIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x001a); // const-string v0, "ok"
  emitU16(chromePromptInsns, strIdx.get('ok')!);
  invoke35c(chromePromptInsns, 0x6e, mId(PROMPT_RES_CLS, 'confirm', 'V', ['Ljava/lang/String;']), [7, 0]);
  emitU16(chromePromptInsns, 0x1012); // const/4 v0, 1
  emitU16(chromePromptInsns, 0x000f); // return v0

  const checkExitIdx = chromePromptInsns.length;
  chromePromptInsns[ifNotPipIdx + 1] = (checkExitIdx - ifNotPipIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x001a); // const-string v0, "__riffan_exit__"
  emitU16(chromePromptInsns, strIdx.get('__riffan_exit__')!);
  invoke35c(chromePromptInsns, 0x6e, mId('Ljava/lang/String;', 'equals', 'Z', ['Ljava/lang/Object;']), [0, 5]);
  emitU16(chromePromptInsns, 0x000a); // move-result v0
  const ifNotExitIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +checkArmed
  emitU16(chromePromptInsns, 0);
  emitU16(chromePromptInsns, 0x2054); // iget-object v0, v2, activity
  emitU16(chromePromptInsns, chromeActivityFieldIdx);
  const ifNullActExitIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +afterExit
  emitU16(chromePromptInsns, 0);
  invoke35c(chromePromptInsns, 0x6e, mId(SUPER_CLS, 'finish', 'V'), [0]);
  const afterExitIdx = chromePromptInsns.length;
  chromePromptInsns[ifNullActExitIdx + 1] = (afterExitIdx - ifNullActExitIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x001a); // const-string v0, "ok"
  emitU16(chromePromptInsns, strIdx.get('ok')!);
  invoke35c(chromePromptInsns, 0x6e, mId(PROMPT_RES_CLS, 'confirm', 'V', ['Ljava/lang/String;']), [7, 0]);
  emitU16(chromePromptInsns, 0x1012); // const/4 v0, 1
  emitU16(chromePromptInsns, 0x000f); // return v0

  const checkArmedIdx = chromePromptInsns.length;
  chromePromptInsns[ifNotExitIdx + 1] = (checkArmedIdx - ifNotExitIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x001a); // const-string v0, "__riffan_pip_armed__"
  emitU16(chromePromptInsns, strIdx.get('__riffan_pip_armed__')!);
  invoke35c(chromePromptInsns, 0x6e, mId('Ljava/lang/String;', 'equals', 'Z', ['Ljava/lang/Object;']), [0, 5]);
  emitU16(chromePromptInsns, 0x000a); // move-result v0
  const ifNotArmedIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +retFalse
  emitU16(chromePromptInsns, 0);
  emitU16(chromePromptInsns, 0x2054); // iget-object v0, v2, activity
  emitU16(chromePromptInsns, chromeActivityFieldIdx);
  const ifNullActArmIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +afterArm
  emitU16(chromePromptInsns, 0);
  emitU16(chromePromptInsns, 0x011a); // const-string v1, "1"
  emitU16(chromePromptInsns, strIdx.get('1')!);
  invoke35c(chromePromptInsns, 0x6e, mId('Ljava/lang/String;', 'equals', 'Z', ['Ljava/lang/Object;']), [1, 6]);
  emitU16(chromePromptInsns, 0x010a); // move-result v1
  emitU16(chromePromptInsns, 0x015c); // iput-boolean v1, v0, pipArmed
  emitU16(chromePromptInsns, mainPipArmedFieldIdx);
  const afterArmIdx = chromePromptInsns.length;
  chromePromptInsns[ifNullActArmIdx + 1] = (afterArmIdx - ifNullActArmIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x001a); // const-string v0, "ok"
  emitU16(chromePromptInsns, strIdx.get('ok')!);
  invoke35c(chromePromptInsns, 0x6e, mId(PROMPT_RES_CLS, 'confirm', 'V', ['Ljava/lang/String;']), [7, 0]);
  emitU16(chromePromptInsns, 0x1012); // const/4 v0, 1
  emitU16(chromePromptInsns, 0x000f); // return v0

  const retFalseIdx = chromePromptInsns.length;
  chromePromptInsns[ifNullMsgIdx + 1] = (retFalseIdx - ifNullMsgIdx) & 0xffff;
  chromePromptInsns[ifNotArmedIdx + 1] = (retFalseIdx - ifNotArmedIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x0012); // const/4 v0, 0
  emitU16(chromePromptInsns, 0x000f); // return v0
  const chromePromptTryEnd = chromePromptInsns.length;
  const chromePromptCatchAddr = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x000d); // move-exception v0
  emitU16(chromePromptInsns, 0x0012); // const/4 v0, 0
  emitU16(chromePromptInsns, 0x000f); // return v0

  // Method 6: MainActivity.onBackPressed()V
  // Dispatch into webView JS __riffanAndroidBackPress(), falling back to super.onBackPressed() if null
  const onBackPressedInsns: number[] = [];
  const onBackTryStart = onBackPressedInsns.length;
  emitU16(onBackPressedInsns, 0x2054); // iget-object v0, v2, webView
  emitU16(onBackPressedInsns, mainWebViewFieldIdx);
  const ifNullWvIdx = onBackPressedInsns.length;
  emitU16(onBackPressedInsns, 0x0038); // if-eqz v0, +superTarget
  emitU16(onBackPressedInsns, 0);
  emitU16(onBackPressedInsns, 0x011a); // const-string v1, BACK_JS_URL
  emitU16(onBackPressedInsns, strIdx.get(BACK_JS_URL)!);
  invoke35c(onBackPressedInsns, 0x6e, mId('Landroid/webkit/WebView;', 'loadUrl', 'V', ['Ljava/lang/String;']), [0, 1]);
  emitU16(onBackPressedInsns, 0x000e); // return-void
  const superBackTargetIdx = onBackPressedInsns.length;
  onBackPressedInsns[ifNullWvIdx + 1] = (superBackTargetIdx - ifNullWvIdx) & 0xffff;
  invoke35c(onBackPressedInsns, 0x6f, mId(SUPER_CLS, 'onBackPressed', 'V'), [2]);
  emitU16(onBackPressedInsns, 0x000e); // return-void
  const onBackTryEnd = onBackPressedInsns.length;
  const onBackCatchAddr = onBackPressedInsns.length;
  emitU16(onBackPressedInsns, 0x000d); // move-exception v0
  emitU16(onBackPressedInsns, 0x000e); // return-void

  // Method 7: MainActivity.onPause()V
  // Keeps audio & HLS playback active when user minimizes or switches apps (does NOT pause WebView/timers)
  const onPauseInsns: number[] = [];
  invoke35c(onPauseInsns, 0x6f, mId(SUPER_CLS, 'onPause', 'V'), [1]);
  emitU16(onPauseInsns, 0x000e);

  // Method 8: MainActivity.onResume()V
  const onResumeInsns: number[] = [];
  invoke35c(onResumeInsns, 0x6f, mId(SUPER_CLS, 'onResume', 'V'), [1]);
  const onResumeTryStart = onResumeInsns.length;
  emitU16(onResumeInsns, 0x1054); // iget-object v0, v1, webView
  emitU16(onResumeInsns, mainWebViewFieldIdx);
  const ifNullResumeWvIdx = onResumeInsns.length;
  emitU16(onResumeInsns, 0x0038);
  emitU16(onResumeInsns, 0);
  invoke35c(onResumeInsns, 0x6e, mId('Landroid/webkit/WebView;', 'onResume', 'V'), [0]);
  const resumeRetIdx = onResumeInsns.length;
  onResumeInsns[ifNullResumeWvIdx + 1] = (resumeRetIdx - ifNullResumeWvIdx) & 0xffff;
  emitU16(onResumeInsns, 0x000e);
  const onResumeTryEnd = onResumeInsns.length;
  const onResumeCatchAddr = onResumeInsns.length;
  emitU16(onResumeInsns, 0x000d); // move-exception v0
  emitU16(onResumeInsns, 0x000e); // return-void

  // Method 9: MainActivity.onUserLeaveHint()V
  // Enters native Android PiP automatically when pipArmed is true and SDK_INT >= 26
  const onUserLeaveHintInsns: number[] = [];
  invoke35c(onUserLeaveHintInsns, 0x6f, mId(SUPER_CLS, 'onUserLeaveHint', 'V'), [2]);
  const onLeaveTryStart = onUserLeaveHintInsns.length;
  emitU16(onUserLeaveHintInsns, 0x2055); // iget-boolean v0, v2, pipArmed
  emitU16(onUserLeaveHintInsns, mainPipArmedFieldIdx);
  const ifNotPipArmedIdx = onUserLeaveHintInsns.length;
  emitU16(onUserLeaveHintInsns, 0x0038);
  emitU16(onUserLeaveHintInsns, 0);
  emitU16(onUserLeaveHintInsns, 0x0060); // sget v0, Build$VERSION.SDK_INT
  emitU16(onUserLeaveHintInsns, sdkIntFieldIdx);
  emitU16(onUserLeaveHintInsns, 0x0113); // const/16 v1, 26
  emitU16(onUserLeaveHintInsns, 26);
  const ifOldLeaveSdkIdx = onUserLeaveHintInsns.length;
  emitU16(onUserLeaveHintInsns, 0x1034); // if-lt v0, v1, +leaveDone
  emitU16(onUserLeaveHintInsns, 0);
  invoke35c(onUserLeaveHintInsns, 0x6e, mId(SUPER_CLS, 'enterPictureInPictureMode', 'V'), [2]);
  const leaveDoneIdx = onUserLeaveHintInsns.length;
  onUserLeaveHintInsns[ifNotPipArmedIdx + 1] = (leaveDoneIdx - ifNotPipArmedIdx) & 0xffff;
  onUserLeaveHintInsns[ifOldLeaveSdkIdx + 1] = (leaveDoneIdx - ifOldLeaveSdkIdx) & 0xffff;
  emitU16(onUserLeaveHintInsns, 0x000e);
  const onLeaveTryEnd = onUserLeaveHintInsns.length;
  const onLeaveCatchAddr = onUserLeaveHintInsns.length;
  emitU16(onUserLeaveHintInsns, 0x000d); // move-exception v0
  emitU16(onUserLeaveHintInsns, 0x000e); // return-void

  // Method 10: NaimWebViewClient.<init>()V (v0=this)
  const wvcInitInsns: number[] = [];
  invoke35c(wvcInitInsns, 0x70, mId(WVC_SUPER_CLS, '<init>', 'V'), [0]);
  emitU16(wvcInitInsns, 0x000e); // return-void

  // Method 11: NaimWebViewClient.onRenderProcessGone(WebView, RenderProcessGoneDetail)Z
  // Returns true so Chromium WebView renderer crashes never kill MainActivity
  const wvcRenderGoneInsns: number[] = [
    0x1012, // const/4 v0, 1
    0x000f, // return v0
  ];

  interface TryCatchSpec {
    startAddr: number;
    endAddr: number;
    handlerAddr: number;
  }

  const makeCodeItem = (
    regs: number,
    ins: number,
    outs: number,
    insns: number[],
    trySpec?: TryCatchSpec
  ): Buffer => {
    const hasTry = Boolean(trySpec && trySpec.endAddr > trySpec.startAddr);
    const triesSize = hasTry ? 1 : 0;
    const needsTwoBytePad = hasTry && insns.length % 2 === 1;
    const insnsByteLen = insns.length * 2 + (needsTwoBytePad ? 2 : 0);

    const b = Buffer.alloc(16 + insnsByteLen);
    b.writeUInt16LE(regs, 0);
    b.writeUInt16LE(ins, 2);
    b.writeUInt16LE(outs, 4);
    b.writeUInt16LE(triesSize, 6);
    b.writeUInt32LE(0, 8);
    b.writeUInt32LE(insns.length, 12);
    insns.forEach((u, i) => b.writeUInt16LE(u, 16 + i * 2));
    if (!hasTry || !trySpec) {
      return pad4(b);
    }

    const tryBuf = Buffer.alloc(8);
    tryBuf.writeUInt32LE(trySpec.startAddr, 0);
    tryBuf.writeUInt16LE(trySpec.endAddr - trySpec.startAddr, 4);
    tryBuf.writeUInt16LE(1, 6);

    const handlersBuf = Buffer.concat([
      writeUleb128(1),
      Buffer.from([0x00]),
      writeUleb128(trySpec.handlerAddr),
    ]);

    return pad4(Buffer.concat([b, tryBuf, handlersBuf]));
  };

  const initCodeItem = makeCodeItem(1, 1, 1, initInsns);
  const onCreateCodeItem = makeCodeItem(6, 2, 3, onCreateInsns, {
    startAddr: onCreateTryStart,
    endAddr: onCreateTryEnd,
    handlerAddr: onCreateCatchAddr,
  });
  const onBackPressedCodeItem = makeCodeItem(3, 1, 2, onBackPressedInsns, {
    startAddr: onBackTryStart,
    endAddr: onBackTryEnd,
    handlerAddr: onBackCatchAddr,
  });
  const onPauseCodeItem = makeCodeItem(2, 1, 1, onPauseInsns);
  const onResumeCodeItem = makeCodeItem(2, 1, 1, onResumeInsns, {
    startAddr: onResumeTryStart,
    endAddr: onResumeTryEnd,
    handlerAddr: onResumeCatchAddr,
  });
  const onUserLeaveHintCodeItem = makeCodeItem(3, 1, 1, onUserLeaveHintInsns, {
    startAddr: onLeaveTryStart,
    endAddr: onLeaveTryEnd,
    handlerAddr: onLeaveCatchAddr,
  });
  const chromeInitCodeItem = makeCodeItem(2, 2, 1, chromeInitInsns);
  const chromePermCodeItem = makeCodeItem(3, 2, 2, chromePermInsns, {
    startAddr: chromePermTryStart,
    endAddr: chromePermTryEnd,
    handlerAddr: chromePermCatchAddr,
  });
  const chromePromptCodeItem = makeCodeItem(8, 6, 2, chromePromptInsns, {
    startAddr: chromePromptTryStart,
    endAddr: chromePromptTryEnd,
    handlerAddr: chromePromptCatchAddr,
  });
  const wvcInitCodeItem = makeCodeItem(1, 1, 1, wvcInitInsns);
  const wvcRenderGoneCodeItem = makeCodeItem(4, 3, 0, wvcRenderGoneInsns);

  const CLASS_DEFS_COUNT = 3;
  const HEADER_SIZE = 0x70;
  const stringIdsOff = HEADER_SIZE;
  const stringIdsSize = strings.length * 4;
  const typeIdsOff = stringIdsOff + stringIdsSize;
  const typeIdsSize = types.length * 4;
  const protoIdsOff = typeIdsOff + typeIdsSize;
  const protoIdsSize = protos.length * 12;
  const fieldIdsOff = protoIdsOff + protoIdsSize;
  const fieldIdsSize = fieldSpecs.length * 8;
  const methodIdsOff = fieldIdsOff + fieldIdsSize;
  const methodIdsSize = methods.length * 8;
  const classDefsOff = methodIdsOff + methodIdsSize;
  const classDefsSize = CLASS_DEFS_COUNT * 32;

  let cursor = classDefsOff + classDefsSize;

  const protoParamListOff = new Map<string, number>();
  const dataChunks: Buffer[] = [];
  const pushDataAligned4 = (buf: Buffer): number => {
    const off = cursor;
    const padded = pad4(buf);
    dataChunks.push(padded);
    cursor += padded.length;
    return off;
  };
  const pushDataRaw = (buf: Buffer): number => {
    const off = cursor;
    dataChunks.push(buf);
    cursor += buf.length;
    return off;
  };

  for (const p of protos) {
    if (p.params.length === 0) {
      protoParamListOff.set(p.key, 0);
      continue;
    }
    const tl = Buffer.alloc(4 + p.params.length * 2);
    tl.writeUInt32LE(p.params.length, 0);
    p.params.forEach((pt, idx) => tl.writeUInt16LE(typeIdx.get(pt)!, 4 + idx * 2));
    protoParamListOff.set(p.key, pushDataAligned4(tl));
  }

  const initCodeOff = pushDataAligned4(initCodeItem);
  const onCreateCodeOff = pushDataAligned4(onCreateCodeItem);
  const onBackPressedCodeOff = pushDataAligned4(onBackPressedCodeItem);
  const onPauseCodeOff = pushDataAligned4(onPauseCodeItem);
  const onResumeCodeOff = pushDataAligned4(onResumeCodeItem);
  const onUserLeaveHintCodeOff = pushDataAligned4(onUserLeaveHintCodeItem);
  const chromeInitCodeOff = pushDataAligned4(chromeInitCodeItem);
  const chromePermCodeOff = pushDataAligned4(chromePermCodeItem);
  const chromePromptCodeOff = pushDataAligned4(chromePromptCodeItem);
  const wvcInitCodeOff = pushDataAligned4(wvcInitCodeItem);
  const wvcRenderGoneCodeOff = pushDataAligned4(wvcRenderGoneCodeItem);

  const stringDataOffsets: number[] = [];
  for (const s of strings) {
    const utf8 = Buffer.from(s, 'utf8');
    const item = Buffer.concat([writeUleb128(s.length), utf8, Buffer.from([0x00])]);
    stringDataOffsets.push(pushDataRaw(item));
  }

  const mInitIdx = mId(MAIN_CLS, '<init>', 'V');
  const mOnCreateIdx = mId(MAIN_CLS, 'onCreate', 'V', ['Landroid/os/Bundle;']);
  const mOnBackPressedIdx = mId(MAIN_CLS, 'onBackPressed', 'V');
  const mOnPauseIdx = mId(MAIN_CLS, 'onPause', 'V');
  const mOnResumeIdx = mId(MAIN_CLS, 'onResume', 'V');
  const mOnUserLeaveHintIdx = mId(MAIN_CLS, 'onUserLeaveHint', 'V');
  const mChromeInitIdx = mId(CHROME_CLS, '<init>', 'V', [MAIN_CLS]);
  const mChromePermIdx = mId(CHROME_CLS, 'onPermissionRequest', 'V', [PERM_REQ_CLS]);
  const mChromePromptIdx = mId(CHROME_CLS, 'onJsPrompt', 'Z', [
    'Landroid/webkit/WebView;',
    'Ljava/lang/String;',
    'Ljava/lang/String;',
    'Ljava/lang/String;',
    PROMPT_RES_CLS,
  ]);
  const mWvcInitIdx = mId(WVC_CLS, '<init>', 'V');
  const mWvcRenderGoneIdx = mId(WVC_CLS, 'onRenderProcessGone', 'Z', [
    'Landroid/webkit/WebView;',
    RENDER_GONE_CLS,
  ]);

  const mainInstanceFields = [
    { idx: mainWebViewFieldIdx, flags: 0x0001 },
    { idx: mainPipArmedFieldIdx, flags: 0x0001 },
  ].sort((a, b) => a.idx - b.idx);

  const mainVirtualMethods = [
    { idx: mOnCreateIdx, flags: 0x0004, off: onCreateCodeOff },
    { idx: mOnBackPressedIdx, flags: 0x0001, off: onBackPressedCodeOff },
    { idx: mOnPauseIdx, flags: 0x0004, off: onPauseCodeOff },
    { idx: mOnResumeIdx, flags: 0x0004, off: onResumeCodeOff },
    { idx: mOnUserLeaveHintIdx, flags: 0x0004, off: onUserLeaveHintCodeOff },
  ].sort((a, b) => a.idx - b.idx);

  const chromeVirtualMethods = [
    { idx: mChromePermIdx, flags: 0x0001, off: chromePermCodeOff },
    { idx: mChromePromptIdx, flags: 0x0001, off: chromePromptCodeOff },
  ].sort((a, b) => a.idx - b.idx);

  const encodeMethodList = (list: Array<{ idx: number; flags: number; off: number }>): Buffer[] => {
    const out: Buffer[] = [];
    let prev = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      out.push(writeUleb128(i === 0 ? m.idx : m.idx - prev));
      out.push(writeUleb128(m.flags));
      out.push(writeUleb128(m.off));
      prev = m.idx;
    }
    return out;
  };

  const mainClassDataFixed = Buffer.concat([
    writeUleb128(0),
    writeUleb128(mainInstanceFields.length),
    writeUleb128(1),
    writeUleb128(mainVirtualMethods.length),
    // instance fields (sorted & delta-encoded)
    writeUleb128(mainInstanceFields[0].idx),
    writeUleb128(mainInstanceFields[0].flags),
    writeUleb128(mainInstanceFields[1].idx - mainInstanceFields[0].idx),
    writeUleb128(mainInstanceFields[1].flags),
    // direct method: <init>
    writeUleb128(mInitIdx),
    writeUleb128(0x10001),
    writeUleb128(initCodeOff),
    // virtual methods (sorted & delta-encoded)
    ...encodeMethodList(mainVirtualMethods),
  ]);
  const mainClassDataOff = pushDataRaw(mainClassDataFixed);

  const chromeClassDataFixed = Buffer.concat([
    writeUleb128(0),
    writeUleb128(1),
    writeUleb128(1),
    writeUleb128(chromeVirtualMethods.length),
    // instance field: activity
    writeUleb128(chromeActivityFieldIdx),
    writeUleb128(0x0001),
    // direct method: <init>(MainActivity)
    writeUleb128(mChromeInitIdx),
    writeUleb128(0x10001),
    writeUleb128(chromeInitCodeOff),
    // virtual methods (sorted & delta-encoded)
    ...encodeMethodList(chromeVirtualMethods),
  ]);
  const chromeClassDataOff = pushDataRaw(chromeClassDataFixed);

  const wvcClassDataFixed = Buffer.concat([
    writeUleb128(0), // static_fields_size
    writeUleb128(0), // instance_fields_size
    writeUleb128(1), // direct_methods_size
    writeUleb128(1), // virtual_methods_size
    // direct method: <init>()
    writeUleb128(mWvcInitIdx),
    writeUleb128(0x10001),
    writeUleb128(wvcInitCodeOff),
    // virtual method: onRenderProcessGone(WebView, RenderProcessGoneDetail)Z
    writeUleb128(mWvcRenderGoneIdx),
    writeUleb128(0x0001),
    writeUleb128(wvcRenderGoneCodeOff),
  ]);
  const wvcClassDataOff = pushDataRaw(wvcClassDataFixed);

  const preMapRem = cursor % 4;
  if (preMapRem !== 0) {
    const pad = Buffer.alloc(4 - preMapRem, 0);
    dataChunks.push(pad);
    cursor += pad.length;
  }

  const mapOff = cursor;
  const mapItems: { type: number; size: number; off: number }[] = [
    { type: 0x0000, size: 1, off: 0 },
    { type: 0x0001, size: strings.length, off: stringIdsOff },
    { type: 0x0002, size: types.length, off: typeIdsOff },
    { type: 0x0003, size: protos.length, off: protoIdsOff },
    { type: 0x0004, size: fieldSpecs.length, off: fieldIdsOff },
    { type: 0x0005, size: methods.length, off: methodIdsOff },
    { type: 0x0006, size: CLASS_DEFS_COUNT, off: classDefsOff },
    {
      type: 0x1001,
      size: Array.from(protoParamListOff.values()).filter((v) => v > 0).length,
      off: Array.from(protoParamListOff.values()).find((v) => v > 0) || 0,
    },
    { type: 0x2000, size: CLASS_DEFS_COUNT, off: mainClassDataOff },
    { type: 0x2001, size: 11, off: initCodeOff },
    { type: 0x2002, size: strings.length, off: stringDataOffsets[0] },
    { type: 0x1000, size: 1, off: mapOff },
  ]
    .filter((it) => it.size > 0)
    .sort((a, b) => a.off - b.off);

  const mapBuf = Buffer.alloc(4 + mapItems.length * 12);
  mapBuf.writeUInt32LE(mapItems.length, 0);
  mapItems.forEach((it, idx) => {
    const o = 4 + idx * 12;
    mapBuf.writeUInt16LE(it.type, o);
    mapBuf.writeUInt16LE(0, o + 2);
    mapBuf.writeUInt32LE(it.size, o + 4);
    mapBuf.writeUInt32LE(it.off, o + 8);
  });
  dataChunks.push(mapBuf);
  cursor += mapBuf.length;

  const fileSize = cursor;
  const dataOff = classDefsOff + classDefsSize;
  const dataSize = fileSize - dataOff;

  const dex = Buffer.alloc(fileSize);

  Buffer.from('dex\n035\0', 'ascii').copy(dex, 0);
  dex.writeUInt32LE(fileSize, 32);
  dex.writeUInt32LE(HEADER_SIZE, 36);
  dex.writeUInt32LE(0x12345678, 40);
  dex.writeUInt32LE(0, 44);
  dex.writeUInt32LE(0, 48);
  dex.writeUInt32LE(mapOff, 52);
  dex.writeUInt32LE(strings.length, 56);
  dex.writeUInt32LE(stringIdsOff, 60);
  dex.writeUInt32LE(types.length, 64);
  dex.writeUInt32LE(typeIdsOff, 68);
  dex.writeUInt32LE(protos.length, 72);
  dex.writeUInt32LE(protoIdsOff, 76);
  dex.writeUInt32LE(fieldSpecs.length, 80);
  dex.writeUInt32LE(fieldIdsOff, 84);
  dex.writeUInt32LE(methods.length, 88);
  dex.writeUInt32LE(methodIdsOff, 92);
  dex.writeUInt32LE(CLASS_DEFS_COUNT, 96);
  dex.writeUInt32LE(classDefsOff, 100);
  dex.writeUInt32LE(dataSize, 104);
  dex.writeUInt32LE(dataOff, 108);

  stringDataOffsets.forEach((off, i) => dex.writeUInt32LE(off, stringIdsOff + i * 4));
  types.forEach((t, i) => dex.writeUInt32LE(strIdx.get(t)!, typeIdsOff + i * 4));
  protos.forEach((p, i) => {
    const o = protoIdsOff + i * 12;
    dex.writeUInt32LE(strIdx.get(p.shorty)!, o);
    dex.writeUInt32LE(typeIdx.get(p.ret)!, o + 4);
    dex.writeUInt32LE(protoParamListOff.get(p.key) || 0, o + 8);
  });
  fieldSpecs.forEach((f, i) => {
    const o = fieldIdsOff + i * 8;
    dex.writeUInt16LE(typeIdx.get(f.cls)!, o);
    dex.writeUInt16LE(typeIdx.get(f.type)!, o + 2);
    dex.writeUInt32LE(strIdx.get(f.name)!, o + 4);
  });
  methods.forEach((m, i) => {
    const o = methodIdsOff + i * 8;
    dex.writeUInt16LE(typeIdx.get(m.cls)!, o);
    dex.writeUInt16LE(protoIdx.get(`${m.ret}(${m.params.join(',')})`)!, o + 2);
    dex.writeUInt32LE(strIdx.get(m.name)!, o + 4);
  });

  dex.writeUInt32LE(typeIdx.get(MAIN_CLS)!, classDefsOff);
  dex.writeUInt32LE(0x0001, classDefsOff + 4);
  dex.writeUInt32LE(typeIdx.get(SUPER_CLS)!, classDefsOff + 8);
  dex.writeUInt32LE(0, classDefsOff + 12);
  dex.writeUInt32LE(0xffffffff, classDefsOff + 16);
  dex.writeUInt32LE(0, classDefsOff + 20);
  dex.writeUInt32LE(mainClassDataOff, classDefsOff + 24);
  dex.writeUInt32LE(0, classDefsOff + 28);

  const cDef1 = classDefsOff + 32;
  dex.writeUInt32LE(typeIdx.get(CHROME_CLS)!, cDef1);
  dex.writeUInt32LE(0x0001, cDef1 + 4);
  dex.writeUInt32LE(typeIdx.get(CHROME_SUPER_CLS)!, cDef1 + 8);
  dex.writeUInt32LE(0, cDef1 + 12);
  dex.writeUInt32LE(0xffffffff, cDef1 + 16);
  dex.writeUInt32LE(0, cDef1 + 20);
  dex.writeUInt32LE(chromeClassDataOff, cDef1 + 24);
  dex.writeUInt32LE(0, cDef1 + 28);

  const cDef2 = classDefsOff + 64;
  dex.writeUInt32LE(typeIdx.get(WVC_CLS)!, cDef2);
  dex.writeUInt32LE(0x0001, cDef2 + 4);
  dex.writeUInt32LE(typeIdx.get(WVC_SUPER_CLS)!, cDef2 + 8);
  dex.writeUInt32LE(0, cDef2 + 12);
  dex.writeUInt32LE(0xffffffff, cDef2 + 16);
  dex.writeUInt32LE(0, cDef2 + 20);
  dex.writeUInt32LE(wvcClassDataOff, cDef2 + 24);
  dex.writeUInt32LE(0, cDef2 + 28);

  Buffer.concat(dataChunks).copy(dex, dataOff);

  const sha1 = crypto.createHash('sha1').update(dex.subarray(32)).digest();
  sha1.copy(dex, 12);
  dex.writeUInt32LE(adler32(dex.subarray(12)), 8);

  return dex;
}
