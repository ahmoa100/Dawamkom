import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { checkWorkspaceMenu } from './workspace-menu.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const directory = mkdtempSync(join(tmpdir(), 'dawamkom-directory-browser-'));
const id = '11111111-1111-4111-8111-111111111111';
const token = 'a'.repeat(64);
const sessionHash = createHash('sha256').update(token).digest('hex');
const staff = [
  {id:'first',name:'Fixture One',email:'one@example.com',status:'Active',role:'Employee',branchId:'a'},
  {id:'second',name:'Fixture Two',email:'two@example.com',status:'Active',role:'Employee',branchId:'b'},
  {id:'former',name:'Former Fixture',status:'Removed',role:'Employee',branchId:'b',termination:{date:'2026-03-01',details:'Fixture'}},
];
const workspace = {company:'Fixture',staff,locations:[{id:'a',name:'Branch A'},{id:'b',name:'Branch B'}],
  staffRoles:['Employee','Manager'],requests:[],punches:[],workPeriods:[],workAssignments:[]};
for (const file of readdirSync(root).filter(name=>name.endsWith('.mjs'))) cpSync(join(root,file),join(directory,file));
cpSync(join(root,'public'),join(directory,'public'),{recursive:true});
writeFileSync(join(directory,'.dawamkom-partners.json'),JSON.stringify({partners:[
  {id,name:'Fixture',email:'owner@example.com',account:{sessionHash,sessionExpires:Date.now()+3600000},workspace},
],profile:{name:'Fixture'},demoCompanyStatus:'deleted'}));
const env = Object.fromEntries(Object.entries(process.env).filter(([name])=>!(/^(AWS|DAWAMAK_|EASY_)/.test(name))));
const child = spawn(process.execPath,['server.mjs'],{cwd:directory,env:{...env,PORT:'0',DAWAMAK_HOST:'127.0.0.1',DAWAMAK_RUNTIME_MODE:'live'},stdio:['ignore','pipe','inherit']});
const childClosed = once(child,'close');
let browser;
try {
  const port = await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Fixture server did not start')),15000);
    child.stdout.on('data',chunk=>{
      const match=String(chunk).match(/port (\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    child.once('exit',code=>{clearTimeout(timer);reject(Error('Fixture server exited: '+code));});
  });
  const base='http://127.0.0.1:'+port+'/company/'+id+'/';
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE});
  for (const width of [1240,390]) {
    const context=await browser.newContext({viewport:{width,height:800}});
    await context.addCookies([{name:'dawamkom_company',value:token,url:base}]);
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'#staff');
    if (width===1240) await checkWorkspaceMenu(page);
    const openBranch=async id=>{
      const group=page.locator('[data-staff-branch="'+id+'"]');
      await group.waitFor();
      if (!(await group.evaluate(element=>element.open))) await group.locator('summary').click();
      return group;
    };
    const first=await openBranch('a');
    const firstRow=first.locator('tbody tr').filter({has:page.locator('a[href="#staff/first/overview"]')});
    await firstRow.locator('td').nth(3).click();
    await page.waitForURL('**/#staff/first/overview');
    await page.getByRole('heading',{name:'Fixture One'}).waitFor();
    await page.goBack();
    await page.waitForURL('**/#staff');
    const second=await openBranch('b');
    const secondRow=second.locator('tbody tr').filter({has:page.locator('a[href="#staff/second/overview"]')});
    await secondRow.locator('[popovertarget="staff-actions-second"]').click();
    await page.locator('#staff-actions-second:popover-open').waitFor();
    assert.ok(page.url().endsWith('#staff'));
    await page.keyboard.press('Escape');
    await secondRow.getByRole('link',{name:'Fixture Two'}).press('Enter');
    await page.waitForURL('**/#staff/second/overview');
    await page.reload();
    await page.getByRole('heading',{name:'Fixture Two'}).waitFor();
    await page.goBack();
    await page.waitForURL('**/#staff');
    const former=page.locator('details').filter({has:page.locator('a[href="#staff/former/overview"]')});
    if (!(await former.evaluate(element=>element.open))) await former.locator('summary').click();
    await former.getByRole('link',{name:'Former Fixture'}).click();
    await page.waitForURL('**/#staff/former/overview');
    await page.getByRole('heading',{name:'Former Fixture'}).waitFor();
    await page.goto(base+'#recruitment');
    await page.locator('[data-recruit=mode][data-id=pool]').click();
    const toolbar=page.locator('.recruitment-pool-toolbar');
    const sourceTab=label=>toolbar.getByRole('button',{name:label,exact:true});
    assert.equal(await sourceTab('الكل').getAttribute('aria-pressed'),'true');
    for (const label of ['جدارات','تمهير','أخرى']) {
      await sourceTab(label).click();
      assert.equal(await sourceTab(label).getAttribute('aria-pressed'),'true');
    }
    assert.equal(await sourceTab('+ إضافة تبويب').count(),1);
    await sourceTab('الكل').click();
    await toolbar.locator('[data-recruit=import]').click();
    const drawer=page.locator('dialog.recruitment-drawer[open]');
    const source=drawer.locator('[name=source]');
    const upload=drawer.locator('[type=file]');
    assert.equal(await upload.isVisible(),false);
    for (const [id,display,csv] of [
      ['tamheer','تمهير','اسم المتقدم على التدريب,رقم الجوال,رقم الفرصة التدريبية\nمتقدم تجريبي,0501112233,123'],
      ['jadarat','جدارات','اسم الباحث عن العمل,رقم التواصل,رقم طلب التقديم\nمتقدم تجريبي,0501112233,123'],
    ]) {
      await source.selectOption(id);
      assert.equal(await drawer.locator('[data-download-template]').isVisible(),false);
      await upload.setInputFiles({name:'fixture.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
      await drawer.getByText('تم التعرّف على قالب '+display+'.').waitFor();
      assert.equal(await drawer.locator('[data-field=phone]').inputValue(),'1');
    }
    await source.selectOption('other');
    assert.equal(await drawer.locator('[data-import-row]').count(),0);
    const downloadPromise=page.waitForEvent('download');
    await drawer.locator('[data-download-template]').click();
    const download=await downloadPromise;
    assert.match(download.suggestedFilename(),/\.xlsx$/);
    const base64=readFileSync(await download.path()).toString('base64');
    const headers=await page.evaluate(async data=>{
      const {xlsxRows}=await import('/employee-import.js');
      const file=new File([Uint8Array.from(atob(data),ch=>ch.charCodeAt(0))],'template.xlsx');
      return (await xlsxRows(file))[0];
    },base64);
    assert.deepEqual(headers.slice(0,3),['الاسم','الجوال','البريد الإلكتروني']);
    assert.equal(headers.length,17);
    const name='Applicant '+width, phone='0501110'+width;
    const sheet=await page.evaluate(async ([headers,name,phone])=>{
      const {excelFile}=await import('/report-files.js');
      const candidate=headers.map(label=>({'الاسم':name,'الجوال':phone,'الجنسية':'سعودي','التخصص الجامعي':'اللغة الإنجليزية'}[label]??''));
      return [...new Uint8Array(await excelFile({rows:[headers,candidate],language:'ar'}).arrayBuffer())];
    },[headers,name,phone]);
    await upload.setInputFiles({name:'filled-template.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(sheet)});
    await drawer.locator('[data-import-row]').check();
    await drawer.getByRole('button',{name:'حفظ',exact:true}).click();
    await page.getByRole('button',{name,exact:true}).click();
    const card=page.getByRole('complementary',{name:'بطاقة المتقدم'});
    await card.getByText('سعودي',{exact:true}).waitFor();
    assert.equal(await card.getByText('اللغة الإنجليزية',{exact:true}).count(),1);
    assert.deepEqual(errors,[]);
    await context.close();
  }
} finally {
  await browser?.close();
  child.kill();
  await childClosed;
  rmSync(directory,{recursive:true,force:true});
}
