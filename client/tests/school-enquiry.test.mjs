import test from 'node:test';
import assert from 'node:assert/strict';
import { enquiryMessage } from '../src/school-enquiry.ts';
import { buildWhatsAppUrl, buildSupportWhatsAppUrl, platformWhatsApp } from '../src/contact-links.ts';

const school = {
  school:'Alpha & Omega', location:'FCT', levels:['Nursery','Primary'],
  size:'100–299', needs:[], timing:'This term', role:'Owner', name:'Ada',
  goal:'School onboarding', note:'Can we import our records?'
};
test('onboarding and help share a recipient and keep separate drafts',()=>{
  const draft=enquiryMessage(school);
  const url=new URL(buildWhatsAppUrl(platformWhatsApp,draft));
  assert.equal(url.pathname,new URL(buildSupportWhatsAppUrl('Support')).pathname);
  assert.equal(url.searchParams.get('text'),draft);
  assert.match(draft,/onboard our school/);
  assert.match(draft,/Alpha & Omega/);
  assert.match(draft,/Nursery, Primary/);
  assert.match(draft,/Please guide us/);
});
test('demo reflects priorities without requesting registration',()=>{
  const draft=enquiryMessage({...school,goal:'Book a demo',needs:['Fees','Assignments & CBT']});
  assert.match(draft,/demo/);
  assert.match(draft,/Fees, Assignments & CBT/);
  assert.doesNotMatch(draft,/onboard our school/);
});
