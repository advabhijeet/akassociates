"""Credential-free tests of exact proposed guard; this is not a production request."""
import copy,hashlib,json,os,pathlib,re,subprocess,sys,tempfile,zipfile
ROOT=pathlib.Path(os.environ['GITHUB_WORKSPACE'])
E=pathlib.Path(os.environ['RUNNER_TEMP'])/'artwork-compat-evidence'
E.mkdir(exist_ok=True)
G=(ROOT/'.github/workflows/production-remote-release.yml').read_text()
C={}
for m in re.finditer(r'^  ([A-Z_]+): \|\n((?:    [^\n]*\n|\n)+)',G,re.M):
    C[m[1]]='\n'.join(line[4:] if line.startswith('    ') else line for line in m[2].splitlines())+'\n'
assert set(C)=={'INVENTORY_PY','VERIFY_BUILD_PY','REQUEST_SCHEMA_PY','ARTWORK_VERIFY_PY','DRY_RUN_VERIFY_PY','DRY_RUN_EVIDENCE_PY','DRY_RUN_NEGATIVE_PY'}
for k,v in C.items(): compile(v,k,'exec')
ENV=dict(os.environ,**C)
Q=json.loads((ROOT/'tools/citadel-artwork-compatibility/test-request.json').read_text())
def sha(b): return hashlib.sha256(b).hexdigest()
def dump(p,d): p.write_text(json.dumps(d,separators=(',',':'),sort_keys=True)+'\n')
def call(k,*a,check=True):
    return subprocess.run([sys.executable,'-c',C[k],*map(str,a)],env=ENV,capture_output=True,check=check)
def gh(path): return subprocess.check_output(['gh','api','repos/'+os.environ['GITHUB_REPOSITORY']+'/'+path])
def fetch():
    dump(E/'request.json',Q)
    call('REQUEST_SCHEMA_PY',E/'request.json','readiness')
    b=Q['artwork_baseline']; run=json.loads(gh('actions/runs/'+str(b['run_id']))); a=json.loads(gh('actions/artifacts/'+str(b['artifact_id'])))
    assert run['head_branch']=='ops/production-release' and run['event']=='push' and run['status']=='completed' and run['conclusion']=='success' and run['path']=='.github/workflows/production-remote-release.yml'
    assert a['name']==f"production-release-evidence-{b['run_id']}-{run['run_attempt']}" and not a['expired'] and a['workflow_run']['id']==run['id'] and a['workflow_run']['head_sha']==run['head_sha'] and a['digest']=='sha256:'+b['archive_sha256']
    old=gh('actions/artifacts/'+str(b['artifact_id'])+'/zip'); assert sha(old)==b['archive_sha256']; (E/'artwork-baseline.zip').write_bytes(old)
    raw=gh('actions/artifacts/'+str(Q['ci_artifact_id'])+'/zip'); assert sha(raw)==Q['expected_ci_artifact_sha256']; (E/'editorial-ci.zip').write_bytes(raw)
    with zipfile.ZipFile(E/'editorial-ci.zip') as z:
        assert z.testzip() is None and z.namelist()==['dist-production/release-manifest.json']
        marker=z.read(z.namelist()[0])
    assert sha(marker)==Q['expected_ci_manifest_sha256']; (E/'ci-manifest.json').write_bytes(marker)
    live=subprocess.check_output(['curl','-fsS','--max-time','25','-H','Cache-Control: no-cache','https://chambersofak.in/release-manifest.json'])
    assert sha(live)==Q['expected_live_manifest_sha256']; (E/'live-before.json').write_bytes(live)
    for x in ('baseline','source','before'): print(call('ARTWORK_VERIFY_PY',E,x).stdout.decode(),end='')
    (E/'legacy-request.json').write_bytes(subprocess.check_output(['git','show','735292486bfd6b1790e12a37a4046d9b386e90a4:.github/production-release-request.json']))
def check():
    assert pathlib.Path.cwd().name=='astro-site'
    print(call('VERIFY_BUILD_PY',E).stdout.decode(),end='')
    payload=call('INVENTORY_PY','dist-production').stdout
    (E/'payload.json').write_bytes(payload)
    print(call('ARTWORK_VERIFY_PY',E,'payload').stdout.decode(),end='')
    out=pathlib.Path(os.environ['RUNNER_TEMP'])/'wrangler-dry-run'
    from datetime import datetime,timezone
    now=lambda:datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    assert subprocess.check_output(['npx','--yes','wrangler@4.177.0','--version'],text=True).strip().splitlines()[-1]=='4.177.0'
    start=now()
    with (E/'dry-run.log').open('wb') as log:
        subprocess.run(['npx','--yes','wrangler@4.177.0','deploy','--config','wrangler.production.jsonc','--dry-run','--outdir',str(out)],stdout=log,stderr=subprocess.STDOUT,check=True,env=dict(os.environ,WRANGLER_SEND_METRICS='false'))
    end=now()
    import shutil
    shutil.copytree(out,E/'dry-run-raw')
    dump(E/'dry-run-window.json',{'start':start,'end':end})
    raw=call('DRY_RUN_VERIFY_PY',out,Q['expected_dry_run_normalized_sha256']).stdout
    (E/'dry-run-verification.json').write_bytes(raw)
    d=json.loads(raw); dump(E/'dry-run-inventory.json',d['raw']); dump(E/'dry-run-normalized-inventory.json',d['normalized'])
    print(call('DRY_RUN_EVIDENCE_PY',E,'dry-run').stdout.decode(),end='')
    assert call('INVENTORY_PY','dist-production').stdout==payload
    old=call('DRY_RUN_NEGATIVE_PY',out,E,E/'legacy-request.json').stdout
    (E/'negative-tests.log').write_bytes(old); assert old.count(b'PASS rejection: ')==17
    print(old.decode(),end='')
    new=[]
    with tempfile.TemporaryDirectory() as t:
        t=pathlib.Path(t)
        for p in ('artwork-baseline.zip','live-before.json','ci-manifest.json','payload.json'):
            shutil.copyfile(E/p,t/p)
        def reject(label,mutate,action='schema'):
            bad=copy.deepcopy(Q); mutate(bad)
            dump(t/'request.json',bad)
            res=call('REQUEST_SCHEMA_PY',t/'request.json','readiness',check=False) if action=='schema' else call('ARTWORK_VERIFY_PY',t,action,check=False)
            assert res.returncode!=0,label
            new.append(label)
        reject('zero canonicals without artwork mode',lambda q:q.pop('release_kind'))
        reject('unknown release mode',lambda q:q.update(release_kind='other'))
        reject('artwork mode nonzero canonical changes',lambda q:q.update(expected_changed_urls=['https://chambersofak.in/']))
        reject('missing artwork pair',lambda q:q['expected_artwork_assets'].pop())
        reject('duplicate artwork path',lambda q:q['expected_artwork_assets'].__setitem__(1,copy.deepcopy(q['expected_artwork_assets'][0])))
        reject('path traversal',lambda q:q['expected_artwork_assets'][0].update(path='assets/img/citadel/../x.jpg'))
        reject('non JPEG path',lambda q:q['expected_artwork_assets'][0].update(path='assets/img/citadel/cards/citadel-thumb-example-640.png'))
        reject('unchanged replacement hash',lambda q:q['expected_artwork_assets'][0].update(sha256=q['expected_artwork_assets'][0]['before_sha256']))
        reject('invalid hash',lambda q:q['expected_artwork_assets'][0].update(sha256='invalid'))
        reject('invalid byte count',lambda q:q['expected_artwork_assets'][0].update(bytes=0))
        reject('wrong terminal archive hash',lambda q:q['artwork_baseline'].update(archive_sha256='0'*64),'baseline')
        reject('wrong baseline inventory hash',lambda q:q['artwork_baseline'].update(payload_sha256='0'*64),'baseline')
        reject('wrong old asset hash',lambda q:q['expected_artwork_assets'][0].update(before_sha256='0'*64),'baseline')
        reject('Worker fingerprint change',lambda q:q.update(expected_dry_run_normalized_sha256='0'*64),'baseline')
        reject('wrong new asset hash',lambda q:q['expected_artwork_assets'][0].update(sha256='0'*64),'payload')
        reject('wrong new byte count',lambda q:q['expected_artwork_assets'][0].update(bytes=q['expected_artwork_assets'][0]['bytes']+1),'payload')
        reject('wrong canonical manifest digest',lambda q:q.update(expected_ci_manifest_sha256='0'*64),'payload')
        for label,mutation in [
            ('unrelated payload mutation',lambda rows:next(x for x in rows if x['path']=='index.html').update(sha256='0'*64)),
            ('extra payload file',lambda rows:rows.append({'path':'unrelated.txt','bytes':1,'sha256':'0'*64})),
            ('removed payload file',lambda rows:rows.remove(next(x for x in rows if x['path']=='index.html'))),
            ('missing replacement',lambda rows:next(x for x in rows if x['path']==Q['expected_artwork_assets'][0]['path']).update(sha256=Q['expected_artwork_assets'][0]['before_sha256']))]:
            rows=json.loads(payload); mutation(rows); rows.sort(key=lambda x:x['path']); dump(t/'payload.json',rows)
            bad=copy.deepcopy(Q); bad.update(expected_payload_sha256=sha((t/'payload.json').read_bytes()),expected_payload_files=len(rows),expected_payload_bytes=sum(x['bytes'] for x in rows))
            dump(t/'request.json',bad); assert call('ARTWORK_VERIFY_PY',t,'payload',check=False).returncode!=0,label
            new.append(label)
        (t/'payload.json').write_bytes(payload)
        # Legacy content requests must still pass with a nonempty canonical delta and no artwork fields.
        legacy=copy.deepcopy(Q); legacy.pop('release_kind'); legacy.pop('artwork_baseline'); legacy.pop('expected_artwork_assets'); legacy['expected_changed_urls']=['https://chambersofak.in/']
        dump(t/'request.json',legacy); call('REQUEST_SCHEMA_PY',t/'request.json','readiness')
        call('ARTWORK_VERIFY_PY',t,'payload')
    assert len(new)==21
    (E/'artwork-negative-tests.log').write_text('\n'.join('PASS rejection: '+x for x in new)+'\n')
    dump(E/'summary.json',{'target':Q['approved_commit'],'guard_blob':'4dfca0425afdea92997e65a65130013e1ecd260a','payload_sha256':sha(payload),'files':len(json.loads(payload)),'bytes':sum(x['bytes'] for x in json.loads(payload)),'legacy_negative_controls':17,'artwork_negative_controls':len(new),'assets':len(Q['expected_artwork_assets']),'canonical_delta':0,'deployment':False})
    print((E/'artwork-negative-tests.log').read_text(),end='')
    print((E/'summary.json').read_text(),end='')
if sys.argv[1]=='prepare': fetch()
else: check()
