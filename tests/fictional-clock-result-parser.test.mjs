import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assessClassroomTestResult as assess} from '../src/classroom-test-result.mjs';
const output=(counts={})=>Object.entries({tests:3,pass:3,fail:0,cancelled:0,skipped:0,todo:0,...counts}).map(([key,value])=>'# '+key+' '+value).join('\n')+'\n';
const run=(stdout,extra={})=>({stdout,status:0,signal:null,...extra});
test('complete consistent TAP evidence passes, including CRLF output',()=>{
  const report=assess(run(output().replace(/\n/g,'\r\n')));
  assert.equal(report.result,'PASS');
  assert.equal(report.counts.tests,3);
  assert.equal(report.counts.pass,3);
});
test('exit zero cannot promote missing or nonexecuted evidence',()=>{
  for(const text of ['',output().replace('# skipped 0\n',''),output({tests:0,pass:0}),output({pass:0,skipped:3}),output({pass:2,todo:1}),output({pass:2,skipped:1})])
    assert.equal(assess(run(text)).result,'INCOMPLETE',text);
});
test('inconsistent, repeated, failed, cancelled and unsafe integer counts fail',()=>{
  for(const text of [output({pass:4}),output()+'# pass 3\n',output({pass:2,fail:1}),output({pass:2,cancelled:1}),output({tests:'9007199254740992'})])
    assert.equal(assess(run(text)).result,'FAIL',text);
  for(const extra of [{status:1},{status:null,signal:'SIGTERM'},{error:new Error('timeout')}])
    assert.equal(assess(run(output(),extra)).result,'FAIL');
});
test('real Node reporter output distinguishes passed and skipped fixture tests',async()=>{
  const root=await mkdtemp(join(tmpdir(),'classroom-tap-'));
  try{
    const path=join(root,'fixture.test.mjs');
    const env={...process.env};
    delete env.NODE_TEST_CONTEXT;
    delete env.NODE_OPTIONS;
    const execute=()=>spawnSync(process.execPath,['--test-reporter=tap','--test',path],{
      cwd:root,env,encoding:'utf8',timeout:10000,maxBuffer:1024*1024
    });
    await writeFile(path,"import test from 'node:test';\ntest('runs',()=>{});\n");
    const passing=assess(execute(),['runs']);
    assert.equal(passing.result,'PASS');
    assert.equal(passing.counts.tests,1);
    await writeFile(path,"import test from 'node:test';\ntest('skipped',{skip:true},()=>{});\n");
    const skipped=assess(execute());
    assert.equal(skipped.result,'INCOMPLETE');
    assert.equal(skipped.counts.skipped,1);
    await writeFile(path,'// No actual test cases.\n');
    const empty=assess(execute(),['runs']);
    assert.equal(empty.result,'INCOMPLETE');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('required named tests must actually be reported as passed',()=>{
  const names=['first example','second example'];
  const summary=output({tests:2,pass:2});
  assert.equal(assess(run(summary),names).result,'INCOMPLETE');
  const incomplete=assess(run('ok 1 - first example\nok 2 - unrelated example\n'+summary),names);
  assert.equal(incomplete.result,'INCOMPLETE');
  assert.deepEqual(incomplete.missing,['second example']);
  assert.equal(assess(run('ok 1 - first example\nok 2 - second example\n1..2\n'+summary),names).result,'PASS');
});

test('rejects contradictory named TAP evidence',()=>{
  const report=(lines,n=2)=>assess(run(lines+'\n'+output({tests:n,pass:n})),['first','second']);
  assert.equal(report('ok 1 - first\nok 2 - second\n1..2').result,'PASS');
  assert.equal(report('ok 1 - first\nok 2 - second\n1..2',1).result,'FAIL');
  assert.equal(report('ok 1 - first\nok 1 - second\n1..2').result,'FAIL');
  assert.equal(report('ok 1 - first\nok 2 - second\n1..3').result,'FAIL');
  assert.equal(report('ok 1 - first\nok 2 - second').result,'INCOMPLETE');
  assert.equal(report('ok 1 - first\nok 2 - second\n1..2\n1..2').result,'FAIL');
  assert.equal(report('ok 1 - first\nok 2 - second\nok 3 - first\n1..3',3).result,'FAIL');
  assert.equal(report('    ok 1 - nested\n    1..1\nok 1 - first\nok 2 - second\n1..2',3).result,'PASS');
  for(const contradictory of ['not ok 3 - unexpected failure','    not ok 1 - nested failure','Bail out! interrupted','ok 3 - extra # SKIP unavailable','    ok 1 - nested # TODO later']){
    assert.equal(report('ok 1 - first\nok 2 - second\n'+contradictory+'\n1..2').result,'FAIL',contradictory);
  }
});
