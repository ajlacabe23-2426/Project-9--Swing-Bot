// Interpret Node's explicit TAP summary for non-financial classroom QA.
const fields=['tests','pass','fail','cancelled','skipped','todo'];
export function assessClassroomTestResult(run,requiredNames=[]){
  const passedNames=new Set();
  const counts={};
  let plan=null,topLevelCount=0,invalidTopLevel=false,contradictoryResult=false;
  for(const line of String(run.stdout??'').split(/\r?\n/)){
    if(/^\s*(?:not ok(?:\s|$)|Bail out!)/i.test(line)||/^\s*ok \d+ - .* # (?:SKIP|TODO)(?:\s|$)/i.test(line))contradictoryResult=true;
    const passed=/^ok (\d+) - (.+)$/.exec(line);
    if(passed){
      topLevelCount++;
      if(Number(passed[1])!==topLevelCount||passedNames.has(passed[2]))invalidTopLevel=true;
      passedNames.add(passed[2]);
    }
    const planned=/^1\.\.(\d+)$/.exec(line);
    if(planned){
      if(plan!==null||!Number.isSafeInteger(Number(planned[1])))invalidTopLevel=true;
      plan=Number(planned[1]);
    }
    const m=/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(line);
    if(!m)continue;
    const key=m[1],value=Number(m[2]);
    if(Object.hasOwn(counts,key)||!Number.isSafeInteger(value))
      return {result:'FAIL',counts:null,reason:'Invalid or repeated TAP summary'};
    counts[key]=value;
  }
  if(run.error||run.status!==0||run.signal)
    return {result:'FAIL',counts:null,reason:'Test process did not exit successfully'};
  if(!fields.every(k=>Object.hasOwn(counts,k)))
    return {result:'INCOMPLETE',counts:null,reason:'Required TAP counts missing'};
  if(counts.tests!==counts.pass+counts.fail+counts.cancelled+counts.skipped+counts.todo)
    return {result:'FAIL',counts,reason:'Inconsistent TAP counts'};
  if(counts.fail||counts.cancelled)
    return {result:'FAIL',counts,reason:'Failed or cancelled tests'};
  if(!counts.tests||counts.skipped||counts.todo)
    return {result:'INCOMPLETE',counts,reason:'Required tests not executed'};
  if(contradictoryResult)return {result:'FAIL',counts,reason:'Contradictory TAP result or directive'};
  const missing=requiredNames.filter(name=>!passedNames.has(name));
  if(missing.length)return {result:'INCOMPLETE',counts,reason:'Required named tests absent',missing};
  if(requiredNames.length){
    if(invalidTopLevel||topLevelCount>counts.pass||plan!==null&&plan!==topLevelCount)
      return {result:'FAIL',counts,reason:'Contradictory named TAP evidence'};
    if(plan===null)return {result:'INCOMPLETE',counts,reason:'Top-level TAP plan missing'};
  }
  return {result:'PASS',counts,reason:null};
}
