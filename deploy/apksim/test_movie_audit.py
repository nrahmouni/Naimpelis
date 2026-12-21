import json
import struct
from pathlib import Path
import tempfile
import unittest
import zipfile
from unittest.mock import patch
import movie_audit as m

class AuditTests(unittest.TestCase):
    def test_tree_privacy(self):
        data={'windows':[{'class':'View','children':[
            {'id':'v1','text':'Dune','resId':'app:id/title'},
            {'id':'v2','text':'password ABC','resId':'app:id/password'},
            {'id':'v3','class':'android.widget.EditText','text':'secret123'},
            {'id':'v4','text':'hidden','visibility':'gone'},
            {'id':'v5','text':'https://example.com/token?secret=foo'},
            {'id':'v6','text':'person@example.com'}]}]}
        txt=json.dumps(m.flat_tree(data))
        self.assertIn('Dune',txt)
        for v in ['secret123','hidden','example.com','password ABC']:
            self.assertNotIn(v,txt)
    def test_har_no_raw(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'net.har';p.write_text(json.dumps({'log':{'entries':[{'request':{'method':'GET','url':'https://secret.test/token','headers':[{'name':'Authorization','value':'SECRET'}]},'response':{'status':200,'content':{'mimeType':'application/json','text':json.dumps({'data':{'items':[{'title':'Dune','token':'HIDDEN','url':'https://secret.test/video.m3u8'}]}})}}}]}}))
            report=m.har_summary(p);text=json.dumps(report)
            self.assertEqual(report['entries'],1);self.assertIn('title',text)
            for v in ['Dune','HIDDEN','SECRET','secret.test','token','video.m3u8']:self.assertNotIn(v,text)
    def test_tab_only_navigation(self):
        nodes=[{'id':'one','text':'Movies','resId':'app:id/movie_title','bounds':[10,10,20,20]}, {'id':'two','text':'Series','resId':'app:id/tab_series','bounds':[0,0,100,50]}]
        self.assertEqual(m.safe_tab(nodes,set()),('series',(50,25)))
        self.assertIsNone(m.safe_tab(nodes,{'series'}))
    def test_log(self):
        r=m.log_summary('[apksim] first-frame 186468 ms\n[apksim] exit 124: --timeout 480 reached\n[apksim] known gaps: WebView pages do not load')
        self.assertEqual(r['stages'][0]['ms'],186468);self.assertTrue(r['timeoutReached']);self.assertTrue(r['webviewGap'])
    def test_static_only_zip_when_container_missing(self):
        with tempfile.TemporaryDirectory() as td, patch.object(m,'docker',return_value=(1,b'',b'')):
            p=Path(td)/'audit.zip';m.main(p)
            with zipfile.ZipFile(p) as z:
                self.assertIsNone(z.testzip());r=json.loads(z.read('report.json'))
                self.assertEqual(r['mode'],'read-only');self.assertTrue(r['issues'])
            self.assertEqual(p.stat().st_mode & 0o777,0o600)

    def test_slow_worker_336_seconds(self):
        elapsed=[0.0]; stopped=[False]; actions=[]
        def sleep(s): elapsed[0]+=s
        def simulate(*args,timeout=30):
            args=list(args)
            if args[0]=='inspect': return 0,b'running false 0 2147483648',b''
            if args[0]=='cp': return 1,b'',b''
            if args[:2]==['exec','-d']: actions.append('launch');return 0,b'',b''
            if 'list' in args: return 0,b'',b''
            if 'grep -m1' in ' '.join(args):
                b=b'[apksim] control port 4567\n';return 0,b+(b'[apksim] first-frame 336239 ms\n' if elapsed[0]>=336 else b''),b''
            if 'ui' in args and 'tree' in args:
                self.assertGreaterEqual(elapsed[0],336); self.assertIn('@4567',args);actions.append('capture')
                tree={'activity':'com.mgs.carparking.ui.MainActivity','windows':[{'class':'View','text':'Catalogue'}],'display':{'width':1000,'height':1000}}
                return 0,json.dumps(tree).encode(),b''
            if 'network' in args and 'save' in args: actions.append('save');return 0,b'',b''
            if 'touch' in args: stopped[0]=True;actions.append('stop');return 0,b'',b''
            if 'test' in args and '-f' in args:return (0 if stopped[0] else 1),b'',b''
            return 0,b'',b''
        with tempfile.TemporaryDirectory() as td, patch.object(m,'docker',side_effect=simulate),patch.object(m,'available_mem',return_value=2009),patch.object(m,'choose_ctl',return_value=None),patch.object(m.time,'monotonic',side_effect=lambda:elapsed[0]),patch.object(m.time,'sleep',side_effect=sleep):
            p=Path(td)/'report.zip';m.main(p,fast=True)
            with zipfile.ZipFile(p) as z:
                r=json.loads(z.read('report.json'))
                self.assertEqual(r['firstFrameMs'],336239);self.assertGreaterEqual(len(r['captures']),1)
            self.assertEqual(actions.count('launch'),1);self.assertLess(actions.index('capture'),actions.index('stop'));self.assertIn('save',actions)
    def test_existing_worker_is_read_only(self):
        actions=[]
        def simulate(*args,timeout=30):
            args=list(args);actions.append(args)
            if args[0]=='inspect': return 0,b'running false 0 2147483648',b''
            if args[0]=='cp': return 1,b'',b''
            if 'list' in args: return 0,b'123 port 4567 phone Movie.apk [Local]',b''
            if 'tree' in args:
                tree={'activity':'com.mgs.carparking.ui.MainActivity','windows':[{'class':'View','text':'Catalogue'}]}
                return 0,json.dumps(tree).encode(),b''
            return 0,b'',b''
        with tempfile.TemporaryDirectory() as td,patch.object(m,'docker',side_effect=simulate),patch.object(m,'choose_ctl',return_value=None),patch.object(m.time,'sleep'):
            p=Path(td)/'report.zip';m.main(p,fast=True)
            with zipfile.ZipFile(p) as z: self.assertEqual(json.loads(z.read('report.json'))['mode'],'observe-existing')
            self.assertFalse(any(a[:2]==['exec','-d'] or any(x in a for x in ('tap','drag','touch','save')) for a in actions))

    def _candidate_test(self, busy=False, wrong=False):
        elapsed=[0.0]; stopped=[False]; actions=[]; digest='a'*64
        def sleep(s): elapsed[0]+=s
        def static(apk,work,out,fast=False):
            self.assertEqual(apk.name,'Movie-v4.apk')
            m.put(out/'apk-inventory.json',{'sha256':digest,'manifest':{'name':'com.wrong.app' if wrong else 'com.movievn.cinevi','versionCode':'40000','versionName':'4.0.0'}})
        def simulate(*args,timeout=30):
            args=list(args);actions.append(args)
            if args[0]=='inspect': return 0,b'running false 0 2147483648',b''
            if args[0]=='cp': return 0,b'',b''
            if args[:2]==['exec','-d']:
                self.assertTrue(args[-1].endswith('/Movie-v4.apk'));return 0,b'',b''
            if 'list' in args: return 0,b'123 port 4567 phone Movie.apk [Local]' if busy else b'',b''
            if any('hashlib.sha256' in a for a in args):return 0,digest.encode()+b'\n',b''
            if 'grep -m1' in ' '.join(args):return 0,b'[apksim] control port 4568\n[apksim] first-frame 336239 ms\n',b''
            if 'tree' in args:
                self.assertIn('@4568',args)
                return 0,json.dumps({'activity':'com.movievn.cinevi.MainActivity','windows':[{'class':'View','text':'Catalogue'}]}).encode(),b''
            if 'touch' in args:stopped[0]=True;return 0,b'',b''
            if 'test' in args and '-f' in args:return (0 if stopped[0] else 1),b'',b''
            return 0,b'',b''
        with tempfile.TemporaryDirectory() as td,patch.object(m,'docker',side_effect=simulate),patch.object(m,'static_audit',side_effect=static),patch.object(m,'available_mem',return_value=2009),patch.object(m,'choose_ctl',return_value=None),patch.object(m.time,'monotonic',side_effect=lambda:elapsed[0]),patch.object(m.time,'sleep',side_effect=sleep):
            src=Path(td)/'Movie (1).apk';p=Path(td)/'report.zip'
            with zipfile.ZipFile(src,'w') as z:z.writestr('AndroidManifest.xml',b'x'*1_100_000)
            m.main(p,fast=True,candidate=src)
            with zipfile.ZipFile(p) as z:r=json.loads(z.read('report.json'))
            self.assertEqual(r['requestedApk'],'candidate-4.0')
            self.assertFalse(any(a[0]=='cp' and any(x.endswith(':/apks/Movie.apk') for x in a) for a in actions))
            launches=[a for a in actions if a[:2]==['exec','-d']]
            if busy or wrong:
                self.assertEqual(launches,[]);self.assertEqual(r['captures'],[])
            else:
                self.assertEqual(len(launches),1);self.assertEqual(r['mode'],'bounded-candidate-4.0');self.assertTrue(r['captures'])
    def test_candidate_4_is_private_and_never_uses_old_apk(self):self._candidate_test()
    def test_candidate_does_not_interfere_with_old_instance(self):self._candidate_test(busy=True)
    def test_wrong_candidate_is_not_launched(self):self._candidate_test(wrong=True)

    def test_dex_index_only_reads_class_descriptors(self):
        name=b'Lcom/mgs/carparking/ui/MainActivity;'
        d=bytearray(200);d[:8]=b'dex\n035\0';d[40:44]=b'\x78\x56\x34\x12'
        for off,value in [(56,1),(60,112),(64,1),(68,116),(96,1),(100,120),(112,152),(116,0),(120,0)]: struct.pack_into('<I',d,off,value)
        d[152:154+len(name)]=bytes([len(name)])+name+b'\0'
        self.assertEqual(m.dex_classes(d),['com.mgs.carparking.ui.MainActivity'])
        self.assertEqual(m.dex_classes(b'invalid'),[])

if __name__=='__main__': unittest.main()
