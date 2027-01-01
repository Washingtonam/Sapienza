import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleRecords,timetable,grade } from '../src/demo-data.ts';

test('sample documents reflect a payment, attendance and an exam score of zero',()=>{
 const data=sampleRecords(50000,0,['Present','Absent','Late'],0);
 assert.equal(data[1].rows.at(-1)[1],'₦70,000');
 assert.equal(data[2].rows.at(-1)[1],'1 of 3');
 assert.deepEqual(data[3].rows[1],['Mathematics','16','0','16','F']);
 assert.equal(grade(70),'A');
});
test('each weekly rotation has five days and four distinct lessons per morning',()=>{
 assert.notDeepEqual(timetable(0),timetable(1));
 for(let i=0;i<5;i++){
 const rows=timetable(i);
 assert.equal(rows.length,5);
 for(const row of rows)assert.equal(new Set(row.slice(1)).size,4);
 }
});

import { renderSamples } from '../src/demo-data.ts';
test('print pack uses the preview colour and escapes names on every sample',()=>{
 const docs=sampleRecords(50000,68,['Present','Late','Absent'],1);
 const html=renderSamples(docs,{name:'A & B <Academy>',colour:'Plum'});
 assert.equal(html.match(/<article>/g)?.length,5);
 assert.equal(html.match(/SAMPLE ONLY/g)?.length,5);
 assert.equal(html.match(/A &amp; B &lt;Academy&gt;/g)?.length,6);
 assert.ok(html.includes('#633b78'));
 assert.ok(!html.includes('<Academy>'));
});
