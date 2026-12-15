import { imSummary } from './imComparison';
test('computes throughput percentage and SINR delta using valid samples only',()=>{
 const points=[{throughputBefore:10,sinrBefore:-2},{throughputBefore:null},{throughputAfter:20,sinrAfter:5}];
 expect(imSummary(points,'throughput',true)).toMatchObject({beforeAvg:10,afterAvg:20,delta:10,deltaPct:100,beforeCount:1,afterCount:1});
 expect(imSummary(points,'sinr')).toMatchObject({beforeAvg:-2,afterAvg:5,delta:7,deltaPct:null});
});
test('zero baseline never produces infinity or a fabricated percentage',()=>{
 expect(imSummary([{throughputBefore:0},{throughputAfter:20}],'throughput',true)).toMatchObject({delta:20,deltaPct:null});
 expect(imSummary([],'throughput',true)).toMatchObject({beforeAvg:null,afterAvg:null,delta:null});
});
