import {classroomSensorReport} from '../src/classroom-sensor-report.mjs';
if(process.argv.length!==2){
  console.error('This fixed classroom exercise accepts no arguments.');
  process.exitCode=2;
}else{
  console.log(JSON.stringify(classroomSensorReport(),null,2));
}
