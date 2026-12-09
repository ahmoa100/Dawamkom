import test from 'node:test';
import assert from 'node:assert/strict';
import {activeFollowUpTicketCount,followUpItems,pendingFollowUpCount,updateFollowUp} from '../public/follow-up.js';
test('follow-up badge clears when a pending document task is completed',()=>{
 const w={staff:[],documents:[{id:'d',name:'Permit',expiresOn:'2026-11-25'}]};
 assert.equal(pendingFollowUpCount(w,'2026-11-20'),1);
 updateFollowUp(w,{itemId:'document:d:2026-11-25',operation:'details',assigneeId:null,status:'completed',dueOn:null},null,'2026-11-20');
 assert.equal(pendingFollowUpCount(w,'2026-11-20'),0);
 assert.equal(pendingFollowUpCount({...w,documents:[]},'2026-11-20'),0);
});
test('the centre badge counts open tickets in scope and excludes automatic follow-ups and archived tickets',()=>{
 const today='2026-12-10';
 const ticket=(id,status,branchId='a')=>({
  itemId:id,status,snapshot:{id,kind:'ticket',branchId,name:id},
 });
 const manager={id:'manager',role:'Manager',branchId:'a',status:'Active'};
 const workspace={staff:[],documents:[{id:'d1',name:'Permit'},{id:'d2',name:'License'}],
  followUpAssignments:[ticket('open','new'),ticket('done','completed'),ticket('cancelled','cancelled')]};
 assert.equal(pendingFollowUpCount(workspace,today),3);
 assert.equal(activeFollowUpTicketCount(followUpItems(workspace,today,manager)),1);
 assert.equal(activeFollowUpTicketCount(followUpItems(workspace,today)),1);
 workspace.followUpAssignments.push(ticket('other-branch','in-progress','b'));
 assert.equal(activeFollowUpTicketCount(followUpItems(workspace,today,manager)),1);
 assert.equal(activeFollowUpTicketCount(followUpItems(workspace,today)),2);
 workspace.followUpAssignments[0].status='completed';
 assert.equal(activeFollowUpTicketCount(followUpItems(workspace,today,manager)),0);
});
