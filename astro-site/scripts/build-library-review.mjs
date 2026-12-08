import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
// Local editorial inspection only. This output must not be deployed.
const npm=process.env.npm_execpath;
assert.ok(npm,'Run through npm run build:library-review');
const result=spawnSync(process.execPath,[npm,'run','build'],{
 stdio:'inherit',env:{...process.env,AK_BUILD_TARGET:'review',AK_LIBRARY_REVIEW:'1'}
});
if(result.error)throw result.error;
if(result.status!==0)process.exit(result.status??1);
