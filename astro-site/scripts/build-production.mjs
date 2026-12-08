import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
// Invoke the same npm build on Windows and Linux without shell-specific syntax.
const npm=process.env.npm_execpath;
assert.ok(npm,'Run through npm run build:production');
const result=spawnSync(process.execPath,[npm,'run','build'],{
 stdio:'inherit',env:{...process.env,AK_BUILD_TARGET:'production'}
});
if(result.error)throw result.error;
if(result.status!==0)process.exit(result.status??1);
