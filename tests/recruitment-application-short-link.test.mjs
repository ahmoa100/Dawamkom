import test from 'node:test';
import assert from 'node:assert/strict';
import { findApplicationShortLink, saveApplicationForm } from '../recruitment-application-forms.mjs';
import { applicationShortCode, applicationShortPath } from '../public/recruitment-application-page.js';

function partner(id, active=true) {
  const campaign={id:'c-'+id,title:'موظف استقبال'};
  saveApplicationForm(campaign,{title:'التقديم',introduction:'',active,questions:[]});
  return {id, workspace:{recruitment:{version:0,candidates:[],campaigns:[campaign]}}, form:campaign.applicationForm};
}

test('short application link opens the same long form link',()=>{
  const company=partner('11111111-1111-4111-8111-111111111111');
  const code=applicationShortCode(company.form.id);
  assert.match(code,/^[a-f0-9]{8}$/);
  assert.equal(applicationShortPath(company.form.id),'/a/'+code);
  assert.equal(findApplicationShortLink([company],code),'/company/'+company.id+'/apply/'+company.form.id);
  assert.equal(findApplicationShortLink([company],code.toUpperCase()),'/company/'+company.id+'/apply/'+company.form.id);
});

test('short link is refused for stopped forms, suspended companies, bad codes and clashes',()=>{
  const stopped=partner('22222222-2222-4222-8222-222222222222',false);
  assert.equal(findApplicationShortLink([stopped],applicationShortCode(stopped.form.id)),undefined);
  const suspended={...partner('33333333-3333-4333-8333-333333333333'),suspended:true};
  assert.equal(findApplicationShortLink([suspended],applicationShortCode(suspended.form.id)),undefined);
  assert.equal(findApplicationShortLink([suspended],'../x'),undefined);
  const a=partner('44444444-4444-4444-8444-444444444444');
  const b=partner('55555555-5555-4555-8555-555555555555');
  b.workspace.recruitment.campaigns[0].applicationForm.id=a.form.id.slice(0,8)+'-ffff-4fff-8fff-ffffffffffff';
  assert.equal(findApplicationShortLink([a,b],applicationShortCode(a.form.id)),undefined);
});
