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
  const CHROME_CLS = 'Lcom/naimcine/app/NaimWebChromeClient;';
  const CHROME_SUPER_CLS = 'Landroid/webkit/WebChromeClient;';
  const WEBVIEW_CLS = 'Landroid/webkit/WebView;';
  const WEBSETTINGS_CLS = 'Landroid/webkit/WebSettings;';
  const WEBVIEW_CLIENT_CLS = 'Landroid/webkit/WebViewClient;';
  const COOKIE_MGR_CLS = 'Landroid/webkit/CookieManager;';
  const DIALOG_CLS = 'Landroid/app/Dialog;';
  const MESSAGE_CLS = 'Landroid/os/Message;';
  const TRANSPORT_CLS = 'Landroid/webkit/WebView$WebViewTransport;';
  const PERM_REQ_CLS = 'Landroid/webkit/PermissionRequest;';
  const PROMPT_RES_CLS = 'Landroid/webkit/JsPromptResult;';
  const BUILD_VER_CLS = 'Landroid/os/Build$VERSION;';
  const STR_ARR_CLS = '[Ljava/lang/String;';

  const BACK_JS_URL =
    'javascript:window.__riffanAndroidBackPress&&window.__riffanAndroidBackPress()';

  const mobile = launchUrl.includes('platform=android&');
  const packageManager = 'Landroid/content/pm/PackageManager;';
  const pipFeature = 'android.software.picture_in_picture';
  const marker = ' NaimCineMobile RiffanAutoPip/1';
  const armCommand = '__riffan_auto_pip__';
  const methodSpecs: MethodRefSpec[] = [
    { cls: SUPER_CLS, name: 'onUserLeaveHint', ret: 'V', params: [] },
    { cls: MAIN_CLS, name: 'onUserLeaveHint', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'getPackageManager', ret: packageManager, params: [] },
    { cls: packageManager, name: 'hasSystemFeature', ret: 'Z', params: ['Ljava/lang/String;'] },
    { cls: 'Ljava/lang/String;', name: 'concat', ret: 'Ljava/lang/String;', params: ['Ljava/lang/String;'] },
    { cls: SUPER_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'onCreate', ret: 'V', params: ['Landroid/os/Bundle;'] },
    { cls: SUPER_CLS, name: 'getWindow', ret: 'Landroid/view/Window;', params: [] },
    { cls: SUPER_CLS, name: 'setContentView', ret: 'V', params: ['Landroid/view/View;'] },
    { cls: SUPER_CLS, name: 'checkSelfPermission', ret: 'I', params: ['Ljava/lang/String;'] },
    { cls: SUPER_CLS, name: 'requestPermissions', ret: 'V', params: [STR_ARR_CLS, 'I'] },
    { cls: SUPER_CLS, name: 'onBackPressed', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'enterPictureInPictureMode', ret: 'V', params: [] },
    { cls: SUPER_CLS, name: 'finish', ret: 'V', params: [] },
    { cls: 'Landroid/view/Window;', name: 'setStatusBarColor', ret: 'V', params: ['I'] },
    { cls: 'Landroid/view/Window;', name: 'setNavigationBarColor', ret: 'V', params: ['I'] },
    { cls: 'Landroid/view/Window;', name: 'setLayout', ret: 'V', params: ['I', 'I'] },
    { cls: DIALOG_CLS, name: '<init>', ret: 'V', params: ['Landroid/content/Context;'] },
    { cls: DIALOG_CLS, name: 'setContentView', ret: 'V', params: ['Landroid/view/View;'] },
    { cls: DIALOG_CLS, name: 'show', ret: 'V', params: [] },
    { cls: DIALOG_CLS, name: 'dismiss', ret: 'V', params: [] },
    { cls: DIALOG_CLS, name: 'getWindow', ret: 'Landroid/view/Window;', params: [] },
    { cls: WEBVIEW_CLS, name: '<init>', ret: 'V', params: ['Landroid/content/Context;'] },
    { cls: WEBVIEW_CLS, name: 'setBackgroundColor', ret: 'V', params: ['I'] },
    { cls: WEBVIEW_CLS, name: 'getSettings', ret: WEBSETTINGS_CLS, params: [] },
    { cls: WEBVIEW_CLS, name: 'setWebViewClient', ret: 'V', params: [WEBVIEW_CLIENT_CLS] },
    { cls: WEBVIEW_CLS, name: 'setWebChromeClient', ret: 'V', params: [CHROME_SUPER_CLS] },
    { cls: WEBVIEW_CLS, name: 'loadUrl', ret: 'V', params: ['Ljava/lang/String;'] },
    { cls: WEBVIEW_CLS, name: 'destroy', ret: 'V', params: [] },
    { cls: WEBSETTINGS_CLS, name: 'setJavaScriptEnabled', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setDomStorageEnabled', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setDatabaseEnabled', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setUseWideViewPort', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setLoadWithOverviewMode', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setMediaPlaybackRequiresUserGesture', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setMixedContentMode', ret: 'V', params: ['I'] },
    { cls: WEBSETTINGS_CLS, name: 'setJavaScriptCanOpenWindowsAutomatically', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'setSupportMultipleWindows', ret: 'V', params: ['Z'] },
    { cls: WEBSETTINGS_CLS, name: 'getUserAgentString', ret: 'Ljava/lang/String;', params: [] },
    { cls: WEBSETTINGS_CLS, name: 'setUserAgentString', ret: 'V', params: ['Ljava/lang/String;'] },
    { cls: COOKIE_MGR_CLS, name: 'getInstance', ret: COOKIE_MGR_CLS, params: [] },
    { cls: COOKIE_MGR_CLS, name: 'setAcceptCookie', ret: 'V', params: ['Z'] },
    { cls: COOKIE_MGR_CLS, name: 'setAcceptThirdPartyCookies', ret: 'V', params: [WEBVIEW_CLS, 'Z'] },
    { cls: WEBVIEW_CLIENT_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: CHROME_SUPER_CLS, name: '<init>', ret: 'V', params: [] },
    { cls: TRANSPORT_CLS, name: 'setWebView', ret: 'V', params: [WEBVIEW_CLS] },
    { cls: MESSAGE_CLS, name: 'sendToTarget', ret: 'V', params: [] },
    { cls: PERM_REQ_CLS, name: 'getResources', ret: STR_ARR_CLS, params: [] },
    { cls: PERM_REQ_CLS, name: 'grant', ret: 'V', params: [STR_ARR_CLS] },
    { cls: PROMPT_RES_CLS, name: 'confirm', ret: 'V', params: ['Ljava/lang/String;'] },
    { cls: 'Ljava/lang/String;', name: 'equals', ret: 'Z', params: ['Ljava/lang/Object;'] },
    {
      cls: 'Ljava/lang/String;',
      name: 'replace',
      ret: 'Ljava/lang/String;',
      params: ['Ljava/lang/CharSequence;', 'Ljava/lang/CharSequence;'],
    },
    { cls: CHROME_CLS, name: '<init>', ret: 'V', params: [MAIN_CLS] },
    {
      cls: CHROME_CLS,
      name: 'onCreateWindow',
      ret: 'Z',
      params: [WEBVIEW_CLS, 'Z', 'Z', MESSAGE_CLS],
    },
    { cls: CHROME_CLS, name: 'onCloseWindow', ret: 'V', params: [WEBVIEW_CLS] },
    { cls: CHROME_CLS, name: 'onPermissionRequest', ret: 'V', params: [PERM_REQ_CLS] },
    {
      cls: CHROME_CLS,
      name: 'onJsPrompt',
      ret: 'Z',
      params: [
        WEBVIEW_CLS,
        'Ljava/lang/String;',
        'Ljava/lang/String;',
        'Ljava/lang/String;',
        PROMPT_RES_CLS,
      ],
    },
    { cls: MAIN_CLS, name: '<init>', ret: 'V', params: [] },
    {
      cls: MAIN_CLS,
      name: 'configureWebView',
      ret: 'V',
      params: [WEBVIEW_CLS, CHROME_SUPER_CLS, 'Z'],
    },
    { cls: MAIN_CLS, name: 'onBackPressed', ret: 'V', params: [] },
    { cls: MAIN_CLS, name: 'onCreate', ret: 'V', params: ['Landroid/os/Bundle;'] },
  ];

  const rawFieldSpecs = [
    { cls: MAIN_CLS, type: 'Z', name: 'autoPip' },
    { cls: MAIN_CLS, type: WEBVIEW_CLS, name: 'webView' },
    { cls: CHROME_CLS, type: MAIN_CLS, name: 'activity' },
    { cls: CHROME_CLS, type: DIALOG_CLS, name: 'popupDialog' },
    { cls: BUILD_VER_CLS, type: 'I', name: 'SDK_INT' },
    { cls: MESSAGE_CLS, type: 'Ljava/lang/Object;', name: 'obj' },
  ];

  const typeSet = new Set<string>([
    MAIN_CLS,
    SUPER_CLS,
    CHROME_CLS,
    CHROME_SUPER_CLS,
    WEBVIEW_CLS,
    WEBSETTINGS_CLS,
    WEBVIEW_CLIENT_CLS,
    COOKIE_MGR_CLS,
    DIALOG_CLS,
    MESSAGE_CLS,
    TRANSPORT_CLS,
    BUILD_VER_CLS,
    STR_ARR_CLS,
    'Ljava/lang/Object;',
    'Ljava/lang/CharSequence;',
  ]);
  const stringSet = new Set<string>([
    launchUrl, pipFeature, armCommand, marker, '1',
    BACK_JS_URL,
    '__riffan_pip__',
    '__riffan_exit__',
    'ok',
    'android.permission.RECORD_AUDIO',
    '; wv',
    '',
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

  const autoPipField = fId(MAIN_CLS, 'autoPip');
  const mainWebViewFieldIdx = fId(MAIN_CLS, 'webView');
  const chromeActivityFieldIdx = fId(CHROME_CLS, 'activity');
  const chromePopupDialogFieldIdx = fId(CHROME_CLS, 'popupDialog');
  const sdkIntFieldIdx = fId(BUILD_VER_CLS, 'SDK_INT');
  const messageObjFieldIdx = fId(MESSAGE_CLS, 'obj');

  // 1: MainActivity.<init>()V
  const initInsns: number[] = [];
  invoke35c(initInsns, 0x70, mId(SUPER_CLS, '<init>', 'V'), [0]);
  emitU16(initInsns, 0x000e);

  // 2: MainActivity.configureWebView(WebView wv, WebChromeClient chrome, boolean supportMulti)V
  // v0..v3 locals; v4=wv, v5=chrome, v6=supportMulti (regs=7, ins=3, outs=3)
  const configInsns: number[] = [];
  emitU16(configInsns, 0x0014); // const v0, 0xFF000000
  emitU16(configInsns, 0x0000);
  emitU16(configInsns, 0xff00);
  invoke35c(configInsns, 0x6e, mId(WEBVIEW_CLS, 'setBackgroundColor', 'V', ['I']), [4, 0]);
  invoke35c(configInsns, 0x6e, mId(WEBVIEW_CLS, 'getSettings', WEBSETTINGS_CLS), [4]);
  emitU16(configInsns, 0x000c); // move-result-object v0 (settings)
  emitU16(configInsns, 0x1112); // const/4 v1, 1
  emitU16(configInsns, 0x0212); // const/4 v2, 0
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setJavaScriptEnabled', 'V', ['Z']), [0, 1]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setDomStorageEnabled', 'V', ['Z']), [0, 1]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setDatabaseEnabled', 'V', ['Z']), [0, 1]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setUseWideViewPort', 'V', ['Z']), [0, 1]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setLoadWithOverviewMode', 'V', ['Z']), [0, 2]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setMediaPlaybackRequiresUserGesture', 'V', ['Z']), [0, 2]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setMixedContentMode', 'V', ['I']), [0, 2]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setJavaScriptCanOpenWindowsAutomatically', 'V', ['Z']), [0, 1]);
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setSupportMultipleWindows', 'V', ['Z']), [0, 6]);
  // Strip "; wv" from User-Agent so Google OAuth recognizes the WebView cleanly
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'getUserAgentString', 'Ljava/lang/String;'), [0]);
  emitU16(configInsns, 0x010c); // move-result-object v1
  const ifNullUaIdx = configInsns.length;
  emitU16(configInsns, 0x0138); // if-eqz v1, +skipUa
  emitU16(configInsns, 0);
  emitU16(configInsns, 0x021a); // const-string v2, "; wv"
  emitU16(configInsns, strIdx.get('; wv')!);
  emitU16(configInsns, 0x031a); // const-string v3, ""
  emitU16(configInsns, strIdx.get('')!);
  invoke35c(
    configInsns,
    0x6e,
    mId('Ljava/lang/String;', 'replace', 'Ljava/lang/String;', [
      'Ljava/lang/CharSequence;',
      'Ljava/lang/CharSequence;',
    ]),
    [1, 2, 3]
  );
  emitU16(configInsns, 0x010c); // move-result-object v1
  if (mobile) {
    configInsns.push(0x021a, strIdx.get(marker)!);
    invoke35c(configInsns, 0x6e, mId('Ljava/lang/String;', 'concat', 'Ljava/lang/String;', ['Ljava/lang/String;']), [1,2]);
    configInsns.push(0x010c);
  }
  invoke35c(configInsns, 0x6e, mId(WEBSETTINGS_CLS, 'setUserAgentString', 'V', ['Ljava/lang/String;']), [0, 1]);
  const skipUaTargetIdx = configInsns.length;
  configInsns[ifNullUaIdx + 1] = (skipUaTargetIdx - ifNullUaIdx) & 0xffff;

  // Enable first- and third-party cookies for Firebase OAuth session handoff
  invoke35c(configInsns, 0x71, mId(COOKIE_MGR_CLS, 'getInstance', COOKIE_MGR_CLS), []);
  emitU16(configInsns, 0x000c); // move-result-object v0
  const ifNullCookieIdx = configInsns.length;
  emitU16(configInsns, 0x0038); // if-eqz v0, +skipCookie
  emitU16(configInsns, 0);
  emitU16(configInsns, 0x1112); // const/4 v1, 1
  invoke35c(configInsns, 0x6e, mId(COOKIE_MGR_CLS, 'setAcceptCookie', 'V', ['Z']), [0, 1]);
  emitU16(configInsns, 0x0260); // sget v2, Build$VERSION.SDK_INT
  emitU16(configInsns, sdkIntFieldIdx);
  emitU16(configInsns, 0x0313); // const/16 v3, 21
  emitU16(configInsns, 21);
  const ifOldCookieSdkIdx = configInsns.length;
  emitU16(configInsns, 0x3234); // if-lt v2, v3, +skipCookie (branches when v2 < v3)
  emitU16(configInsns, 0);
  invoke35c(configInsns, 0x6e, mId(COOKIE_MGR_CLS, 'setAcceptThirdPartyCookies', 'V', [WEBVIEW_CLS, 'Z']), [0, 4, 1]);
  const skipCookieTargetIdx = configInsns.length;
  configInsns[ifNullCookieIdx + 1] = (skipCookieTargetIdx - ifNullCookieIdx) & 0xffff;
  configInsns[ifOldCookieSdkIdx + 1] = (skipCookieTargetIdx - ifOldCookieSdkIdx) & 0xffff;

  // Attach default WebViewClient + provided WebChromeClient
  emitU16(configInsns, 0x0022); // new-instance v0, WebViewClient
  emitU16(configInsns, typeIdx.get(WEBVIEW_CLIENT_CLS)!);
  invoke35c(configInsns, 0x70, mId(WEBVIEW_CLIENT_CLS, '<init>', 'V'), [0]);
  invoke35c(configInsns, 0x6e, mId(WEBVIEW_CLS, 'setWebViewClient', 'V', [WEBVIEW_CLIENT_CLS]), [4, 0]);
  invoke35c(configInsns, 0x6e, mId(WEBVIEW_CLS, 'setWebChromeClient', 'V', [CHROME_SUPER_CLS]), [4, 5]);
  emitU16(configInsns, 0x000e); // return-void

  // 3: MainActivity.onCreate(Bundle)V
  // v0..v3 locals; v4=this, v5=savedInstanceState (regs=6, ins=2, outs=3)
  const onCreateInsns: number[] = [];
  invoke35c(onCreateInsns, 0x6f, mId(SUPER_CLS, 'onCreate', 'V', ['Landroid/os/Bundle;']), [4, 5]);
  emitU16(onCreateInsns, 0x0022);
  emitU16(onCreateInsns, typeIdx.get(WEBVIEW_CLS)!);
  invoke35c(onCreateInsns, 0x70, mId(WEBVIEW_CLS, '<init>', 'V', ['Landroid/content/Context;']), [0, 4]);
  // Store WebView instance into this.webView: iput-object v0, v4
  emitU16(onCreateInsns, 0x405b);
  emitU16(onCreateInsns, mainWebViewFieldIdx);
  emitU16(onCreateInsns, 0x0114); // const v1, 0xFF000000
  emitU16(onCreateInsns, 0x0000);
  emitU16(onCreateInsns, 0xff00);
  invoke35c(onCreateInsns, 0x6e, mId(SUPER_CLS, 'getWindow', 'Landroid/view/Window;'), [4]);
  emitU16(onCreateInsns, 0x020c);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/view/Window;', 'setStatusBarColor', 'V', ['I']), [2, 1]);
  invoke35c(onCreateInsns, 0x6e, mId('Landroid/view/Window;', 'setNavigationBarColor', 'V', ['I']), [2, 1]);
  emitU16(onCreateInsns, 0x0222);
  emitU16(onCreateInsns, typeIdx.get(CHROME_CLS)!);
  invoke35c(onCreateInsns, 0x70, mId(CHROME_CLS, '<init>', 'V', [MAIN_CLS]), [2, 4]);
  emitU16(onCreateInsns, 0x1312); // const/4 v3, 1 (supportMultipleWindows = true)
  invoke35c(onCreateInsns, 0x71, mId(MAIN_CLS, 'configureWebView', 'V', [WEBVIEW_CLS, CHROME_SUPER_CLS, 'Z']), [0, 2, 3]);
  emitU16(onCreateInsns, 0x021a);
  emitU16(onCreateInsns, strIdx.get(launchUrl)!);
  invoke35c(onCreateInsns, 0x6e, mId(WEBVIEW_CLS, 'loadUrl', 'V', ['Ljava/lang/String;']), [0, 2]);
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
  emitU16(onCreateInsns, 0x000e);

  // Home / app switch. v2 = this, v0 and v1 are scratch registers.
  const leave: number[] = [];
  invoke35c(leave, 0x6f, mId(SUPER_CLS, 'onUserLeaveHint', 'V'), [2]);
  if (mobile) {
    const exits: number[] = [];
    function skipIf(op: number) { exits.push(leave.length); leave.push(op,0); }
    leave.push(0x2055, autoPipField); // iget-boolean v0, v2
    skipIf(0x0038); // not playing
    leave.push(0x0060,sdkIntFieldIdx,0x0113,26);
    skipIf(0x1034); // Android < 8
    invoke35c(leave,0x6e,mId(SUPER_CLS,'getPackageManager',packageManager),[2]);
    leave.push(0x000c,0x011a,strIdx.get(pipFeature)!);
    invoke35c(leave,0x6e,mId(packageManager,'hasSystemFeature','Z',['Ljava/lang/String;']),[0,1]);
    leave.push(0x000a);
    skipIf(0x0038);
    invoke35c(leave,0x6e,mId(SUPER_CLS,'enterPictureInPictureMode','V'),[2]);
    for (const pos of exits) leave[pos+1]=leave.length-pos;
  }
  leave.push(0x000e);

  // 4: MainActivity.onBackPressed()V
  const onBackPressedInsns: number[] = [];
  emitU16(onBackPressedInsns, 0x2054); // iget-object v0, v2, webView
  emitU16(onBackPressedInsns, mainWebViewFieldIdx);
  const ifNullWvIdx = onBackPressedInsns.length;
  emitU16(onBackPressedInsns, 0x0038); // if-eqz v0, +superTarget
  emitU16(onBackPressedInsns, 0);
  emitU16(onBackPressedInsns, 0x011a); // const-string v1, BACK_JS_URL
  emitU16(onBackPressedInsns, strIdx.get(BACK_JS_URL)!);
  invoke35c(onBackPressedInsns, 0x6e, mId(WEBVIEW_CLS, 'loadUrl', 'V', ['Ljava/lang/String;']), [0, 1]);
  emitU16(onBackPressedInsns, 0x000e); // return-void
  const superBackTargetIdx = onBackPressedInsns.length;
  onBackPressedInsns[ifNullWvIdx + 1] = (superBackTargetIdx - ifNullWvIdx) & 0xffff;
  invoke35c(onBackPressedInsns, 0x6f, mId(SUPER_CLS, 'onBackPressed', 'V'), [2]);
  emitU16(onBackPressedInsns, 0x000e); // return-void

  // 5: NaimWebChromeClient.<init>(MainActivity)V
  const chromeInitInsns: number[] = [];
  invoke35c(chromeInitInsns, 0x70, mId(CHROME_SUPER_CLS, '<init>', 'V'), [0]);
  emitU16(chromeInitInsns, 0x015b); // iput-object v1, v0, chromeActivityFieldIdx
  emitU16(chromeInitInsns, chromeActivityFieldIdx);
  emitU16(chromeInitInsns, 0x000e);

  // 6: NaimWebChromeClient.onCreateWindow(WebView, boolean, boolean, Message)Z
  // v0..v3 locals; v4=this, v5=view, v6=isDialog, v7=isUserGesture, v8=resultMsg (regs=9, ins=5, outs=3)
  const chromeCreateWinInsns: number[] = [];
  const ifNullMsgCreateIdx = chromeCreateWinInsns.length;
  emitU16(chromeCreateWinInsns, 0x0838); // if-eqz v8, +retFalse
  emitU16(chromeCreateWinInsns, 0);
  emitU16(chromeCreateWinInsns, 0x4054); // iget-object v0, v4, activity
  emitU16(chromeCreateWinInsns, chromeActivityFieldIdx);
  const ifNullActCreateIdx = chromeCreateWinInsns.length;
  emitU16(chromeCreateWinInsns, 0x0038); // if-eqz v0, +retFalse
  emitU16(chromeCreateWinInsns, 0);
  // Dismiss any prior popupDialog safely before opening a new one
  emitU16(chromeCreateWinInsns, 0x4154); // iget-object v1, v4, popupDialog
  emitU16(chromeCreateWinInsns, chromePopupDialogFieldIdx);
  const ifNoPrevDialogIdx = chromeCreateWinInsns.length;
  emitU16(chromeCreateWinInsns, 0x0138); // if-eqz v1, +noPrev
  emitU16(chromeCreateWinInsns, 0);
  invoke35c(chromeCreateWinInsns, 0x6e, mId(DIALOG_CLS, 'dismiss', 'V'), [1]);
  emitU16(chromeCreateWinInsns, 0x0112); // const/4 v1, 0
  emitU16(chromeCreateWinInsns, 0x415b); // iput-object v1, v4, popupDialog
  emitU16(chromeCreateWinInsns, chromePopupDialogFieldIdx);
  const noPrevTargetIdx = chromeCreateWinInsns.length;
  chromeCreateWinInsns[ifNoPrevDialogIdx + 1] = (noPrevTargetIdx - ifNoPrevDialogIdx) & 0xffff;

  // Dialog dialog = new Dialog(activity);
  emitU16(chromeCreateWinInsns, 0x0122);
  emitU16(chromeCreateWinInsns, typeIdx.get(DIALOG_CLS)!);
  invoke35c(chromeCreateWinInsns, 0x70, mId(DIALOG_CLS, '<init>', 'V', ['Landroid/content/Context;']), [1, 0]);
  // WebView childWv = new WebView(activity);
  emitU16(chromeCreateWinInsns, 0x0222);
  emitU16(chromeCreateWinInsns, typeIdx.get(WEBVIEW_CLS)!);
  invoke35c(chromeCreateWinInsns, 0x70, mId(WEBVIEW_CLS, '<init>', 'V', ['Landroid/content/Context;']), [2, 0]);
  emitU16(chromeCreateWinInsns, 0x0312); // const/4 v3, 0 (supportMultipleWindows = false in popup)
  invoke35c(chromeCreateWinInsns, 0x71, mId(MAIN_CLS, 'configureWebView', 'V', [WEBVIEW_CLS, CHROME_SUPER_CLS, 'Z']), [2, 4, 3]);
  invoke35c(chromeCreateWinInsns, 0x6e, mId(DIALOG_CLS, 'setContentView', 'V', ['Landroid/view/View;']), [1, 2]);
  emitU16(chromeCreateWinInsns, 0x415b); // iput-object v1, v4, popupDialog
  emitU16(chromeCreateWinInsns, chromePopupDialogFieldIdx);
  invoke35c(chromeCreateWinInsns, 0x6e, mId(DIALOG_CLS, 'show', 'V'), [1]);
  invoke35c(chromeCreateWinInsns, 0x6e, mId(DIALOG_CLS, 'getWindow', 'Landroid/view/Window;'), [1]);
  emitU16(chromeCreateWinInsns, 0x000c); // move-result-object v0
  const ifNullDlgWinIdx = chromeCreateWinInsns.length;
  emitU16(chromeCreateWinInsns, 0x0038); // if-eqz v0, +afterResize
  emitU16(chromeCreateWinInsns, 0);
  emitU16(chromeCreateWinInsns, 0x0313); // const/16 v3, -1 (MATCH_PARENT)
  emitU16(chromeCreateWinInsns, 0xffff);
  invoke35c(chromeCreateWinInsns, 0x6e, mId('Landroid/view/Window;', 'setLayout', 'V', ['I', 'I']), [0, 3, 3]);
  const afterResizeIdx = chromeCreateWinInsns.length;
  chromeCreateWinInsns[ifNullDlgWinIdx + 1] = (afterResizeIdx - ifNullDlgWinIdx) & 0xffff;

  // WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
  emitU16(chromeCreateWinInsns, 0x8054); // iget-object v0, v8, Message.obj
  emitU16(chromeCreateWinInsns, messageObjFieldIdx);
  emitU16(chromeCreateWinInsns, 0x001f); // check-cast v0, WebView$WebViewTransport
  emitU16(chromeCreateWinInsns, typeIdx.get(TRANSPORT_CLS)!);
  invoke35c(chromeCreateWinInsns, 0x6e, mId(TRANSPORT_CLS, 'setWebView', 'V', [WEBVIEW_CLS]), [0, 2]);
  invoke35c(chromeCreateWinInsns, 0x6e, mId(MESSAGE_CLS, 'sendToTarget', 'V'), [8]);
  emitU16(chromeCreateWinInsns, 0x1012); // const/4 v0, 1
  emitU16(chromeCreateWinInsns, 0x000f); // return v0

  const createWinRetFalseIdx = chromeCreateWinInsns.length;
  chromeCreateWinInsns[ifNullMsgCreateIdx + 1] = (createWinRetFalseIdx - ifNullMsgCreateIdx) & 0xffff;
  chromeCreateWinInsns[ifNullActCreateIdx + 1] = (createWinRetFalseIdx - ifNullActCreateIdx) & 0xffff;
  emitU16(chromeCreateWinInsns, 0x0012); // const/4 v0, 0
  emitU16(chromeCreateWinInsns, 0x000f); // return v0

  // 7: NaimWebChromeClient.onCloseWindow(WebView window)V
  // v0,v1 locals; v2=this, v3=window (regs=4, ins=2, outs=1)
  const chromeCloseWinInsns: number[] = [];
  emitU16(chromeCloseWinInsns, 0x2054); // iget-object v0, v2, popupDialog
  emitU16(chromeCloseWinInsns, chromePopupDialogFieldIdx);
  const ifNullDlgCloseIdx = chromeCloseWinInsns.length;
  emitU16(chromeCloseWinInsns, 0x0038); // if-eqz v0, +afterDismiss
  emitU16(chromeCloseWinInsns, 0);
  invoke35c(chromeCloseWinInsns, 0x6e, mId(DIALOG_CLS, 'dismiss', 'V'), [0]);
  emitU16(chromeCloseWinInsns, 0x0112); // const/4 v1, 0
  emitU16(chromeCloseWinInsns, 0x215b); // iput-object v1, v2, popupDialog
  emitU16(chromeCloseWinInsns, chromePopupDialogFieldIdx);
  const afterDismissIdx = chromeCloseWinInsns.length;
  chromeCloseWinInsns[ifNullDlgCloseIdx + 1] = (afterDismissIdx - ifNullDlgCloseIdx) & 0xffff;
  const ifNullCloseWvIdx = chromeCloseWinInsns.length;
  emitU16(chromeCloseWinInsns, 0x0338); // if-eqz v3, +afterDestroy
  emitU16(chromeCloseWinInsns, 0);
  invoke35c(chromeCloseWinInsns, 0x6e, mId(WEBVIEW_CLS, 'destroy', 'V'), [3]);
  const afterDestroyIdx = chromeCloseWinInsns.length;
  chromeCloseWinInsns[ifNullCloseWvIdx + 1] = (afterDestroyIdx - ifNullCloseWvIdx) & 0xffff;
  emitU16(chromeCloseWinInsns, 0x000e); // return-void

  // 8: NaimWebChromeClient.onPermissionRequest(PermissionRequest)V
  const chromePermInsns: number[] = [];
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

  // 9: NaimWebChromeClient.onJsPrompt(WebView, String, String, String, JsPromptResult)Z
  const chromePromptInsns: number[] = [];
  const ifNullMsgIdx = chromePromptInsns.length;
  emitU16(chromePromptInsns, 0x0538); // if-eqz v5, +retFalse
  emitU16(chromePromptInsns, 0);
  if (mobile) {
    // v5 is the prompt message, v6 the default value. Only accept the main WebView.
    const code = chromePromptInsns;
    const equals = mId('Ljava/lang/String;', 'equals', 'Z', ['Ljava/lang/Object;']);
    code.push(0x001a,strIdx.get(armCommand)!);
    invoke35c(code,0x6e,equals,[0,5]);
    code.push(0x000a);
    const notArm = code.length;
    code.push(0x0038,0,0x2054,chromeActivityFieldIdx); // v0 = activity
    const noActivity = code.length;
    code.push(0x0038,0,0x0154,mainWebViewFieldIdx); // v1 = activity.webView
    const otherWindow = code.length;
    code.push(0x3133,0,0x011a,strIdx.get('1')!);
    invoke35c(code,0x6e,equals,[1,6]);
    code.push(0x010a,0x015c,autoPipField); // iput-boolean v1, v0
    code.push(0x001a,strIdx.get('ok')!);
    invoke35c(code,0x6e,mId(PROMPT_RES_CLS,'confirm','V',['Ljava/lang/String;']),[7,0]);
    code.push(0x1012,0x000f);
    for(const pos of [notArm,noActivity,otherWindow]) code[pos+1]=code.length-pos;
  }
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
  emitU16(chromePromptInsns, 0x0038); // if-eqz v0, +retFalse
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

  const retFalseIdx = chromePromptInsns.length;
  chromePromptInsns[ifNullMsgIdx + 1] = (retFalseIdx - ifNullMsgIdx) & 0xffff;
  chromePromptInsns[ifNotExitIdx + 1] = (retFalseIdx - ifNotExitIdx) & 0xffff;
  emitU16(chromePromptInsns, 0x0012); // const/4 v0, 0
  emitU16(chromePromptInsns, 0x000f); // return v0

  const makeCodeItem = (regs: number, ins: number, outs: number, insns: number[]): Buffer => {
    const b = Buffer.alloc(16 + insns.length * 2);
    b.writeUInt16LE(regs, 0);
    b.writeUInt16LE(ins, 2);
    b.writeUInt16LE(outs, 4);
    b.writeUInt16LE(0, 6);
    b.writeUInt32LE(0, 8);
    b.writeUInt32LE(insns.length, 12);
    insns.forEach((u, i) => b.writeUInt16LE(u, 16 + i * 2));
    return pad4(b);
  };

  const leaveCodeItem = makeCodeItem(3,1,2,leave);
  const initCodeItem = makeCodeItem(1, 1, 1, initInsns);
  const configCodeItem = makeCodeItem(7, 3, 3, configInsns);
  const onCreateCodeItem = makeCodeItem(6, 2, 3, onCreateInsns);
  const onBackPressedCodeItem = makeCodeItem(3, 1, 2, onBackPressedInsns);
  const chromeInitCodeItem = makeCodeItem(2, 2, 1, chromeInitInsns);
  const chromeCreateWinCodeItem = makeCodeItem(9, 5, 3, chromeCreateWinInsns);
  const chromeCloseWinCodeItem = makeCodeItem(4, 2, 1, chromeCloseWinInsns);
  const chromePermCodeItem = makeCodeItem(3, 2, 2, chromePermInsns);
  const chromePromptCodeItem = makeCodeItem(8, 6, 2, chromePromptInsns);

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
  const classDefsSize = 64;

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

  const allCodeItems = [
    initCodeItem,
    configCodeItem,
    onCreateCodeItem,
    onBackPressedCodeItem,
    leaveCodeItem,
    chromeInitCodeItem,
    chromeCreateWinCodeItem,
    chromeCloseWinCodeItem,
    chromePermCodeItem,
    chromePromptCodeItem,
  ];
  const initCodeOff = pushDataAligned4(initCodeItem);
  const configCodeOff = pushDataAligned4(configCodeItem);
  const onCreateCodeOff = pushDataAligned4(onCreateCodeItem);
  const onBackPressedCodeOff = pushDataAligned4(onBackPressedCodeItem);
  const leaveOff = pushDataAligned4(leaveCodeItem);
  const chromeInitCodeOff = pushDataAligned4(chromeInitCodeItem);
  const chromeCreateWinCodeOff = pushDataAligned4(chromeCreateWinCodeItem);
  const chromeCloseWinCodeOff = pushDataAligned4(chromeCloseWinCodeItem);
  const chromePermCodeOff = pushDataAligned4(chromePermCodeItem);
  const chromePromptCodeOff = pushDataAligned4(chromePromptCodeItem);

  const stringDataOffsets: number[] = [];
  for (const s of strings) {
    const utf8 = Buffer.from(s, 'utf8');
    const item = Buffer.concat([writeUleb128(s.length), utf8, Buffer.from([0x00])]);
    stringDataOffsets.push(pushDataRaw(item));
  }

  const mInitIdx = mId(MAIN_CLS, '<init>', 'V');
  const mConfigWvIdx = mId(MAIN_CLS, 'configureWebView', 'V', [WEBVIEW_CLS, CHROME_SUPER_CLS, 'Z']);
  const mOnCreateIdx = mId(MAIN_CLS, 'onCreate', 'V', ['Landroid/os/Bundle;']);
  const mOnBackPressedIdx = mId(MAIN_CLS, 'onBackPressed', 'V');
  const mChromeInitIdx = mId(CHROME_CLS, '<init>', 'V', [MAIN_CLS]);
  const mChromeCreateWinIdx = mId(CHROME_CLS, 'onCreateWindow', 'Z', [WEBVIEW_CLS, 'Z', 'Z', MESSAGE_CLS]);
  const mChromeCloseWinIdx = mId(CHROME_CLS, 'onCloseWindow', 'V', [WEBVIEW_CLS]);
  const mChromePermIdx = mId(CHROME_CLS, 'onPermissionRequest', 'V', [PERM_REQ_CLS]);
  const mChromePromptIdx = mId(CHROME_CLS, 'onJsPrompt', 'Z', [
    WEBVIEW_CLS,
    'Ljava/lang/String;',
    'Ljava/lang/String;',
    'Ljava/lang/String;',
    PROMPT_RES_CLS,
  ]);

  const encodeFieldEntries = (entries: Array<{ idx: number; flags: number }>): Buffer[] => {
    const sorted = [...entries].sort((a, b) => a.idx - b.idx);
    const bufs: Buffer[] = [];
    let prev = 0;
    for (const e of sorted) {
      bufs.push(writeUleb128(e.idx - prev), writeUleb128(e.flags));
      prev = e.idx;
    }
    return bufs;
  };

  const encodeMethodEntries = (
    entries: Array<{ idx: number; flags: number; off: number }>
  ): Buffer[] => {
    const sorted = [...entries].sort((a, b) => a.idx - b.idx);
    const bufs: Buffer[] = [];
    let prev = 0;
    for (const e of sorted) {
      bufs.push(writeUleb128(e.idx - prev), writeUleb128(e.flags), writeUleb128(e.off));
      prev = e.idx;
    }
    return bufs;
  };

  const mainInstanceFields = [{ idx: mainWebViewFieldIdx, flags: 0 }, { idx: autoPipField, flags: 0 }];
  const mainDirectMethods = [
    { idx: mInitIdx, flags: 0x10001, off: initCodeOff },
    { idx: mConfigWvIdx, flags: 0x0009, off: configCodeOff },
  ];
  const mainVirtualMethods = [
    { idx: mId(MAIN_CLS,'onUserLeaveHint','V'), flags: 0x0004, off: leaveOff },
    { idx: mOnCreateIdx, flags: 0x0004, off: onCreateCodeOff },
    { idx: mOnBackPressedIdx, flags: 0x0001, off: onBackPressedCodeOff },
  ];

  const mainClassDataFixed = Buffer.concat([
    writeUleb128(0),
    writeUleb128(mainInstanceFields.length),
    writeUleb128(mainDirectMethods.length),
    writeUleb128(mainVirtualMethods.length),
    ...encodeFieldEntries(mainInstanceFields),
    ...encodeMethodEntries(mainDirectMethods),
    ...encodeMethodEntries(mainVirtualMethods),
  ]);
  const mainClassDataOff = pushDataRaw(mainClassDataFixed);

  const chromeInstanceFields = [
    { idx: chromeActivityFieldIdx, flags: 0x0002 },
    { idx: chromePopupDialogFieldIdx, flags: 0x0002 },
  ];
  const chromeDirectMethods = [{ idx: mChromeInitIdx, flags: 0x10001, off: chromeInitCodeOff }];
  const chromeVirtualMethods = [
    { idx: mChromeCreateWinIdx, flags: 0x0001, off: chromeCreateWinCodeOff },
    { idx: mChromeCloseWinIdx, flags: 0x0001, off: chromeCloseWinCodeOff },
    { idx: mChromePermIdx, flags: 0x0001, off: chromePermCodeOff },
    { idx: mChromePromptIdx, flags: 0x0001, off: chromePromptCodeOff },
  ];

  const chromeClassDataFixed = Buffer.concat([
    writeUleb128(0),
    writeUleb128(chromeInstanceFields.length),
    writeUleb128(chromeDirectMethods.length),
    writeUleb128(chromeVirtualMethods.length),
    ...encodeFieldEntries(chromeInstanceFields),
    ...encodeMethodEntries(chromeDirectMethods),
    ...encodeMethodEntries(chromeVirtualMethods),
  ]);
  const chromeClassDataOff = pushDataRaw(chromeClassDataFixed);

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
    { type: 0x0006, size: 2, off: classDefsOff },
    {
      type: 0x1001,
      size: Array.from(protoParamListOff.values()).filter((v) => v > 0).length,
      off: Array.from(protoParamListOff.values()).find((v) => v > 0) || 0,
    },
    { type: 0x2000, size: 2, off: mainClassDataOff },
    { type: 0x2001, size: allCodeItems.length, off: initCodeOff },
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
  dex.writeUInt32LE(2, 96);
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

  Buffer.concat(dataChunks).copy(dex, dataOff);

  const sha1 = crypto.createHash('sha1').update(dex.subarray(32)).digest();
  sha1.copy(dex, 12);
  dex.writeUInt32LE(adler32(dex.subarray(12)), 8);

  return dex;
}
