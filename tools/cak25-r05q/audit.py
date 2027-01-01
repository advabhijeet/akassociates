import concurrent.futures as cf, datetime, hashlib, json, os, pathlib, sys, urllib.request, urllib.error, urllib.parse, zipfile
from html.parser import HTMLParser
import xml.etree.ElementTree as ET
O='https://chambersofak.in'; T=O+'/updates/writ-petition-against-msefc-proceedings.html'
sha=lambda b:hashlib.sha256(b).hexdigest()
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
SEC={'content-security-policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'self'",'strict-transport-security':'max-age=2592000','x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin','permissions-policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'}
Q={'/legal-tools.html','/legal-library.html','/library/delhi-high-court-e-filing-rules-2021.html','/library/delhi-e-filing-rule-3-4-amendment-2026.html','/library/mediation-act-commencement-so-4384-e-2023.html','/library/msmed-act-2006.html','/library/msmed-amendment-act-2026.html','/library/msmed-amendment-act-2026-commencement-so-5575-e.html'}
SLUGS=['delhi-rera-complaint-filing-procedure','diac-arbitration-filing-procedure-delhi','haryana-msefc-filing-procedure-msme-delayed-payment','hrera-gurugram-complaint-filing-procedure','live-in-relationship-maintenance-spousal-status','up-rera-complaint-filing-procedure']
EMPTY=sha(b''); NOT=sha(b'Not found')
class Meta(HTMLParser):
    def __init__(self):
        super().__init__(); self.c=[]; self.og=[]; self.desc=[]; self.robots=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='link' and 'canonical' in (a.get('rel') or '').split():self.c.append(a.get('href'))
        if tag=='meta':
            if a.get('property')=='og:url':self.og.append(a.get('content'))
            if a.get('name')=='description':self.desc.append(a.get('content'))
            if a.get('name')=='robots':self.robots.append(a.get('content') or '')
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**k):return None

def plan_from(zpath,cfg):
    assert sha(pathlib.Path(zpath).read_bytes())==cfg['zip_sha']
    with zipfile.ZipFile(zpath) as z:
        assert z.testzip() is None and len(set(z.namelist()))==len(z.namelist())
        raw=z.read('payload.json'); mraw=z.read('ci-manifest.json')
        assert raw==z.read('payload-rebuild.json') and mraw==z.read('live-after.json')
    assert sha(raw)==cfg['payload_sha'] and sha(mraw)==cfg['manifest_sha']
    m=json.loads(mraw); rows=json.loads(raw); inv={r['path']:r for r in rows}
    assert m['release']==cfg['release'] and len(m['urls'])==137 and len(rows)==len(inv)==423 and sum(r['bytes'] for r in rows)==34370566
    plan=[]
    def add(kind,url,h,status=200,accept='text/html',method='GET',size=None,headers=None,ctype=None):
        plan.append(dict(id=len(plan)+1,kind=kind,url=url,sha=h,status=status,accept=accept,method=method,size=size,headers=headers or {},ctype=ctype))
    def asset(kind,path,accept='*/*',ctype=None,url=None,headers=None,status=200):
        r=inv[path];add(kind,url or O+'/'+path,r['sha256'],status,accept,size=r['bytes'],ctype=ctype,headers=headers)
    asset('marker','release-manifest.json','application/json','application/json')
    for url,h in sorted(m['urls'].items()):
        assert url.startswith(O+'/') and not urllib.parse.urlsplit(url).query
        p=url[len(O)+1:] or 'index.html'; assert inv[p]['sha256']==h
        asset('canonical',p,'text/html','text/html',url)
    for p in sorted(inv):
        if not p.startswith('_ak-markdown/') or not p.endswith('.md'):continue
        route=p[len('_ak-markdown/'):-3];u=O+'/'+('' if route=='index.html' else route);assert u in m['urls']
        asset('markdown',p,'text/markdown','text/markdown',u,{'vary':'Accept','cache-control':'no-store','link':'<'+u+'>; rel="canonical"'})
    for p,t in [('robots.txt','text/plain'),('sitemap.xml','application/xml'),('feed.xml','application/xml')]:asset('discovery',p,'*/*',t)
    for p in ['google3164979181871a1d.html','5c688070aeba92b5256f3a4590fd4c6e.txt']:asset('verification',p)
    for u,d in [(O+'/index.html',O+'/'),('https://www.chambersofak.in/',O+'/')]+[(O+'/services/'+a+'.html',O+'/services/'+b+'.html') for a,b in [('cheque-bounce-lawyer-bihar','cheque-bounce-lawyer-patna'),('civil-litigation-lawyer-bihar','civil-litigation-lawyer-patna'),('msme-recovery-lawyer-delhi','msme-recovery-lawyer-delhi-ncr'),('property-dispute-lawyer-bihar','property-dispute-lawyer-patna')]]:add('redirect',u,EMPTY,301,size=0,headers={'location':d})
    for p in ['design-system.html','design-system','_ak-markdown/index.html.md','_ak-markdown/updates/writ-petition-against-msefc-proceedings.html.md','_ak-library-pdf-index.json']:add('reserved',O+'/'+p,NOT,404,size=9,headers={'x-robots-tag':'noindex, nofollow'},ctype='text/plain')
    asset('error','404.html','text/html','text/html',O+'/not-a-real-page-cak-j-r10',{'x-robots-tag':'noindex, nofollow'},404)
    asset('error','404.html','text/html','text/html',headers={'x-robots-tag':'noindex, nofollow'})
    for s in SLUGS:
        for p in ['assets/img/citadel/cards/citadel-thumb-'+s+'-640.jpg','assets/img/citadel/citadel-thumb-'+s+'.jpg']:
            asset('image',p,'image/jpeg','image/jpeg');asset('image',p,'image/jpeg','image/jpeg',O+'/'+p+'?cak-artwork-audit='+m['release'][:12])
    add('head',T,EMPTY,accept='text/html',method='HEAD',size=0,ctype='text/html',headers={'vary':'Accept'})
    add('head',T,EMPTY,accept='text/markdown',method='HEAD',size=0,ctype='text/markdown',headers={'vary':'Accept','cache-control':'no-store','link':'<'+T+'>; rel="canonical"'})
    asset('marker','release-manifest.json','application/json','application/json')
    assert len(plan)==283 and sum(x['kind']=='canonical' for x in plan)==137 and sum(x['kind']=='markdown' for x in plan)==100 and sum(x['kind']=='image' for x in plan)==24
    assert len(set((x['url'],x['accept'],x['method']) for x in plan))==282
    return plan,inv,m

def check(c,status,h,b,m):
    assert status==c['status'],'status'
    assert sha(b)==c['sha'],'raw SHA-256'
    assert c['size'] is None or len(b)==c['size'],'size'
    for k,v in (SEC|c['headers']).items():
        assert (v in [a.strip() for a in h.get(k,'').split(',')] if k=='vary' else h.get(k)==v),'header '+k
    assert not c['ctype'] or h.get('content-type','').split(';')[0].lower()==c['ctype'],'media type'
    if c['kind'] in ('markdown','head') and c['accept']=='text/markdown':assert h.get('content-type')=='text/markdown; charset=utf-8','Markdown charset'
    if c['kind']=='canonical':
        assert not any(x in h.get('x-robots-tag','').lower() for x in ('noindex','nofollow')),'robots header'
        p=Meta();p.feed(b.decode('utf-8'));assert p.c==[c['url']],'canonical';assert len(p.desc)==1 and p.desc[0].strip(),'description';assert not any('noindex' in v.lower() or 'nofollow' in v.lower() for v in p.robots),'robots meta'
        if p.og!=[c['url']]:
            assert urllib.parse.urlsplit(c['url']).path in Q,'OG URL';return 'QUALIFIED'
    if c['kind']=='image':assert b.startswith(b'\xff\xd8'),'JPEG'
    if c['kind']=='discovery':
        if c['url'].endswith('sitemap.xml'):
            root=ET.fromstring(b);ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}; found={x.findtext('s:loc',namespaces=ns):x.findtext('s:lastmod',namespaces=ns) for x in root.findall('s:url',ns)};assert set(found)==set(m['urls']) and found[T]=='2027-01-01','sitemap'
        if c['url'].endswith('feed.xml'):assert len(ET.fromstring(b).findall('./channel/item'))==91,'RSS count'
        if c['url'].endswith('robots.txt'):
            agents=[]; rules=False
            for raw in b.decode().splitlines():
                line=raw.split('#',1)[0].strip().lower()
                if ':' not in line:continue
                k,v=map(str.strip,line.split(':',1))
                if k=='user-agent':
                    if rules:agents=[];rules=False
                    agents.append(v)
                elif k in ('allow','disallow'):
                    rules=True;assert not (k=='disallow' and v=='/' and '*' in agents),'global block'
    return 'PASS'

def observe(c,m):
    row={**c,'started':now(),'result':'FAIL'}
    try:
        u=urllib.parse.urlsplit(c['url']);assert u.scheme=='https' and u.netloc in ('chambersofak.in','www.chambersofak.in') and not u.fragment and c['method'] in ('GET','HEAD')
        req=urllib.request.Request(c['url'],method=c['method'],headers={'Accept':c['accept'],'Accept-Encoding':'identity','Cache-Control':'no-cache','Pragma':'no-cache','User-Agent':'CAK-Independent-Audit/1.0'})
        try:r=urllib.request.build_opener(NoRedirect()).open(req,timeout=15)
        except urllib.error.HTTPError as e:r=e
        with r:
            b=r.read(min(6000001,c['size']+1));assert len(b)<=6000000,'response cap';h={k.lower():v for k,v in r.headers.items()};row.update(actual_status=r.code,actual_sha=sha(b),actual_bytes=len(b),observed_headers={k:h.get(k) for k in set(SEC)|set(c['headers'])|{'content-type','cf-ray','cf-cache-status','age','date'}});row['result']=check(c,r.code,h,b,m)
    except Exception as e:row['error']=str(e)[:240]
    row['finished']=now();return row

def save(p,d):p.write_text(json.dumps(d,indent=2,sort_keys=True)+'\n')
def main():
    cfg=json.loads(pathlib.Path(__file__).with_name('inputs.json').read_text());plan,inv,m=plan_from(sys.argv[1],cfg);out=pathlib.Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True);save(out/'plan.json',plan);save(out/'browser-input.json',{p:r for p,r in inv.items() if p.startswith(('_astro/','assets/img/','assets/fonts/')) or p in ('favicon.ico','favicon-48.png','site.webmanifest',T[len(O)+1:])})
    marker=plan[0];raw=zipfile.ZipFile(sys.argv[1]).read('ci-manifest.json');h=SEC|{'content-type':'application/json'};assert check(marker,200,h,raw,m)=='PASS'
    for status,headers,body in [(404,h,raw),(200,{k:v for k,v in h.items() if k!='x-frame-options'},raw),(200,h,b'bad')]:
        try:check(marker,status,headers,body,m)
        except AssertionError:continue
        raise AssertionError('negative fixture accepted')
    save(out/'offline.json',{'plan':len(plan),'negative_controls':3,'release':m['release']})
    if '--offline' in sys.argv:return
    phase=sys.argv[3];p=out/'http-results.json'
    if phase=='final':
        d=json.loads(p.read_text());d['rows'].append(observe(plan[-1],m));d['status']='PASS' if len(d['rows'])==283 and all(r['result'] in ('PASS','QUALIFIED') for r in d['rows']) else 'FAIL';save(p,d);assert d['status']=='PASS';return
    d={'release':m['release'],'rows':[observe(plan[0],m)],'status':'INCOMPLETE'};save(p,d);assert d['rows'][0]['result']=='PASS','initial marker'
    with cf.ThreadPoolExecutor(max_workers=4) as pool:
        for r in pool.map(lambda c:observe(c,m),plan[1:-1]):d['rows'].append(r);save(p,d)
    assert len(d['rows'])==282 and all(r['result'] in ('PASS','QUALIFIED') for r in d['rows']),'HTTP observations failed'
if __name__=='__main__':main()
