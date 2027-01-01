import sys,json,hashlib,pathlib,zipfile,re,datetime,email.utils,html
from html.parser import HTMLParser
from urllib.parse import urlsplit
A,B,F,C,O=map(pathlib.Path,sys.argv[1:])
O.mkdir(exist_ok=True,parents=True)
TARGET='d9895483d8a9f60e225b92c44309ada5948fab16'
URL='https://chambersofak.in/updates/writ-petition-against-msefc-proceedings.html'
PATH=urlsplit(URL).path[1:]
SHA=lambda b:hashlib.sha256(b).hexdigest()
report={'checks':[],'failures':[],'deltas':[]}
def check(name,ok,detail=None):
    report['checks'].append({'id':name,'pass':bool(ok),'detail':detail})
    if not ok:report['failures'].append(name)
    print(('PASS ' if ok else 'FAIL ')+name)
def save(name,data): (O/name).write_bytes(data)
def dump(name,data):save(name,(json.dumps(data,ensure_ascii=False,indent=2)+'\n').encode())
def inv(root):
    rows=[]
    for p in root.rglob('*'):
        if p.is_symlink():raise ValueError('symlink '+str(p))
        if p.is_file():
            b=p.read_bytes();rows.append({'path':p.relative_to(root).as_posix(),'bytes':len(b),'sha256':SHA(b)})
        elif not p.is_dir():raise ValueError('special file '+str(p))
    return sorted(rows,key=lambda x:x['path'])
def encode(rows):return (json.dumps(rows,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n').encode()
def urlpath(u):return 'index.html' if urlsplit(u).path=='/' else urlsplit(u).path[1:]
marker=re.compile(rb'(?:\xc2\xa9|&copy;|&#169;|&#xA9;) 2027 Chambers of AK\. General information only; not legal advice or solicitation\.')
def oldyear(b):
    return marker.subn(lambda m:m.group().replace(b'2027',b'2026'),b)
class Dates(HTMLParser):
    def __init__(self):super().__init__();self.d=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta' and a.get('property') in ('article:published_time','article:modified_time') and a.get('content'):
            try:self.d.append(datetime.datetime.fromisoformat(a['content'].replace('Z','+00:00')))
            except ValueError:pass
try:
    check('reference ZIP digests',SHA(F.read_bytes())=='6ffae44cafbb0da75e27a3ea09c97c1f24c66c26a715d496cdcae1502dd0478a' and SHA(C.read_bytes())=='e8e8a29f3b585415915f3b6f920dd43acde1453a4c00323c8fa8aa3bc854138c')
    with zipfile.ZipFile(F) as f,zipfile.ZipFile(C) as c:
        check('reference ZIP CRC and unique members',f.testzip() is None and c.testzip() is None and len(f.namelist())==len(set(f.namelist())) and len(c.namelist())==len(set(c.namelist())))
        oldraw=c.read('payload.json'); oldrows=json.loads(oldraw); old={x['path']:x for x in oldrows}
        oldman=c.read('ci-manifest.json'); refraw=f.read('candidate-manifest.json'); ref=json.loads(refraw); base=json.loads(oldman)
        check('authenticated Citadel 423-path inventory',len(old)==423 and sum(x['bytes'] for x in oldrows)==34361662 and SHA(oldraw)=='56f7cb5d7d1ad98653b5cbe4892dc4c679dee6b76b2ddf730fc3978aa152bf23' and c.read('payload-rebuild.json')==oldraw)
        check('both reference manifest identities',SHA(oldman)=='9d1b53b5cc4dd6954fa9defa40ad462150919d530f9989bae0515188d1dee55e' and oldman==f.read('reconstructed-2026-manifest.json') and SHA(refraw)=='321495cf0fc6cd7f8d09fb8c93f3083a50943109e95827263a2c0c48c9c5b117')
        ra,rb=inv(A),inv(B);ma={x['path']:x for x in ra};mb={x['path']:x for x in rb}
        save('payload-a.json',encode(ra));save('payload-b.json',encode(rb));save('citadel-payload.json',oldraw)
        check('two clean builds byte-identical full inventory',ra==rb,{'a_sha256':SHA(encode(ra)),'b_sha256':SHA(encode(rb)),'files':len(ra),'bytes':sum(x['bytes'] for x in ra)})
        check('423 exact production paths preserved',set(ma)==set(old) and len(ma)==423,{'added':sorted(set(ma)-set(old)),'removed':sorted(set(old)-set(ma))})
        manifest=(A/'release-manifest.json').read_bytes();m=json.loads(manifest);save('release-manifest.json',manifest)
        check('new release identity and exact 137 canonical map',m['release']==TARGET and m['urls']==ref['urls'] and len(m['urls'])==137 and m['urls'].keys()==base['urls'].keys(),{'manifest_sha256':SHA(manifest)})
        cp={urlpath(u):u for u in m['urls']}
        bad=[];footer_only=[];dates=[]
        for p,u in cp.items():
            now=(A/p).read_bytes();prev=f.read('raw-base-html/'+p);expected=f.read('raw-candidate-html/'+p)
            if not now==expected or SHA(now)!=m['urls'][u] or SHA(prev)!=json.loads(f.read('base-current-manifest.json'))['urls'][u]:bad.append(p)
            reversed_year,n=oldyear(now)
            if p!=PATH and n==1 and SHA(reversed_year)==old[p]['sha256'] and len(reversed_year)==old[p]['bytes']:footer_only.append(p)
            parser=Dates();parser.feed(prev.decode('utf8'));dates.extend(parser.d)
        check('137 raw canonical HTML identical to authenticated R05B',not bad,{'mismatches':bad})
        check('136 footer-only raw production canonical deltas',len(footer_only)==136 and PATH not in footer_only and all(m['urls'][u]!=base['urls'][u] for u in m['urls']),{'count':len(footer_only)})
        mdnames={n.removeprefix('raw-candidate-markdown/') for n in f.namelist() if n.startswith('raw-candidate-markdown/') and not n.endswith('/')}
        mdactual={p.removeprefix('_ak-markdown/') for p in ma if p.startswith('_ak-markdown/')}
        mdbad=[p for p in sorted(mdnames) if (A/'_ak-markdown'/p).read_bytes()!=f.read('raw-candidate-markdown/'+p)]
        mdchanged=[p for p in sorted(mdnames) if ma['_ak-markdown/'+p]!=old['_ak-markdown/'+p]]
        check('100 raw Markdown hashes equal R05B, 99 unchanged from live',len(mdnames)==100 and mdactual==mdnames and not mdbad and mdchanged==[PATH+'.md'],{'mismatches':mdbad,'changed':mdchanged})
        alias={'404.html','services/cheque-bounce-lawyer-bihar.html','services/civil-litigation-lawyer-bihar.html','services/msme-recovery-lawyer-delhi.html','services/property-dispute-lawyer-bihar.html'}
        allowed=set(cp)|{'_ak-markdown/'+PATH+'.md','sitemap.xml','feed.xml','release-manifest.json'}|alias
        changed={p for p in set(ma)&set(old) if ma[p]!=old[p]}
        check('no unapproved payload path changes',changed<=allowed,{'unexpected':sorted(changed-allowed)})
        for p in sorted(alias):
            b=(A/p).read_bytes();rev,n=oldyear(b);check('noncanonical footer-only '+p,n==1 and SHA(rev)==old[p]['sha256'] and len(rev)==old[p]['bytes'])
        sitemap=(A/'sitemap.xml').read_bytes()
        token=('<url><loc>'+URL+'</loc><lastmod>2027-01-01</lastmod></url>').encode()
        previous=token.replace(b'2027-01-01',b'2026-12-15')
        check('sitemap target lastmod-only delta',sitemap.count(token)==1 and SHA(sitemap.replace(token,previous,1))==old['sitemap.xml']['sha256'])
        feed=(A/'feed.xml').read_bytes();pubs=re.findall(rb'<pubDate>(.*?)</pubDate>',feed)
        dates.extend(email.utils.parsedate_to_datetime(x.decode()) for x in pubs)
        prior=email.utils.format_datetime(max(dates).astimezone(datetime.timezone.utc),usegmt=True).encode()
        feedrev,n=re.subn(rb'(<lastBuildDate>)[^<]+(</lastBuildDate>)',lambda x:x[1]+prior+x[2],feed)
        check('91 RSS items and exact lastBuildDate-only delta',len(pubs)==91 and (SHA(feed)==old['feed.xml']['sha256'] or (n==1 and SHA(feedrev)==old['feed.xml']['sha256'])),{'prior':prior.decode(),'candidate':re.findall(rb'<lastBuildDate>(.*?)</lastBuildDate>',feed)[0].decode()})
        check('release marker only new identity plus approved canonical map',m=={'release':TARGET,'urls':ref['urls']})
        check('all actual inventory changes accounted',changed==(set(cp)|alias|{'_ak-markdown/'+PATH+'.md','sitemap.xml','release-manifest.json'}|({'feed.xml'} if SHA(feed)!=old['feed.xml']['sha256'] else set())),{'changed_count':len(changed)})
        report['deltas']=[{'path':p,'before':old[p],'after':ma[p]} for p in sorted(changed)]
        save('target.html',(A/PATH).read_bytes());save('target.md',(A/'_ak-markdown'/(PATH+'.md')).read_bytes());save('sitemap.xml',sitemap);save('feed.xml',feed)
        for p in sorted(alias):save(p.replace('/','_'),(A/p).read_bytes())
except Exception as e:
    check('execution error',False,repr(e))
report['pass']=not report['failures']
dump('inventory-results.json',report)
print(json.dumps({'pass':report['pass'],'checks':len(report['checks']),'failures':report['failures'],'changed':len(report['deltas'])}))
sys.exit(0 if report['pass'] else 1)
