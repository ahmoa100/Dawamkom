import assert from 'node:assert/strict';
import test from 'node:test';
import {permissionPunch,personalAttendanceCard,teamAttendanceCard,teamShiftBlocks} from '../src/attendance-model.mjs';

const day='2026-12-03';
const first={kind:'in',time:day+'T17:00:43+03:00',lateArrival:true,arrivalWithPermission:true,shiftStatus:'complete'};
const last={kind:'out',time:day+'T20:00:08+03:00',departureWithPermission:true,shiftStatus:'excused'};

test('approved arrivals and departures keep their real clock time and a green permission status in both views',()=>{
  for(const [rows,status] of [[[first],'Working'],[[first,{...last,departureWithPermission:false,shiftStatus:'complete'}],'Present'],
    [[{...first,lateArrival:false,arrivalWithPermission:false},last],'Present with permission'],[[first,last],'Present with permission']]){
    const personal={teamCard:{rows,status}};
    const view=teamAttendanceCard(rows,status);
    assert.equal(view.status,'present');
    assert.equal(view.withPermission,true);
    assert.equal(view.completedWithArrivalPermission,false);
    assert.deepEqual(personalAttendanceCard(personal),view);
    const [block]=teamShiftBlocks(rows);
    assert.equal(block.first.time,first.time);
    if(block.last)assert.equal(block.last.time,last.time);
    for(const punch of rows)
      assert.deepEqual(permissionPunch(personal,{kind:punch.kind,time:punch.time}),
        punch.arrivalWithPermission||punch.departureWithPermission?punch:{kind:punch.kind,time:punch.time});
  }
});

test('an unrelated late arrival, an uncovered missing punch, and a waived missing arrival retain their own statuses',()=>{
  const late={...first,arrivalWithPermission:false};
  assert.equal(teamAttendanceCard([late],'Working').status,'late');
  assert.equal(teamAttendanceCard([first],'Incomplete record').status,'incomplete');
  const missingArrival={...last,departureWithPermission:false,shiftStatus:'complete',arrivalExcused:true};
  assert.equal(teamAttendanceCard([missingArrival],'Present').completedWithArrivalPermission,true);
  assert.equal(teamShiftBlocks([missingArrival])[0].first,undefined);
  assert.equal(teamShiftBlocks([missingArrival])[0].arrivalExcused,true);
  assert.equal(permissionPunch({teamCard:{rows:[first]}},{...late,time:day+'T10:00:00+03:00'}).arrivalWithPermission,false);
});

test('during-work permission retains a real checkout and distinguishes an excused shift without punches',()=>{
  const checkout={...last,departureWithPermission:false,arrivalExcused:true,duringWorkExcused:true,shiftStatus:'complete'};
  const attended=teamAttendanceCard([checkout],'Present with permission');
  assert.equal(attended.withPermission,true);
  assert.equal(attended.completedWithArrivalPermission,false);
  const [block]=teamShiftBlocks(attended.rows);
  assert.equal(block.arrivalExcused,true);
  assert.equal(block.first,undefined);
  assert.equal(block.last.time,last.time);
  assert.equal(block.minutes,null);
  const rows=[{duringWorkExcused:true}];
  const team=teamAttendanceCard(rows,'Approved attendance permission');
  assert.equal(team.status,'permission');
  assert.equal(team.withPermission,false);
  assert.deepEqual(personalAttendanceCard({teamCard:{rows,status:'Approved attendance permission'}}),team);
});
