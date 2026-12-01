// Standalone, bounded classroom exercise. The observations are invented thermometer
// readings, not market data. No inputs, external connections, signals or actions.
import {createHash} from 'node:crypto';
const fixture=Object.freeze([
  Object.freeze([200,201,199,202]),
  Object.freeze([210,211,209,210]),
  Object.freeze([220,222,218,220])
]);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function classroomSensorReport(){
  const reference=[200,210,220];
  const rounds=fixture.map((readings,index)=>{
    const sum=readings.reduce((a,b)=>a+b,0);
    // Integers in tenths of a degree; the rational mean remains exact.
    const absoluteErrorSum=readings.reduce((a,b)=>a+Math.abs(b-reference[index]),0);
    return {round:index+1,referenceTenths:reference[index],readings:[...readings],
      mean:{numerator:sum,denominator:readings.length},
      absoluteError:{numerator:absoluteErrorSum,denominator:readings.length}};
  });
  const sampleCount=rounds.reduce((total,round)=>total+round.readings.length,0);
  const absoluteErrorSum=rounds.reduce((total,round)=>total+round.absoluteError.numerator,0);
  const signedErrorSum=rounds.reduce((total,round)=>total+round.mean.numerator-round.referenceTenths*round.readings.length,0);
  const summary={sampleCount,meanAbsoluteError:{numerator:absoluteErrorSum,denominator:sampleCount},
    meanSignedError:{numerator:signedErrorSum,denominator:sampleCount}};
  const evidence={schema:'classroom-thermometer-v2',fictional:true,
    units:'tenths of a degree',roundCount:rounds.length,fixtureDigest:digest(fixture),
    rounds,summary,limitations:'Fixed invented measurements only; no real-world performance or future prediction claim.'};
  return {...evidence,reportDigest:digest(evidence)};
}
