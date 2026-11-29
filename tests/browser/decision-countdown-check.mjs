import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../../public/employee.js', import.meta.url),'utf8');
const code=source.slice(source.indexOf('const queuedTeamDecisions'),source.indexOf('function pendingTeamRequests'));
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE});
try{
 const page=await browser.newPage();
 await page.setContent('<main id="screen">Home</main>');
 await page.addScriptTag({content:`
 let sent=0,fail=false,finish;
 const L=(a,b)=>b, sampleRequestPreview=false;
 const renderTeamHome=()=>{},renderTeamRequestPage=()=>{},show=async()=>{},employeeToast=()=>{};
 ${code}
 window.schedule=()=>queueTeamDecision({id:'one'},()=>{sent++;return new Promise((resolve,reject)=>{finish=()=>fail?reject(Error('failed')):resolve('OK')})});
 window.state=()=>[sent,hiddenTeamDecisions.has('one')];
 window.finishTest=(error)=>{fail=error;finish()};
 `});
 await page.evaluate(()=>{schedule();schedule();document.querySelector('main').textContent='Attendance'});
 assert.equal(await page.getByRole('button',{name:'Undo'}).count(),1);
 await page.getByRole('button',{name:'Undo'}).click();
 await page.waitForTimeout(5100);
 assert.deepEqual(await page.evaluate(()=>state()),[0,false]);
 await page.evaluate(()=>schedule());
 await page.waitForFunction(()=>state()[1]);
 assert.deepEqual(await page.evaluate(()=>state()),[1,true]);
 await page.evaluate(()=>finishTest(true));
 await page.waitForFunction(()=>!state()[1]);
 assert.deepEqual(await page.evaluate(()=>state()),[1,false]);
 await page.evaluate(()=>schedule());
 await page.waitForFunction(()=>state()[1]);
 await page.evaluate(()=>finishTest(false));
 await page.waitForFunction(()=>!state()[1]);
 assert.deepEqual(await page.evaluate(()=>state()),[2,false]);
 console.log('Countdown cancellation, navigation, duplicate prevention, hiding, recovery and success passed');
}finally{await browser.close()}
