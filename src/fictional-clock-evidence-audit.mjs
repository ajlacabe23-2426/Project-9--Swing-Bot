// Read-only inspection of fixed, invented classroom replay reports.
import {createHash} from 'node:crypto';
import {opendir,lstat,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join,resolve,parse,sep} from 'node:path';
import {makeClockFixture,replayClockFixture} from './fictional-clock-replay.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const expected=new Map(['complete','gap','duplicate','reversed'].map(scenario=>{
  const bytes=JSON.stringify(replayClockFixture(makeClockFixture(scenario)))+'\n';
  return [hash(bytes)+'.json',bytes];
}));

// Trusted, quiescent local ancestry only; not protection against concurrent directory replacement.
async function validateRoot(directory){
  if(typeof directory!=='string'||!directory.length)throw new TypeError('Expected local evidence directory');
  const absolute=resolve(directory);let current=parse(absolute).root;
  for(const part of absolute.slice(current.length).split(sep).filter(Boolean)){
    current=join(current,part);
    const info=await lstat(current);
    if(!info.isDirectory()||info.isSymbolicLink())throw new Error('Expected local evidence directory');
  }
  return absolute;
}
async function matchesFixture(path,bytes){
  let handle;
  try{
    handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const info=await handle.stat();
    const expected=Buffer.from(bytes);
    if(!info.isFile()||info.size!==expected.length)return false;
    const actual=Buffer.alloc(expected.length+1);
    let offset=0;
    while(offset<actual.length){
      const {bytesRead}=await handle.read(actual,offset,actual.length-offset,null);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    return offset===expected.length&&actual.subarray(0,offset).equals(expected);
  }catch(error){
    if(['ENOENT','ELOOP','ENOTDIR','EISDIR','EACCES','EPERM','ENXIO'].includes(error.code))return false;
    throw error;
  }finally{if(handle)await handle.close();}
}
export async function inspectClockEvidence(directory){
  directory=await validateRoot(directory);
  const records=[];
  const dir=await opendir(directory);
  for await(const entry of dir){
    if(records.length>=128)throw new Error('Evidence inspection limit exceeded');
    const name=entry.name;
    if(name.startsWith('.pending-')){
      records.push({name,status:'INTERRUPTED_OR_ACTIVE_WRITE'});
      continue;
    }
    if(!expected.has(name)){
      records.push({name,status:'UNEXPECTED_ENTRY'});
      continue;
    }
    const path=join(directory,name);
    records.push({name,status:await matchesFixture(path,expected.get(name))?'VERIFIED_FIXTURE':'INVALID_EVIDENCE'});
  }
  records.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const verified=records.filter(x=>x.status==='VERIFIED_FIXTURE').length;
  return {schema:'fictional-clock-evidence-audit-v1',fictional:true,records,verified,
    reviewRequired:records.length===0||verified!==records.length,
    inspectionIsAtomicSnapshot:false,marketDataUsed:false,transactionsEnabled:false};
}
