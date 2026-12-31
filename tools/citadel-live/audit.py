import concurrent.futures,hashlib,json,os,pathlib,time,urllib.request,urllib.error,datetime
O='https://chambersofak.in'
D=json.loads(pathlib.Path(__file__).with_name('inputs.json').read_text())
E=pathlib.Path(os.environ['RUNNER_TEMP'])/'citadel-live-evidence'; E.mkdir(exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
assert os.environ['GITHUB_REF']=='refs/heads/audit/citadel-live-verification' and os.environ['GITHUB_RUN_ATTEMPT']=='1'
assert len(D['canonicals'])==137 and len({x['url'] for x in D['canonicals']})==137 and len(D['assets'])==12 and len({x['path'] for x in D['assets']})==12
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**k): return None
opener=urllib.request.build_opener(NoRedirect())
security={'content-security-policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'self'",'strict-transport-security':'max-age=2592000','x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin','permissions-policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'}
def get(url,accept):
    assert url.startswith(O+'/') and '#' not in url
    req=urllib.request.Request(url,headers={'Accept':accept,'Accept-Encoding':'identity','Cache-Control':'no-cache','Pragma':'no-cache','User-Agent':'CAK-Independent-Audit/1.0'},method='GET')
    with opener.open(req,timeout=20) as r:
        body=r.read(6000001); assert len(body)<=6000000
        return r.status,{k.lower():v for k,v in r.headers.items()},body
def observe(url,accept,expected,kind,old=None,size=None):
    row={'url':url,'kind':kind,'expected':expected,'started':now(),'result':'FAIL'}
    try:
        status,h,b=get(url,accept)
        digest=sha(b)
        row.update(status=status,sha256=digest,bytes=len(b),headers={k:h.get(k) for k in ['cache-control','cf-cache-status','age','etag','last-modified','date','cf-ray','content-type','content-encoding','vary','content-length']})
        row['match']='new' if digest==expected else 'old' if old and digest==old else 'other'
        row['security_mismatches']=[k for k,v in security.items() if h.get(k)!=v]
        row['result']='PASS' if status==200 and digest==expected and (size is None or size==len(b)) and (kind!='image' or (h.get('content-type','').split(';')[0]=='image/jpeg' and b[:2]==b'\xff\xd8')) and not row['security_mismatches'] else 'FAIL'
    except Exception as e: row['error']=str(e)[:240]
    row['finished']=now(); return row
def marker():
    row=observe(O+'/release-manifest.json','application/json',D['manifest_sha'],'marker')
    assert row['result']=='PASS',row
    return row
result={'release':D['release'],'started':now(),'rows':[],'status':'INCOMPLETE'}
def save(): (E/'results.json').write_text(json.dumps(result,indent=2)+'\n')
save()
try:
    result['first_marker']=marker();save()
    tasks=[]
    for c in D['canonicals']:
        tasks.append((c['url'],'text/html',c['hash'],'canonical'))
    # Fixed query string tests whether the same asset is served through another cache key.
    for a in D['assets']:
        u=O+'/'+a['path']
        tasks.extend([(u,'image/jpeg',a['sha256'],'image',a['before_sha256'],a['bytes']),(u+'?cak-artwork-audit='+D['release'][:12],'image/jpeg',a['sha256'],'image',a['before_sha256'],a['bytes'])])
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for row in pool.map(lambda x:observe(*x),tasks):
            result['rows'].append(row);save()
    result['last_marker']=marker()
    result['canonical_pass']=sum(x['kind']=='canonical' and x['result']=='PASS' for x in result['rows'])
    result['normal_image_pass']=sum(x['kind']=='image' and '?' not in x['url'] and x['result']=='PASS' for x in result['rows'])
    result['query_image_pass']=sum(x['kind']=='image' and '?' in x['url'] and x['result']=='PASS' for x in result['rows'])
    result['status']='PASS' if result['canonical_pass']==137 and result['normal_image_pass']==12 and result['query_image_pass']==12 else 'QUALIFIED_OR_FAILED'
finally:
    result['finished']=now();save()
    (E/'SHA256SUMS').write_text(sha((E/'results.json').read_bytes())+'  results.json\n')
    print(json.dumps({k:v for k,v in result.items() if k!='rows'}))
    print(json.dumps([x for x in result['rows'] if x['kind']=='image' or x['result']!='PASS']))
assert result['status']=='PASS'
