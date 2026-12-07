import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationContactForEmail, ApplicationEmailVerification, applicationReviewPage,
  resolveApplicationReview, saveApplicationForm, submitApplication } from '../recruitment-application-forms.mjs';

const today='2026-12-08';
const saved={id:'old',name:'هدى خالد القحطاني',phone:'966555010472',email:'old@example.test',
  city:'تبوك',doNotContact:true,englishAssessment:{value:5}};

function fixture(contacts=[saved]) {
  const campaign={id:'reception',title:'موظف استقبال'};
  saveApplicationForm(campaign,{title:'التقديم على استقبال',introduction:'',active:true,questions:[]});
  const recruitment={version:0,candidates:structuredClone(contacts),campaigns:[campaign]};
  const submit=(fields={},proofs=[])=>submitApplication(recruitment,campaign.applicationForm.id,{
    name:saved.name,phone:'٠٥٥٥٠١٠٤٧٢',email:saved.email,city:'الرياض',answers:{},
    version:campaign.applicationForm.version,...fields,
  },today,proofs);
  return {campaign,recruitment,submit};
}

test('email codes expire, are limited to five attempts, and cannot be reused or moved to another form',()=>{
  const verification=new ApplicationEmailVerification();
  const original=verification.issue('company|first-form',saved.email,0);
  assert.throws(()=>verification.issue('company|first-form',saved.email,59000),/دقيقة/);
  assert.throws(()=>verification.verify('company|another-form',original.id,original.code,59000),/انتهت/);
  const wrong=original.code==='123456'?'234567':'123456';
  for(let attempt=0;attempt<5;attempt++)
    assert.throws(()=>verification.verify('company|first-form',original.id,wrong,59000),/غير صحيح/);
  assert.throws(()=>verification.verify('company|first-form',original.id,original.code,59000),/انتهت/);
  const next=verification.issue('company|first-form',saved.email,61000);
  const result=verification.verify('company|first-form',next.id,next.code,62000);
  assert.throws(()=>verification.verify('company|first-form',next.id,next.code,62000),/انتهت/);
  assert.throws(()=>verification.emails('another-company|first-form',[result.proof],62000),/انتهت/);
  assert.deepEqual(verification.emails('company|first-form',[result.proof],62000),[saved.email]);
  assert.throws(()=>verification.emails('company|first-form',[result.proof],1862001),/انتهت/);
});

test('verified identity updates existing fields and preserves contact restrictions and earlier submissions',()=>{
  const {campaign,recruitment,submit}=fixture();
  const [contact]=recruitment.candidates;
  assert.equal(submit({name:'هدى القحطاني'},[saved.email]),true);
  assert.equal(submit({name:'هدى خالد القحطاني',email:'new@example.test'},[saved.email,'new@example.test']),true);
  assert.equal(contact.name,saved.name);
  assert.equal(contact.email,'new@example.test');
  assert.equal(contact.phone,'966555010472');
  assert.equal(contact.city,'الرياض');
  assert.equal(contact.doNotContact,true);
  assert.deepEqual(contact.englishAssessment,{value:5});
  assert.equal(contact.applications.length,1);
  assert.equal(contact.applications[0].previousSubmissions[0].name,'هدى القحطاني');
  assert.equal(campaign.applicationForm.submissionCount,1);
});

test('unverified matches queue once, and review can merge into an existing contact or keep separate',()=>{
  const {recruitment,submit}=fixture();
  assert.equal(submit({email:'updated@example.test'},[saved.email]),true);
  assert.equal(submit({email:'updated@example.test'},[saved.email]),false);
  assert.equal(recruitment.candidates.length,1);
  assert.equal(recruitment.candidates[0].email,saved.email);
  const {items}=applicationReviewPage(recruitment,new URLSearchParams());
  const review=applicationReviewPage(recruitment,new URLSearchParams({id:items[0].id}));
  assert.match(review.matches[0].reasons[0],/الجوال/);
  assert.throws(()=>resolveApplicationReview(recruitment,{reviewId:review.id,candidateId:'old',decision:'merge',version:0}),/تغيّرت/);
  resolveApplicationReview(recruitment,{reviewId:review.id,candidateId:'old',decision:'merge',version:review.version});
  assert.equal(recruitment.candidates[0].email,'updated@example.test');
  assert.equal(recruitment.applicationReviews.length,0);
  assert.equal(submit({name:'هدى أحمد القحطاني',email:'separate@example.test'}),true);
  resolveApplicationReview(recruitment,{reviewId:recruitment.applicationReviews[0].id,decision:'separate',version:recruitment.version});
  assert.equal(recruitment.candidates.length,2);
});

test('conflicting existing contact fields stay out of the primary record even when the review is merged',()=>{
  const second={id:'another',name:'ريم آل سالم',phone:'966555010473',email:'another@example.test'};
  const {recruitment,submit}=fixture([saved,second]);
  assert.equal(submit({phone:second.phone},[saved.email]),true);
  const id=recruitment.applicationReviews[0].id;
  const review=applicationReviewPage(recruitment,new URLSearchParams({id}));
  assert.equal(review.matches.length,2);
  assert.equal(review.matches.find(item=>item.id==='old').phoneInAnotherContact,true);
  resolveApplicationReview(recruitment,{reviewId:id,candidateId:'old',decision:'merge',version:review.version});
  assert.equal(recruitment.candidates[0].phone,saved.phone);
  assert.equal(recruitment.candidates[0].applications[0].phone,second.phone);
  assert.deepEqual(recruitment.candidates[1],second);
  assert.equal(applicationContactForEmail({candidates:[saved,{...saved,id:'duplicate'}]},saved.email),null);
});

test('copied questions get new identifiers, hidden follow-ups are ignored, and city choices are validated',()=>{
  const {campaign,recruitment,submit}=fixture([]);
  saveApplicationForm(campaign,{title:'الفرص',introduction:'',active:true,questions:[
    {id:'experience',type:'yesNo',label:'هل لديك خبرة؟',required:true},
    {id:'years',type:'short',label:'كم سنة؟',required:true,condition:{questionId:'experience',value:'نعم'}},
    {id:'days',type:'multiple',label:'الأيام',required:true,options:['الأحد','الاثنين']},
  ]});
  const [experience,years,days]=campaign.applicationForm.questions;
  const duplicate={id:'new-campaign',title:'ترشيح آخر'};
  saveApplicationForm(duplicate,campaign.applicationForm);
  assert.notEqual(duplicate.applicationForm.questions[0].id,experience.id);
  assert.equal(duplicate.applicationForm.questions[1].condition.questionId,duplicate.applicationForm.questions[0].id);
  const answers={[experience.id]:'لا',[years.id]:'مخفي',[days.id]:['الأحد','الاثنين']};
  assert.throws(()=>submit({city:'مدينة خارج القائمة',answers}),/اختر مدينة/);
  assert.throws(()=>submit({answers:{...answers,[experience.id]:'نعم',[years.id]:''}}),/الحقول المطلوبة/);
  assert.throws(()=>submit({answers:{...answers,[days.id]:['الأحد','الأحد']}}),/اختر الإجابات/);
  assert.equal(submit({answers}),true);
  assert.deepEqual(recruitment.candidates[0].applications[0].answers,[
    {label:'هل لديك خبرة؟',value:'لا'},{label:'الأيام',value:['الأحد','الاثنين']},
  ]);
});
