import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {classroomSensorReport} from '../src/classroom-sensor-report.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
test('fixed classroom readings have exact hand-checked summaries',()=>{
  const report=classroomSensorReport();
  assert.equal(report.fictional,true);
  assert.equal(report.roundCount,3);
  assert.deepEqual(report.rounds.map(r=>r.mean),[
    {numerator:802,denominator:4},{numerator:840,denominator:4},{numerator:880,denominator:4}]);
  assert.deepEqual(report.rounds.map(r=>r.absoluteError.numerator),[4,2,4]);
  const {reportDigest,...evidence}=report;
  assert.equal(reportDigest,hash(evidence));
  assert.equal(report.fixtureDigest,hash(report.rounds.map(r=>r.readings)));
});
test('separate processes generate identical report bytes and reject arguments',()=>{
  const path=new URL('../scripts/classroom-sensor-report.mjs',import.meta.url);
  const filename=decodeURIComponent(path.pathname);
  const a=execFileSync(process.execPath,[filename]);
  const b=execFileSync(process.execPath,[filename]);
  assert.deepEqual(a,b);
  assert.deepEqual(JSON.parse(a),classroomSensorReport());
  const rejected=spawnSync(process.execPath,[filename,'extra'],{encoding:'utf8'});
  assert.equal(rejected.status,2);
  assert.equal(rejected.stdout,'');
});
test('returned report cannot mutate the fixed fixture',()=>{
  const report=classroomSensorReport();
  report.rounds[0].readings[0]=999;
  assert.equal(classroomSensorReport().rounds[0].readings[0],200);
});
