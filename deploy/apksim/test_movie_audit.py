import json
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

if __name__=='__main__': unittest.main()
