import {readFile,mkdir,open,rename,unlink} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {initialState,generateScenario,step,VERSION,START_CURSOR} from './engine.mjs';
// One local process; not a remotely accessible multi-user account database.
export class PaperStore {
  constructor(file=resolve('.data/paper.json')){this.file=resolve(file);this.state=null;this.queue=Promise.resolve();}
  async init(){
    try{const state=JSON.parse(await readFile(this.file,'utf8'));if(!isValid(state)||!matchesDeterministicReplay(state))throw new Error('Invalid state: refuse to overwrite');this.state=state;}
    catch(error){if(error.code!=='ENOENT')throw error;this.state=initialState();await this.save(this.state);}
    return this.state;
  }
  async save(state){
    if(!isValid(state))throw new Error('Refusing invalid paper state');
    await mkdir(dirname(this.file),{recursive:true,mode:0o700});
    // Exclusive private staging avoids following an existing temporary-file symlink.
    const temporary=this.file+'.'+process.pid+'.'+randomUUID()+'.tmp';
    let created=false;
    try{
      const handle=await open(temporary,'wx',0o600);
      created=true;
      try{await handle.writeFile(JSON.stringify(state,null,2)+'\n','utf8');}
      finally{await handle.close();}
      await rename(temporary,this.file);
    }finally{
      if(created)await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});
    }
  }
  async mutate(updater){
    const operation=this.queue.then(async()=>{
      const next=updater(structuredClone(this.state));
      await this.save(next);this.state=next;return next;
    });
    this.queue=operation.catch(()=>{});
    return operation;
  }
}
export function isValid(s){
  return !!s&&typeof s==='object'&&s.version===VERSION&&
    Number.isSafeInteger(s.seed)&&s.seed>=1&&s.seed<=1_000_000&&
    Number.isSafeInteger(s.cursor)&&s.cursor>=START_CURSOR&&s.cursor<190&&
    Number.isFinite(s.cash)&&s.cash>=0&&Number.isFinite(s.quantity)&&s.quantity>=0&&
    (s.pending===null||(['ENTER','EXIT'].includes(s.pending?.side)&&typeof s.pending.signalDate==='string'))&&
    Array.isArray(s.trades)&&s.trades.length<=190&&Array.isArray(s.events)&&s.events.length<=380&&
    Array.isArray(s.equity)&&s.equity.length===s.cursor-START_CURSOR+1;
}

/**
 * Verify a restored paper ledger against the entire fixed synthetic replay.
 * A well-formed JSON object can still contain invented cash, trades or equity.
 * This is a local corruption/tamper check, not evidence of real trading.
 */
export function matchesDeterministicReplay(saved){
  if(!isValid(saved))return false;
  try{
    const bars=generateScenario(saved.seed);
    let expected=initialState(saved.seed);
    while(expected.cursor<saved.cursor)expected=step(expected,bars).state;
    return isDeepStrictEqual(saved,expected);
  }catch{return false;}
}
