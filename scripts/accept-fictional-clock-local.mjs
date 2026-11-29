// Local acceptance of non-financial classroom components only.
import {spawnSync} from 'node:child_process';
import {platform,arch,release} from 'node:os';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {realpathSync} from 'node:fs';
import {assessClassroomRevision} from '../src/classroom-revision-gate.mjs';
import {assessClassroomTestResult} from '../src/classroom-test-result.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
if(!((args.length===2||args.length===3)&&args[0]==='--expected-revision'&&/^[0-9a-f]{40}$/.test(args[1])&&(args.length===2||args[2]==='--browser'))){
  console.error('Usage: node scripts/accept-fictional-clock-local.mjs --expected-revision FULL_SHA [--browser]');
  process.exitCode=1;
}else{
  const run=(binary,argv,env=process.env)=>spawnSync(binary,argv,{
    cwd:root,env,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024
  });
  // Do not allow inherited Git redirection variables to choose another checkout.
  const gitEnv=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
  const top=run('git',['rev-parse','--show-toplevel'],gitEnv);
  const revision=run('git',['rev-parse','--verify','HEAD'],gitEnv);
  const status=run('git',['status','--porcelain=v1','--untracked-files=all','--ignore-submodules=none'],gitEnv);
  let sameRoot=false;
  try{
    sameRoot=top.status===0&&!top.error&&!top.signal&&realpathSync(top.stdout.trim())===realpathSync(root);
  }catch{}
  const revisionGate=assessClassroomRevision(args[1],revision,status,sameRoot);
  const report={scope:'FICTIONAL_CLASSROOM_COMPONENTS_ONLY',platform:platform(),architecture:arch(),
    osRelease:release(),node:process.version,revision:revision.status===0?revision.stdout.trim():null,
    expectedRevision:args[1],revisionGate,cleanCheckout:status.status===0&&status.stdout==='',checks:[],
    physicalDeviceIdentityVerified:false,independentReviewerVerified:false,
    marketDataUsed:false,transactionsEnabled:false};
  if(revisionGate.result!=='PASS'){
    report.result='FAIL';
    console.log(JSON.stringify(report,null,2));
    process.exitCode=1;
  }else{
  const suites={
    "revision-gate": [
      "only a clean matching full revision is accepted",
      "classroom runner rejects wrong revision or dirty checkout before tests"
    ],
    "replay": [
      "continuous fictional replay crosses leap day and midnight without losing observations",
      "missing, duplicate and reversed fictional observations remain explicit",
      "arbitrary observations and altered fixtures are rejected",
      "concurrent evidence saves are deterministic, idempotent and survive reopening",
      "corrupted immutable evidence is never overwritten",
      "a symlinked evidence root is rejected"
    ],
    "crash": [
      "fictional evidence process interruption before publication",
      "fictional evidence process interruption after publication"
    ],
    "evidence-audit": [
      "audit verifies deterministic fictional reports and preserves interrupted artifacts",
      "audit rejects symlinked evidence and bounds directory enumeration"
    ],
    "statistics": [
      "fictional descriptive statistics agree with separate integer-sum calculation",
      "duplicates and reversals do not bias descriptive values; gaps are not imputed"
    ],
    "audit-report": [
      "report separates observed integrity from complete fixture coverage",
      "unexpected local filenames are escaped and evidence remains unchanged"
    ],
    "cli-acceptance": [
      "separate classroom CLI sessions reproduce identical evidence and standalone reports"
    ],
    "result-parser": [
      "complete consistent TAP evidence passes, including CRLF output",
      "exit zero cannot promote missing or nonexecuted evidence",
      "inconsistent, repeated, failed, cancelled and unsafe integer counts fail",
      "real Node reporter output distinguishes passed and skipped fixture tests",
      "required named tests must actually be reported as passed",
      "rejects contradictory named TAP evidence"
    ]
  };
  function check(name,argv,env,requiredNames){
    const cleanEnv={...process.env,...env};
    delete cleanEnv.NODE_OPTIONS;
    delete cleanEnv.NODE_TEST_CONTEXT;
    const r=run(process.execPath,['--test-reporter=tap',...argv],cleanEnv);
    const assessment=assessClassroomTestResult(r,requiredNames);
    report.checks.push({name,...assessment,exitCode:r.status,
      error:assessment.result==='PASS'?null:String(r.error?.message||r.stderr||r.stdout||assessment.reason).slice(-2000)});
  }
  for(const [suite,required] of Object.entries(suites))
    check('offline '+suite,['--test',resolve(root,'tests','fictional-clock-'+suite+'.test.mjs')],undefined,required);
  if(args.includes('--browser')){
    const binary=process.env.CHROME_BIN||(platform()==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
    check('sandboxed browser',['--test',resolve(root,'tests/browser-fictional-clock-report.test.mjs')],
      {...process.env,RUN_CLOCK_BROWSER:'1',CHROME_BIN:binary},
      ['sandboxed Chromium renders standalone fictional evidence report at desktop and mobile widths']);
  }else report.checks.push({name:'sandboxed browser',result:'NOT_RUN'});
  report.result=report.checks.some(x=>x.result==='FAIL')?'FAIL':
    report.cleanCheckout&&report.revision&&report.checks.every(x=>x.result==='PASS')?'PASS_COMPONENTS_ONLY':'INCOMPLETE';
  console.log(JSON.stringify(report,null,2));
  if(report.result!=='PASS_COMPONENTS_ONLY')process.exitCode=report.result==='FAIL'?1:2;
  }
}
