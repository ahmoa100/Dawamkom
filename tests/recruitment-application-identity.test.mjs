import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationContactFields, applicationContactForEmail, ApplicantIdentityVerification, applicationPreviousAnswers, applicationReviewPage, maskedEmail, maskedPhone, returningApplicant,
  deleteApplicationForm, findApplicationForm, resolveApplicationReview, saveApplicationForm, submitApplication } from '../recruitment-application-forms.mjs';

const today='2026-12-08';
const saved={id:'old',name:'هدى خالد القحطاني',phone:'966555010472',email:'old@example.test',
  city:'تبوك',doNotContact:true,englishAssessment:{value:5},applications:[]};
const verifiedOld=[{contactId:'old',channel:'whatsapp'}];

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

test('an existing 15-question form can save and receive 30 answers and rejects 31 questions',()=>{
  const {campaign,recruitment,submit}=fixture();
  const questions=Array.from({length:31},(_,i)=>({label:'سؤال '+(i+1),type:'short',required:true}));
  saveApplicationForm(campaign,{...campaign.applicationForm,questions:questions.slice(0,15)});
  const original=campaign.applicationForm;
  saveApplicationForm(campaign,{...original,questions:[...original.questions,...questions.slice(15,30)]});
  const expanded=campaign.applicationForm;
  assert.equal(expanded.questions.length,30);
  assert.deepEqual(expanded.questions.slice(0,15),original.questions);
  assert.throws(()=>saveApplicationForm(campaign,{...expanded,questions:[...expanded.questions,questions[30]]}),/٣٠ سؤالًا/);
  assert.equal(campaign.applicationForm,expanded);
  const answers=Object.fromEntries(expanded.questions.map(({id},i)=>[id,'إجابة '+(i+1)]));
  assert.equal(submit({answers},verifiedOld),true);
  assert.equal(recruitment.candidates[0].applications[0].answers.length,30);
});

test('editing preserves creation dates and deleting a form preserves its received applications',()=>{
  const {campaign,recruitment,submit}=fixture();
  const original=campaign.applicationForm;
  assert.ok(Number.isFinite(Date.parse(original.createdAt)));
  saveApplicationForm(campaign,{...original,title:'نموذج استقبال محدث'});
  assert.equal(campaign.applicationForm.createdAt,original.createdAt);
  assert.equal(campaign.applicationForm.id,original.id);
  assert.equal(submit({},verifiedOld),true);
  const answers=structuredClone(recruitment.candidates[0].applications);
  assert.equal(answers.length,1);
  assert.equal(deleteApplicationForm(campaign,original.id,original.version),false);
  assert.equal(deleteApplicationForm(campaign,'other',campaign.applicationForm.version),false);
  assert.equal(deleteApplicationForm(campaign,original.id,campaign.applicationForm.version),true);
  assert.equal(findApplicationForm(recruitment,original.id),undefined);
  assert.deepEqual(recruitment.candidates[0].applications,answers);
  saveApplicationForm(campaign,original);
  assert.notEqual(campaign.applicationForm.id,original.id);
  assert.ok(Number.isFinite(Date.parse(campaign.applicationForm.createdAt)));
  delete campaign.applicationForm.createdAt;
  saveApplicationForm(campaign,original);
  assert.equal(campaign.applicationForm.createdAt,undefined);
});

test('applicant codes are hashed, last ten minutes, allow five tries, limit resends and cannot move forms',()=>{
  const verification=new ApplicantIdentityVerification({dailyLimit:100});
  const lookup=verification.lookup('company|first-form','old',['whatsapp','email'],0);
  assert.throws(()=>verification.issue('company|another-form',lookup,'whatsapp',0),/انتهت/);
  assert.throws(()=>verification.issue('company|first-form',lookup,'sms',0),/اختر/);
  const original=verification.issue('company|first-form',lookup,'whatsapp',0);
  assert.equal(original.channel,'whatsapp');
  const stored=[...verification.challenges.values()][0];
  assert.equal(stored.code,undefined);
  assert.ok(!JSON.stringify(stored).includes(original.code));
  assert.throws(()=>verification.issue('company|first-form',lookup,'whatsapp',59000),/دقيقة/);
  assert.throws(()=>verification.verify('company|another-form',original.id,original.code,1000),/انتهت/);
  const wrong=original.code==='123456'?'234567':'123456';
  for(let attempt=0;attempt<4;attempt++)
    assert.throws(()=>verification.verify('company|first-form',original.id,wrong,1000),/غير صحيح/);
  assert.throws(()=>verification.verify('company|first-form',original.id,wrong,1000),/انتهت محاولات/);
  assert.throws(()=>verification.verify('company|first-form',original.id,original.code,1000),/انتهت/);
  const lookup2=verification.lookup('company|first-form','old',['whatsapp','email'],61000);
  const late=verification.issue('company|first-form',lookup2,'whatsapp',61000);
  assert.throws(()=>verification.verify('company|first-form',late.id,late.code,61000+600000),/انتهت/);
  const lookup3=verification.lookup('company|first-form','old',['whatsapp','email'],130000);
  const next=verification.issue('company|first-form',lookup3,'whatsapp',130000);
  const result=verification.verify('company|first-form',next.id,next.code,131000);
  assert.equal(result.contactId,'old');
  assert.throws(()=>verification.verify('company|first-form',next.id,next.code,131000),/انتهت/);
  assert.throws(()=>verification.people('another-company|first-form',[result.proof],131000),/انتهت/);
  assert.deepEqual(verification.people('company|first-form',[result.proof],131000),verifiedOld);
  assert.throws(()=>verification.people('company|first-form',[result.proof],131000+1800001),/انتهت/);
  const lookup4=verification.lookup('company|first-form','old',['whatsapp','email'],200000);
  assert.throws(()=>verification.issue('company|first-form',lookup4,'email',200000),/رموزًا كثيرة/);
});

test('the site-wide daily cap stops codes for everyone',()=>{
  const verification=new ApplicantIdentityVerification({dailyLimit:1});
  verification.issue('c|f',verification.lookup('c|f','a',['email'],0),'email',0);
  assert.throws(()=>verification.issue('c|f',verification.lookup('c|f','b',['email'],0),'email',0),/غير متاح/);
  verification.issue('c|f',verification.lookup('c|f','b',['email'],86400000),'email',86400000);
});

test('returning applicant lookup only answers for one clear person with an earlier application',()=>{
  const withApplication={...saved,applications:[{campaignId:'x',answers:[]}]};
  const other={id:'other',name:'ريم',phone:'966555010473',email:'other@example.test',applications:[{}]};
  const recruitment={candidates:[withApplication,other,{id:'imported',phone:'966555010474',email:'imported@example.test'}]};
  assert.equal(returningApplicant(recruitment,{email:'OLD@example.test'})?.id,'old');
  assert.equal(returningApplicant(recruitment,{phone:'0555010472'})?.id,'old');
  assert.equal(returningApplicant(recruitment,{phone:'٠٥٥٥٠١٠٤٧٢',email:'old@example.test'})?.id,'old');
  assert.equal(returningApplicant(recruitment,{email:'old@example.test',phone:'0555010473'}),null);
  assert.equal(returningApplicant(recruitment,{email:'imported@example.test'}),null);
  assert.equal(returningApplicant(recruitment,{email:'nobody@example.test'}),null);
  assert.equal(returningApplicant(recruitment,{}),null);
  assert.equal(returningApplicant({candidates:[{...withApplication,removedFromContactsOn:'2026-12-01'}]},{email:saved.email}),null);
});

test('earlier answers fill the current form by question id or matching question text, only when still valid',()=>{
  const form={questions:[
    {id:'q1',label:'المؤهل',type:'choice',options:['بكالوريوس','ماجستير']},
    {id:'q2',label:'الأيام',type:'multiple',options:['الأحد','الاثنين']},
    {id:'q3',label:'نبذة',type:'long',options:[]},
    {id:'q4',label:'سؤال جديد',type:'short',options:[]},
    {id:'q5',label:'الخبرة',type:'yesNo',options:[]},
  ]};
  const contact={applications:[
    {campaignId:'old',date:'2026-01-01',answers:[{label:'المؤهل',value:'دبلوم'}]},
    {campaignId:'recent',date:'2026-06-01',answers:[{label:'المؤهل',value:'ماجستير'},{label:'الأيام',value:['الأحد','الجمعة']},
      {questionId:'q3',label:'نص قديم',value:'خبرة في الاستقبال'},{label:'الخبرة',value:'ربما'}]},
  ]};
  assert.deepEqual(applicationPreviousAnswers(contact,form,'another'),{q1:'ماجستير',q2:['الأحد'],q3:'خبرة في الاستقبال'});
  assert.deepEqual(applicationPreviousAnswers(contact,form,'old'),{});
  assert.deepEqual(applicationPreviousAnswers({},form,'x'),{});
});

test('verified identity updates existing fields and preserves contact restrictions and earlier submissions',()=>{
  const {campaign,recruitment,submit}=fixture();
  const [contact]=recruitment.candidates;
  assert.equal(submit({name:'هدى القحطاني'},verifiedOld),true);
  assert.equal(submit({name:'هدى خالد القحطاني',email:'new@example.test'},verifiedOld),true);
  assert.equal(contact.name,saved.name);
  assert.equal(contact.email,'new@example.test');
  assert.equal(contact.phone,'966555010472');
  assert.equal(contact.city,'الرياض');
  assert.equal(contact.doNotContact,true);
  assert.deepEqual(contact.englishAssessment,{value:5});
  assert.equal(contact.applications.length,1);
  assert.equal(contact.applications[0].previousSubmissions[0].name,'هدى القحطاني');
  assert.equal(contact.applications[0].verifiedBy,'whatsapp');
  assert.equal(recruitment.candidates.length,1);
  assert.equal(campaign.applicationForm.submissionCount,1);
  const second={id:'cashier',title:'كاشير'};
  saveApplicationForm(second,{title:'التقديم على كاشير',introduction:'',active:true,questions:[]});
  recruitment.campaigns.push(second);
  assert.equal(submitApplication(recruitment,second.applicationForm.id,{name:saved.name,phone:saved.phone,email:'new@example.test',
    city:'تبوك',answers:{},version:second.applicationForm.version},today,verifiedOld),true);
  assert.equal(recruitment.candidates.length,1);
  assert.equal(contact.applications.length,2);
});

test('unverified matches queue once, and review can merge into an existing contact or keep separate',()=>{
  const {recruitment,submit}=fixture();
  assert.equal(submit({email:'updated@example.test'}),true);
  assert.equal(submit({email:'updated@example.test'}),false);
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
  assert.equal(submit({phone:second.phone},verifiedOld),true);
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
  assert.throws(()=>submit({city:'مدينة خارج القائمة',answers}),/اختر المدينة/);
  assert.throws(()=>submit({city:'',answers}),/اختر المدينة/);
  assert.throws(()=>submit({answers:{...answers,[experience.id]:'نعم',[years.id]:''}}),/الحقول المطلوبة/);
  assert.throws(()=>submit({answers:{...answers,[days.id]:['الأحد','الأحد']}}),/اختر الإجابات/);
  assert.equal(submit({answers}),true);
  assert.deepEqual(recruitment.candidates[0].applications[0].answers,[
    {questionId:experience.id,label:'هل لديك خبرة؟',value:'لا'},{questionId:days.id,label:'الأيام',value:['الأحد','الاثنين']},
  ]);
});

test('older forms retain all four fields and saving a form preserves explicitly removed fields',()=>{
  const {campaign}=fixture();
  const orig=campaign.applicationForm;
  assert.deepEqual(orig.contactFields,['name','phone','email','city']);
  delete orig.contactFields;
  saveApplicationForm(campaign,{...orig,contactFields:['city','phone']});
  assert.deepEqual(campaign.applicationForm.contactFields,['phone','city']);
  const {contactFields,...legacySave}=campaign.applicationForm;
  saveApplicationForm(campaign,legacySave);
  assert.deepEqual(campaign.applicationForm.contactFields,contactFields);
  assert.throws(()=>saveApplicationForm(campaign,{...legacySave,contactFields:[]}),/أضف حقلًا أو سؤالًا/);
  assert.throws(()=>saveApplicationForm(campaign,{...legacySave,contactFields:['unknown']}),/الحقول الأساسية/);
});

test('a sparse form ignores omitted fields and preserves them when a matching contact is merged',()=>{
  const {campaign,recruitment,submit}=fixture([saved,{...saved,id:'blank',name:'سجل تجريبي',phone:'',email:''}]);
  saveApplicationForm(campaign,{...campaign.applicationForm,contactFields:['phone']});
  const result=submit({name:null,email:'uncollected@example.test',city:'invalid'});
  assert.equal(result,true);
  const review=applicationReviewPage(recruitment,new URLSearchParams({id:recruitment.applicationReviews[0].id}));
  assert.deepEqual(review.matches.map(item=>item.id),['old']);
  assert.equal(review.application.name,'');
  assert.equal(review.application.email,'');
  assert.equal(review.application.city,'');
  resolveApplicationReview(recruitment,{reviewId:review.id,candidateId:'old',decision:'merge',version:review.version});
  assert.equal(recruitment.candidates[0].name,saved.name);
  assert.equal(recruitment.candidates[0].email,saved.email);
  assert.equal(recruitment.candidates[0].city,saved.city);
});

test('applications without identity fields support safe retries and never match contacts by empty values',()=>{
  const {campaign,recruitment,submit}=fixture([{...saved,id:'blank',phone:'',email:''}]);
  saveApplicationForm(campaign,{...campaign.applicationForm,contactFields:[],
    questions:[{label:'ما المسمى المناسب؟',required:true,type:'short'}]});
  const answers={[campaign.applicationForm.questions[0].id]:'موظف استقبال'};
  const submissionKey='00000000-0000-4000-8000-000000000010';
  assert.equal(submit({answers,submissionKey}),true);
  assert.equal(submit({answers,submissionKey}),false);
  assert.equal(recruitment.candidates.length,2);
  assert.equal(recruitment.candidates[1].name,'متقدم بدون اسم');
  assert.equal(recruitment.candidates[1].phone,'');
  assert.equal(recruitment.candidates[1].email,'');
  assert.equal(recruitment.applicationReviews,undefined);
  assert.deepEqual(applicationContactFields(saved,{contactFields:['email']}),{email:saved.email});
});

test('saved phone and email are shown only masked',()=>{
  assert.equal(maskedPhone('966555010344'),'05xxxxx344');
  assert.equal(maskedPhone('+971501234567'),'97xxxxx567');
  assert.equal(maskedPhone('123'),'');
  assert.equal(maskedEmail('Abdulkarimali@gmail.com'),'abxxxxxali@gmail.com');
  assert.equal(maskedEmail('ali@x.sa'),'axxxxx@x.sa');
  assert.equal(maskedEmail('bad'),'');
});
