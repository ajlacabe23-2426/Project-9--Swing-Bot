import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assessClassroomRevision as assess} from '../src/classroom-revision-gate.mjs';
const sha='a'.repeat(40);
const revision={status:0,stdout:sha+'\n'};
const clean={status:0,stdout:''};
test('only a clean matching full revision is accepted',()=>{
  assert.equal(assess(sha,revision,clean,true).result,'PASS');
  for(const pin of [undefined,'',sha.slice(0,8),sha+'a','b'.repeat(40),sha.toUpperCase()]){
    assert.equal(assess(pin,revision,clean,true).result,'FAIL');
  }
  for(const result of [{status:1,stdout:''},{status:null,signal:'SIGTERM',stdout:sha},{status:0,stdout:'garbage'}]){
    assert.equal(assess(sha,result,clean,true).result,'FAIL');
  }
  for(const result of [{status:1,stdout:''},{status:0,stdout:'?? local.txt\n'}]){
    assert.equal(assess(sha,revision,result,true).result,'FAIL');
  }
  assert.equal(assess(sha,revision,clean,false).result,'FAIL');
});
test('classroom runner rejects wrong revision or dirty checkout before tests',()=>{
  const root=mkdtempSync(join(realpathSync(tmpdir()),'classroom-pin-'));
  const repo=join(root,'repo');
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)&&k!=='NODE_OPTIONS'&&k!=='NODE_TEST_CONTEXT'));
  const git=(...args)=>{
    const r=spawnSync('git',args,{cwd:repo,env,encoding:'utf8',timeout:10000});
    assert.equal(r.status,0,r.stderr);
    return r.stdout.trim();
  };
  try{
    mkdirSync(join(repo,'scripts'),{recursive:true});
    mkdirSync(join(repo,'src'));
    for(const file of ['scripts/accept-fictional-clock-local.mjs','src/classroom-revision-gate.mjs','src/classroom-test-result.mjs']){
      copyFileSync(fileURLToPath(new URL('../'+file,import.meta.url)),join(repo,file));
    }
    git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
    git('add','.');git('-c','commit.gpgsign=false','commit','-qm','fixture');
    const actual=git('rev-parse','HEAD');
    const execute=(...args)=>spawnSync(process.execPath,[join(repo,'scripts','accept-fictional-clock-local.mjs'),...args],{cwd:repo,env,encoding:'utf8',timeout:10000});
    const wrong=execute('--expected-revision',actual==='b'.repeat(40)?'c'.repeat(40):'b'.repeat(40));
    assert.equal(wrong.status,1,wrong.stderr);
    assert.equal(JSON.parse(wrong.stdout).revision,actual);
    assert.deepEqual(JSON.parse(wrong.stdout).checks,[]);
    assert.equal(execute('--browser').status,1);
    writeFileSync(join(repo,'untracked.txt'),'fixture');
    const dirty=execute('--expected-revision',actual);
    assert.equal(dirty.status,1,dirty.stderr);
    assert.equal(JSON.parse(dirty.stdout).revisionGate.reason,'Checkout is not clean');
    assert.deepEqual(JSON.parse(dirty.stdout).checks,[]);
  }finally{rmSync(root,{recursive:true,force:true});}
});
