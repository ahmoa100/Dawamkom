import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationDisplay,validateNotificationDisplay,newNotificationIds} from '../public/notification-display.js';
import {browserRequestAlerts,canReviewBrowserRequest} from '../public/browser-approval.js';
test('notification display defaults and bounded duration',()=>{
 assert.deepEqual(notificationDisplay(),{mode:'popup',seconds:5});
 for(const seconds of [2,5,60])assert.deepEqual(validateNotificationDisplay({mode:'badge',seconds}),{mode:'badge',seconds});
 for(const seconds of [0,1,61,2.5,NaN])assert.throws(()=>validateNotificationDisplay({mode:'popup',seconds}));
 assert.throws(()=>validateNotificationDisplay({mode:'invalid',seconds:5}));
});
test('new alerts show once per session and distinct approval stages remain distinct',()=>{
 const seen=new Set(),first=[{id:'request-r-manager1'},{id:'document-d-2026-01-01'}];
 assert.equal(newNotificationIds(first,seen).length,2);
 assert.equal(newNotificationIds(first,seen).length,0);
 assert.deepEqual(newNotificationIds([{id:'request-r-manager2'}],seen),[{id:'request-r-manager2'}]);
});

test('device notices reach the company owner and current reviewers, with a distinct notice for each stage',()=>{
 const request={staffId:'applicant',requestId:'r1',name:'Example',submittedOn:'2026-12-03',
   approverIds:['hr'],approvalIndex:0};
 const snapshot={deviceRequests:[request],reviewerId:undefined,companyReviewer:true};
 const [first]=browserRequestAlerts(snapshot,'Device change');
 assert.deepEqual(first,{id:'browser-applicant-r1',page:'requests',label:'Device change',detail:'Example',at:'2026-12-03'});
 assert.equal(canReviewBrowserRequest(request,snapshot.reviewerId),false);
 assert.deepEqual(browserRequestAlerts({...snapshot,companyReviewer:false,reviewerId:'manager'},'Device change'),[]);
 assert.deepEqual(browserRequestAlerts({...snapshot,companyReviewer:false,reviewerId:'hr'},'Device change'),[first]);
 const seen=new Set([first.id]);
 assert.deepEqual(newNotificationIds(browserRequestAlerts(snapshot,'Device change'),seen),[]);
 const later={...request,approvalIndex:1,approverIds:['manager']};
 assert.equal(newNotificationIds(browserRequestAlerts({...snapshot,deviceRequests:[later]},'Device change'),seen).length,1);
 assert.deepEqual(browserRequestAlerts({...snapshot,deviceRequests:[]},'Device change'),[]);
});
