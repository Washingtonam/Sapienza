import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mobileLinks,portalMenu} from '../src/portalMenu.ts';

test('admin shortcuts respect filtered paths and avoid duplicate student links',()=>{
 const groups=[['Daily',[['Dashboard','/admin'],['Alerts','/notifications'],['Finance','/admin/finance']]],['Students',[['Profiles','/admin/student-profiles'],['Register','/admin/students']]]];
 assert.deepEqual(mobileLinks(groups).map(x=>x.label),['Home','Students','Finance','Alerts']);
 assert.deepEqual(mobileLinks([groups[0]]).map(x=>x.path),['/admin','/admin/finance','/notifications']);
});
test('role menus only surface allowed destinations and omit alerts in preview',()=>{
 const cases=[
 ['teacher','/staff','/staff/attendance','/timetable'],
 ['head_teacher','/staff','/academic-setup','/staff/attendance-command'],
 ['student','/student','/student/assignments','/student/records'],
 ['parent','/family/welfare','/family/fees','/timetable'],
 ['bursar','/bursar','/bursar/invoices','/bursar/payments'],
 ['registrar','/registrar','/registrar/students','/registrar/classes'],
 ['secretary','/staff','/staff/admissions','/staff/students'],
 ['school_nurse','/staff','/staff/welfare/health','/operations/inventory'],
 ['pta_executive','/staff','/support','/calendar']
 ];
 for(const [role,...paths] of cases){
  const groups=portalMenu([role],paths.map(path=>[path,path]));
  assert.deepEqual(mobileLinks(groups).map(x=>x.path),paths,role);
 }
});
