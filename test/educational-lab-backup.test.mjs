import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync,mkdirSync,readdirSync,readFileSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {reportFictionalExperiments} from '../src/educational-lab-report.mjs';
import {saveFictionalExperiment} from '../src/educational-lab-registry.mjs';
import {captureFictionalInventory,copyVerifiedFictionalRegistry} from '../src/educational-lab-backup.mjs';
import {auditFictionalBackup} from '../src/educational-lab-backup-audit.mjs';

function fixture(t){
  const root=mkdtempSync(join(realpathSync(tmpdir()),'fictional-copy-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const source=join(root,'source'),backups=join(root,'backups'),restores=join(root,'restores');
  for(const path of [source,backups,restores])mkdirSync(path);
  const input={schema:'educational-lab-v1',fictional:true,experimentId:'copy-test',instrument:'FICTIONAL_LENGTH_MM',plannedCount:3,observations:[{index:1,status:'OBSERVED',value:0},{index:2,status:'FAILED',value:null}]};
  const ids=[saveFictionalExperiment(source,input).fingerprint];
  input.observations.push({index:3,status:'OBSERVED',value:9});
  ids.push(saveFictionalExperiment(source,input).fingerprint);
  return {root,source,backups,restores,ids,manifest:captureFictionalInventory(source)};
}
test('verified backup and restoration preserve each record byte-for-byte in separate directories',t=>{
  const {source,backups,restores,ids,manifest}=fixture(t);
  const original=new Map(ids.map(id=>[id,readFileSync(join(source,id+'.json'))]));
  const backup=copyVerifiedFictionalRegistry(source,backups,manifest);
  assert.equal(backup.status,'VERIFIED_COPY');assert.equal(backup.copiedCount,2);
  assert.equal(backup.manifestAuthenticityVerified,false);
  assert.equal(backup.hardwareDurabilityVerified,false);
  rmSync(join(source,ids[0]+'.json'));
  writeFileSync(join(source,ids[1]+'.json'),'{');
  assert.equal(auditFictionalBackup(source,manifest).status,'REVIEW_REQUIRED');
  const restored=copyVerifiedFictionalRegistry(backup.destination,restores,manifest);
  assert.equal(auditFictionalBackup(restored.destination,manifest).status,'INVENTORY_MATCH');
  for(const [id,bytes] of original){
    assert.deepEqual(readFileSync(join(restored.destination,id+'.json')),bytes);
    assert.deepEqual(readFileSync(join(backup.destination,id+'.json')),bytes);
  }
  assert.equal(readFileSync(join(source,ids[1]+'.json'),'utf8'),'{');
  assert.deepEqual(readdirSync(source),[ids[1]+'.json']);
});
test('corrupted or missing source records block backup before destination creation',t=>{
  const {source,backups,ids,manifest}=fixture(t);
  writeFileSync(join(source,ids[0]+'.json'),'{');
  assert.throws(()=>captureFictionalInventory(source),/requires review/);
  assert.throws(()=>copyVerifiedFictionalRegistry(source,backups,manifest),/inventory mismatch/);
  rmSync(join(source,ids[0]+'.json'));
  assert.throws(()=>copyVerifiedFictionalRegistry(source,backups,manifest),/inventory mismatch/);
  assert.deepEqual(readdirSync(backups),[]);
});
test('repeated copies allocate distinct directories without replacing prior evidence',t=>{
  const {source,backups,manifest}=fixture(t);
  const a=copyVerifiedFictionalRegistry(source,backups,manifest),b=copyVerifiedFictionalRegistry(source,backups,manifest);
  assert.notEqual(a.destination,b.destination);
  for(const destination of [a.destination,b.destination])assert.equal(auditFictionalBackup(destination,manifest).status,'INVENTORY_MATCH');
});
test('unsafe destination roots and nested source copies are rejected',t=>{
  const {root,source,backups,manifest}=fixture(t);
  const alias=join(root,'alias');symlinkSync(backups,alias);
  for(const parent of [source,join(source,'nested'),alias])assert.throws(()=>copyVerifiedFictionalRegistry(source,parent,manifest));
  assert.deepEqual(readdirSync(backups),[]);
  assert.equal(auditFictionalBackup(source,manifest).status,'INVENTORY_MATCH');
});

test('interrupted copy remains visibly pending and a fresh retry preserves it',t=>{
  const {source,backups,restores,manifest}=fixture(t);
  const moduleUrl=new URL('../src/educational-lab-backup.mjs',import.meta.url).href;
  const code=`import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const link=fs.linkSync;let count=0;
fs.linkSync=(...args)=>{const result=link(...args);if(++count===1)process.kill(process.pid,'SIGKILL');return result;};
syncBuiltinESMExports();
const {copyVerifiedFictionalRegistry}=await import(${JSON.stringify(moduleUrl)});
copyVerifiedFictionalRegistry(process.argv[1],process.argv[2],JSON.parse(process.argv[3]));`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code,source,backups,JSON.stringify(manifest)],{encoding:'utf8',timeout:10000});
  assert.equal(child.signal,'SIGKILL',child.stderr);
  const names=readdirSync(backups);
  assert.equal(names.length,1);assert.match(names[0],/^\.pending-copy-/);
  const partial=join(backups,names[0]),report=reportFictionalExperiments(partial);
  assert.equal(report.status,'REVIEW_REQUIRED');
  assert.equal(report.recordCount,1);
  const subset={...manifest,fingerprints:report.records.map(x=>x.fingerprint)};
  assert.equal(auditFictionalBackup(partial,subset).status,'REVIEW_REQUIRED');
  assert.throws(()=>captureFictionalInventory(partial),/requires review/);
  assert.throws(()=>copyVerifiedFictionalRegistry(partial,restores,subset),/inventory mismatch/);
  assert.deepEqual(readdirSync(restores),[]);
  const before=readdirSync(partial).sort();
  const retry=copyVerifiedFictionalRegistry(source,backups,manifest);
  assert.equal(retry.status,'VERIFIED_COPY');
  assert.equal(auditFictionalBackup(retry.destination,manifest).status,'INVENTORY_MATCH');
  assert.deepEqual(readdirSync(partial).sort(),before);
  assert.equal(auditFictionalBackup(source,manifest).status,'INVENTORY_MATCH');
});
test('publication failure leaves even a fully copied inventory marked pending',t=>{
  const {source,backups,manifest}=fixture(t);
  const moduleUrl=new URL('../src/educational-lab-backup.mjs',import.meta.url).href;
  const code=`import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
fs.renameSync=()=>{throw Object.assign(new Error('Injected publication error'),{code:'EIO'});};
syncBuiltinESMExports();
const {copyVerifiedFictionalRegistry}=await import(${JSON.stringify(moduleUrl)});
try{copyVerifiedFictionalRegistry(process.argv[1],process.argv[2],JSON.parse(process.argv[3]));process.exitCode=2;}
catch(e){if(e.cause?.code!=='EIO')throw e;console.log(e.destination);}`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code,source,backups,JSON.stringify(manifest)],{encoding:'utf8',timeout:10000});
  assert.equal(child.status,0,child.stderr);
  const names=readdirSync(backups);assert.equal(names.length,1);
  const stage=join(backups,names[0]);assert.match(names[0],/^\.pending-copy-/);
  assert.equal(child.stdout.trim(),stage);
  const audit=auditFictionalBackup(stage,manifest);
  assert.equal(audit.matched.length,manifest.fingerprints.length);
  assert.equal(audit.status,'REVIEW_REQUIRED');
  assert.equal(auditFictionalBackup(source,manifest).status,'INVENTORY_MATCH');
});

test('parent directory sync failure reports uncertain publication without deleting evidence',t=>{
  const {source,backups,manifest}=fixture(t);
  const moduleUrl=new URL('../src/educational-lab-backup.mjs',import.meta.url).href;
  const code=`import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const rename=fs.renameSync,sync=fs.fsyncSync;let renamed=false;
fs.renameSync=(...args)=>{const result=rename(...args);renamed=true;return result;};
fs.fsyncSync=(...args)=>{if(renamed)throw Object.assign(new Error('Injected sync failure'),{code:'EIO'});return sync(...args);};
syncBuiltinESMExports();
const {copyVerifiedFictionalRegistry}=await import(${JSON.stringify(moduleUrl)});
try{copyVerifiedFictionalRegistry(process.argv[1],process.argv[2],JSON.parse(process.argv[3]));process.exitCode=2;}
catch(e){if(e.cause?.code!=='EIO')throw e;console.log(JSON.stringify({destination:e.destination,state:e.publicationState}));}`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code,source,backups,JSON.stringify(manifest)],{encoding:'utf8',timeout:10000});
  assert.equal(child.status,0,child.stderr);
  const result=JSON.parse(child.stdout);
  assert.equal(result.state,'RENAMED_BUT_NOT_CONFIRMED');
  const names=readdirSync(backups);assert.equal(names.length,1);
  assert.match(names[0],/^fictional-copy-/);
  assert.equal(result.destination,join(backups,names[0]));
  const uncertain=auditFictionalBackup(result.destination,manifest);
  assert.equal(uncertain.status,'INVENTORY_MATCH');
  assert.equal(uncertain.publicationConfirmationVerified,false);
  assert.equal(uncertain.hardwareDurabilityVerified,false);
  assert.equal(auditFictionalBackup(source,manifest).status,'INVENTORY_MATCH');
  const retry=copyVerifiedFictionalRegistry(source,backups,manifest);
  assert.notEqual(retry.destination,result.destination);
  assert.equal(auditFictionalBackup(result.destination,manifest).status,'INVENTORY_MATCH');
});

test('empty fictional inventory can be copied without implying hardware durability',t=>{
  const {root,backups}=fixture(t);
  const empty=join(root,'empty');mkdirSync(empty);
  const manifest=captureFictionalInventory(empty);
  const result=copyVerifiedFictionalRegistry(empty,backups,manifest);
  assert.equal(result.copiedCount,0);
  assert.equal(result.hardwareDurabilityVerified,false);
  assert.equal(auditFictionalBackup(result.destination,manifest).status,'INVENTORY_MATCH');
});
