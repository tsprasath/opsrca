import re,pathlib,subprocess,tempfile,json,urllib.request
base=pathlib.Path.home()/"workspace/proactivity/opsrca-audit-2026-12-27/vercel-site"
s=(base/"index.html").read_text()
fails=[]; passes=0
def check(name,cond,detail=''):
    global passes
    if cond: passes+=1; print('PASS',name)
    else: fails.append(name+' '+detail); print('FAIL',name,detail)
# syntax
for i,sc in enumerate(re.findall(r'<script>(.*?)</script>',s,re.S)):
    with tempfile.NamedTemporaryFile('w',suffix='.js',delete=False) as f: f.write(sc); n=f.name
    r=subprocess.run(['node','--check',n],capture_output=True,text=True)
    check(f'script{i} syntax',r.returncode==0,r.stderr[:200])
# counts
rules=len(re.findall(r'\bR\("',s)); labs=len(re.findall(r"\{id:'",s)); samples=s.count('label:"')
print('rules',rules,'labs',labs,'samples',samples)
check('pattern count text 30+', '30 incident patterns' in s)
check('no pricing 499','₹499' not in s and '₹4,999' not in s)
check('waitlist email','opsrca-prasath@muse.ai' in s)
check('no placeholder','placeholder address' not in s.lower() and 'opsrca.example' not in s)
for sec in ['demo','simulator','oci-zero-trust','oci-vault','beta','product-demo']:
    check(f'section {sec}', f'id="{sec}"' in s)
for btn in ['analyzeBtn','oc-send','sim-run','demo-play']:
    check(f'button {btn}', btn in s)
# duplicate ids
ids=re.findall(r'id="([^"]+)"',s); dup=[x for x in set(ids) if ids.count(x)>1]
check('no duplicate ids',not dup,str(dup))
# anchors resolve
anchors=set(re.findall(r'href="#([^"]+)"',s)); missing=[a for a in anchors if f'id="{a}"' not in s]
check('anchors resolve',not missing,str(missing))
# chatbot live cases
cases={
 'CrashLoopBackOff OOMKilled exit 137':'OOMKilled',
 'FailedScheduling 0/3 nodes are suitable nodeAffinity':'nodeAffinity',
 'terraform drift manual NSG':'drift',
 'argocd outofsync':'Argo',
 'OpenShift Route 503':'OpenShift',
 'OCI Vault secret rotation not updating':'Vault',
 'kafka consumer lag':'Kafka',
 'hello':'OpsRCA',
 'random gibberish xyz':'could not match',
}
for msg,exp in cases.items():
    req=urllib.request.Request('https://opsrca.vercel.app/api/chat',data=json.dumps({'message':msg}).encode(),headers={'Content-Type':'application/json'})
    try:
        out=json.load(urllib.request.urlopen(req,timeout=30))
        check(f'chat: {msg[:35]}', exp.lower() in out.get('reply','').lower(), out.get('reply','')[:120])
    except Exception as e:
        check(f'chat: {msg[:35]}',False,str(e))
# live page
html=urllib.request.urlopen('https://opsrca.vercel.app',timeout=30).read().decode()
check('live title','OpsRCA' in html)
check('live simulator','Break a cluster' in html)
print(f'\n{passes} passed, {len(fails)} failed')
for f in fails: print(' -',f)
