import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,symlink,stat,readdir,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PaperStore} from '../src/store.mjs';
import {step} from '../src/engine.mjs';
test('single-process disk persistence survives restart and serializes mutations',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'project9-'));
  try{
    const file=join(dir,'paper.json'),store=new PaperStore(file);await store.init();
    await Promise.all(Array.from({length:4},()=>store.mutate(s=>step(s).state)));
    assert.equal(store.state.cursor,33);
    const restarted=new PaperStore(file);await restarted.init();
    assert.deepEqual(restarted.state,store.state);
    assert.equal(JSON.parse(await readFile(file,'utf8')).cursor,33);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('corrupt paper state is rejected instead of silently reset',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'project9-'));
  try{const file=join(dir,'paper.json');await writeFile(file,'{"version":9000}');await assert.rejects(()=>new PaperStore(file).init(),/Invalid state/);}
  finally{await rm(dir,{recursive:true,force:true});}
});

test('a plausible but inconsistent persisted ledger fails closed and original data is not overwritten',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'project9-'));
  try{
    const file=join(dir,'paper.json'),store=new PaperStore(file);
    await store.init();
    await store.mutate(state=>step(state).state);
    const original=JSON.parse(await readFile(file,'utf8'));
    const tampered=structuredClone(original);
    tampered.cash+=100;
    await writeFile(file,JSON.stringify(tampered));
    await assert.rejects(()=>new PaperStore(file).init(),/Invalid state/);
    assert.deepEqual(JSON.parse(await readFile(file,'utf8')),tampered,'Failed load must never overwrite state');
    const invented=structuredClone(original);
    invented.events.push({id:1,date:'2024-01-01',kind:'FILL',message:'Invented event'});
    await writeFile(file,JSON.stringify(invented));
    await assert.rejects(()=>new PaperStore(file).init(),/Invalid state/);
    await writeFile(file,JSON.stringify(original));
    const restored=new PaperStore(file);await restored.init();
    assert.deepEqual(restored.state,original,'Valid replay should survive restart');
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('private synthetic state staging leaves a pre-existing staging symlink untouched',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'p9-private-state-'));
  try{
    const file=join(dir,'paper.json'),target=join(dir,'unrelated.txt');
    await writeFile(target,'untouched');
    const oldStaging=file+'.'+process.pid+'.tmp';
    await symlink(target,oldStaging);
    await new PaperStore(file).init();
    assert.equal(await readFile(target,'utf8'),'untouched');
    assert.equal((await stat(file)).mode&0o077,0);
    assert.deepEqual((await readdir(dir)).sort(),['paper.json','paper.json.'+process.pid+'.tmp','unrelated.txt'].sort());
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('failed synthetic state replacement cleans up owned staging file without replacing destination',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'p9-stage-failure-'));
  try{
    const store=new PaperStore(join(dir,'paper.json'));
    await store.init();
    const original=structuredClone(store.state);
    await rm(store.file);
    await mkdir(store.file);
    await assert.rejects(store.save(original));
    assert.equal((await stat(store.file)).isDirectory(),true);
    assert.deepEqual(await readdir(dir),['paper.json']);
  }finally{await rm(dir,{recursive:true,force:true});}
});
