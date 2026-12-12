import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {withManagerFixture} from '../fixtures/manager-performance.mjs';

const {chromium}=await import(process.env.DAWAMKOM_PLAYWRIGHT_MODULE ?? 'playwright');
const [mode='after',root=path.resolve(import.meta.dirname,'../..')]=process.argv.slice(2), updated=mode==='after';
const evidence=process.env.DAWAMKOM_PERFORMANCE_EVIDENCE ?? path.join(tmpdir(),'dawamkom-manager-performance-review');
await mkdir(evidence,{recursive:true});
const measurements={mode, viewport:'1265x720', network:'120 ms latency, 6 Mbit/s down, 1 Mbit/s up'};
await withManagerFixture(root, async ({base,cookies,read})=>{
  const browser=await chromium.launch({executablePath:process.env.DAWAMKOM_BROWSER_EXECUTABLE,headless:true});
  try{
    const origin=new URL(base).origin;
    const context=await browser.newContext({viewport:{width:1265,height:720},locale:'ar-SA',reducedMotion:'reduce'});
    await context.addCookies(Object.entries(cookies('manager')).map(([name,value])=>({name,value,url:origin})));
    const page=await context.newPage(), cdp=await context.newCDPSession(page), packets=new Map(), errors=[];
    let failFeed=false,decisionMode='',lostBody,posts=0,verifiedNetwork=false;
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(failFeed && url.pathname.endsWith('/api/requests') && url.searchParams.get('view')==='page')
        return route.fulfill({status:503,json:{error:'Local QA simulated refresh failure'}});
      if(url.pathname.endsWith('/api/decision') && route.request().method()==='POST'){
        posts++;
        if(decisionMode==='reject'){decisionMode='';return route.fulfill({status:422,json:{error:'قرار الاختبار مرفوض من الخادم'}});}
        if(decisionMode==='lost'){
          decisionMode='';lostBody=route.request().postDataJSON();
          const result=await route.fetch();
          assert.equal(result.status(),200);
          return route.abort();
        }
        if(lostBody){
          assert.deepEqual(route.request().postDataJSON(),lostBody);
          verifiedNetwork=true;
        }
      }
      return route.continue();
    });
    page.on('pageerror',error=>errors.push(error.message));
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:120,downloadThroughput:750000,uploadThroughput:125000,connectionType:'cellular4g'});
    cdp.on('Network.responseReceived',({requestId,response,timestamp})=>{
      const url=new URL(response.url);
      if(/\/api\/(state|requests)$/.test(url.pathname)){
        packets.set(requestId,{endpoint:url.pathname.split('/').at(-1)+url.search,status:response.status,
          rttMs:Math.round(timestamp*1000-(response.timing?.requestTime??timestamp)*1000),decoded:0,transfer:0});
      }
    });
    cdp.on('Network.dataReceived',({requestId,dataLength})=>{if(packets.has(requestId))packets.get(requestId).decoded+=dataLength;});
    cdp.on('Network.loadingFinished',({requestId,encodedDataLength})=>{if(packets.has(requestId))packets.get(requestId).transfer=encodedDataLength;});
    let now=performance.now();
    await page.goto(base+'/');
    await page.locator('.workspace-home-hero').waitFor({timeout:20000});
    measurements.homeUsableMs=Math.round(performance.now()-now);
    assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
    await page.screenshot({path:evidence+'/'+mode+'-home.png'});
    const rows=page.locator('#manager-device-requests tbody tr').filter({has:page.locator('[data-open-request-detail]')});
    now=performance.now();
    await page.locator('#nav a[href="#requests"]').click();
    await rows.first().waitFor({timeout:20000});
    measurements.pendingUsableMs=Math.round(performance.now()-now);
    now=performance.now();
    await page.locator('[data-request-filter=All]').click();
    await page.waitForFunction(()=>document.querySelector('[data-request-filter=All][aria-pressed=true]')&&
      document.querySelector('#manager-device-requests [data-open-request-detail]'));
    measurements.historyUsableMs=Math.round(performance.now()-now);
    measurements.historyRowsRendered=await rows.count();
    if(updated)assert.equal(measurements.historyRowsRendered,25);
    else assert.equal(measurements.historyRowsRendered,1040);
    await page.screenshot({path:evidence+'/'+mode+'-requests.png',timeout:20000});
    const intervalStart=performance.now(),existing=new Set(packets.keys());
    await page.waitForTimeout(17000);
    measurements.pollWindow={ms:Math.round(performance.now()-intervalStart),requests:[...packets].filter(([id])=>!existing.has(id)).map(([,v])=>v)};
    measurements.initialTraffic=[...packets].filter(([id])=>existing.has(id)).map(([,v])=>v);
    if(!updated)return;
    assert.ok(measurements.pollWindow.requests.some(item=>item.status===304));
    assert.ok(measurements.pollWindow.requests.filter(item=>item.endpoint.startsWith('requests')).every(item=>item.transfer<2500));
    const pageReads=()=>[...packets.values()].filter(item=>item.endpoint.startsWith('requests?view=page')).length;
    await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}));
    const beforeHidden=pageReads();
    await page.waitForTimeout(5500);
    assert.equal(pageReads(),beforeHidden);
    await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
    await page.locator('[data-request-page=next]').click();
    await page.waitForFunction(()=>document.querySelector('.request-page-controls')?.innerText.includes('صفحة 2'));
    await page.locator('[data-request-page=previous]').click();
    await page.waitForFunction(()=>document.querySelector('.request-page-controls')?.innerText.includes('صفحة 1'));
    const search=page.locator('#manager-device-requests input[type=search]');
    await search.fill('نتيجة بعيدة فريدة');
    await page.locator('[data-open-request-detail=history-01103]').waitFor();
    assert.equal(await rows.count(),1);
    assert.equal(await page.locator('[data-request-filter=All] .ux-tab-count').innerText(),'1040');
    const open=page.waitForResponse(r=>r.url().includes('view=detail'));
    await page.locator('[data-open-request-detail=history-01103]').click();
    assert.equal((await open).status(),200);
    await page.locator('dialog[open] .request-detail-fields').waitFor();
    assert.equal(await page.locator('dialog[open] .request-attachment').innerText(),'fictional.pdf');
    await page.locator('dialog[open] [data-close-request-detail]').click();
    failFeed=true;
    await page.locator('[data-request-sync] button').waitFor({timeout:12000});
    assert.equal(await rows.count(),1);
    await page.screenshot({path:evidence+'/after-refresh-failed.png'});
    failFeed=false;
    await page.locator('[data-request-sync] button').click();
    await page.waitForFunction(()=>!document.querySelector('[data-request-sync]').textContent.trim());
    assert.equal(await rows.count(),1);
    await search.fill('');
    await page.locator('[data-request-filter=Pending]').click();
    const decline=page.locator('[data-decision=Declined][data-id=pending-0]');
    const dialog=page.locator('#request-rejection-dialog');
    const note=dialog.locator('textarea');
    await decline.click();
    await note.fill('ملاحظة محفوظة بعد الخطأ');
    decisionMode='reject';
    await dialog.locator('[type=submit]').click();
    const failure=page.locator('.drawer-save-failure');
    await failure.filter({hasText:'مرفوض من الخادم'}).waitFor();
    await failure.locator('button').click();
    assert.equal(await note.inputValue(),'ملاحظة محفوظة بعد الخطأ');
    assert.equal((await read()).requests.find(item=>item.id==='pending-0').status,'Pending');
    decisionMode='lost';
    await dialog.locator('[type=submit]').click();
    await failure.filter({hasText:'لم نتمكن من تأكيد القرار'}).waitFor();
    await page.screenshot({path:evidence+'/after-decision-unconfirmed.png'});
    await failure.locator('button').click();
    assert.equal(await note.inputValue(),'ملاحظة محفوظة بعد الخطأ');
    assert.equal((await read()).requests.find(item=>item.id==='pending-0').status,'Declined');
    assert.equal(await decline.count(),1);
    failFeed=true;
    await dialog.locator('[type=submit]').click();
    await dialog.waitFor({state:'hidden'});
    assert.ok(verifiedNetwork);
    assert.equal(posts,3);
    assert.equal((await read()).managerDecisionReceipts.filter(item=>item.key===lostBody.decisionKey).length,1);
    await decline.waitFor({state:'detached'});
    failFeed=false;
    await page.locator('[data-decision=Approved][data-id=pending-1]').click();
    await page.waitForFunction(()=>!document.querySelector('[data-decision=Approved][data-id=pending-1]'),{},{timeout:20000});
    assert.equal((await read()).requests.find(item=>item.id==='pending-1').status,'Approved');
    await page.locator('#nav a[href="#payroll"]').click();
    await page.locator('.payroll-months-table').waitFor({timeout:20000});
    const approvedPayroll=page.locator('[data-payroll-month-status=Approved] button').first();
    const month=await approvedPayroll.getAttribute('data-open-payroll');
    const selectedPayroll=page.waitForResponse(r=>r.url().includes('view=payroll&month='+month));
    await approvedPayroll.click();
    const payrollResponse=await (await selectedPayroll).json();
    assert.ok(payrollResponse.payrollRuns.find(run=>run.month===month).entries.length>0);
    assert.ok(payrollResponse.payrollRuns.filter(run=>run.month!==month).every(run=>!run.entries.length));
    await page.locator('#main').getByRole('table').first().waitFor();
    await page.locator('#nav a[href="#attendance"]').click();
    await page.locator('#attendance-results').waitFor({timeout:25000});
    const oldCount=packets.size;
    await page.waitForTimeout(6500);
    assert.ok([...packets.values()].slice(oldCount).every(item=>!item.endpoint.startsWith('requests?view=page')));
    assert.deepEqual(errors,[]);
    measurements.scenario='Pagination, deep search, lazy details and payroll, inactive polling, stale rows, retry, note preservation, lost response and idempotent replay, queue confirmation, and navigation';
  } finally {await browser.close();}
});
await writeFile(evidence+'/'+mode+'-measurements.json',JSON.stringify(measurements,null,2));
console.log(JSON.stringify(measurements));
