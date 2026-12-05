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
const importMatches = [1240,390].flatMap((width,run)=>Array.from({length:13},(_,i)=>({
  id:'import-match-'+width+'-'+i,
  name:['ريم الشمري','سارة العتيبي','عبدالله العنزي','نورة الحربي','محمد البلوي'][i%5]+' '+(i+1),
  phone:'96650'+String(7300000+run*100+i),
  source:i%2?'other':'jadarat',
})));
const workspace = {company:'Fixture',staff,locations:[{id:'a',name:'Branch A'},{id:'b',name:'Branch B'}],
  staffRoles:['Employee','Manager'],requests:[],punches:[],workPeriods:[],workAssignments:[],
  recruitment:{version:0,candidates:importMatches,campaigns:[{
    id:'candidate-review-fixture',title:'ترشيح تجريبي',job:'خدمة العملاء',branch:'all',source:'jadarat',deadline:'2026-12-31',
    stages:[{id:'hr'},{id:'language'},{id:'manager'},{id:'decision'}],
    scorecard:['english','attire','communication','availability'].map(id=>({id})),
    members:importMatches.slice(0,13).map(({id},index)=>({candidateId:id,stage:'hr',priority:'medium',outcome:'active',reviews:index===0?[{
      stage:'hr',by:'مقيّم تجريبي',date:'2026-12-01',stageStars:4,criteriaScores:{english:8,attire:6,communication:9,availability:7},
    }]:[]})),
  }]}};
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
    await page.locator('[data-recruit=mode][data-id=campaigns]').click();
    await page.locator('[data-recruit=open]').click();
    const stageList=page.locator('.recruitment-stage-body').first();
    const cards=stageList.locator('[data-recruit=board-card]');
    await cards.first().waitFor();
    const candidateChoice=stageList.locator('[data-board-move-pick]').first();
    await candidateChoice.check();
    const selectedActions=page.locator('[data-board-move]');
    await selectedActions.getByRole('button',{name:'حذف',exact:true}).waitFor();
    await selectedActions.getByRole('button',{name:'نقل إلى',exact:true}).waitFor();
    await candidateChoice.uncheck();
    await selectedActions.waitFor({state:'hidden'});
    const assertCardEdges=async()=>{
      assert.ok(await stageList.evaluate(list=>{
        const left=list.getBoundingClientRect().left+list.clientLeft;
        const right=left+list.clientWidth;
        return list.scrollWidth===list.clientWidth && [...list.querySelectorAll('.recruitment-person')].every(card=>{
          const bounds=card.getBoundingClientRect();
          return bounds.left-left>=2 && right-bounds.right>=2;
        });
      }), 'Candidate card borders need clearance on both sides of the scroll area');
    };
    await assertCardEdges();
    await page.locator('[data-stage-resize]').first().press('ArrowRight');
    await assertCardEdges();
    await cards.first().click();
    assert.equal(await page.getByRole('button',{name:'نقل للمرحلة التالية',exact:true}).count(),0);
    const stageReview=page.locator('#recruitment-candidate-popover [data-review-stage=hr]');
    assert.equal(await stageReview.locator('summary bdi').innerText(),'7.5/10');
    assert.equal(await stageReview.locator('.candidate-stage-score-row:visible').count(),0);
    await stageReview.locator('summary').click();
    assert.deepEqual(await stageReview.locator('.candidate-stage-score-row bdi').allTextContents(),['8/10','6/10','9/10','7/10','7.5/10']);
    assert.equal(await stageReview.locator('.candidate-stage-evaluator').innerText(),'مقيّم تجريبي');
    await page.getByRole('button',{name:'تفاصيل الترشيح',exact:true}).click();
    const nomination=page.getByRole('dialog',{name:'تفاصيل الترشيح'});
    await nomination.getByRole('button',{name:'بيانات المرشح',exact:true}).click();
    await nomination.getByRole('region',{name:'بيانات المرشح'}).waitFor();
    assert.equal(await nomination.locator('[data-nomination-pane]:visible').count(),1);
    await nomination.getByRole('button',{name:'إغلاق',exact:true}).click();
    await nomination.waitFor({state:'hidden'});
    await cards.first().click();
    await page.getByRole('button',{name:'تسجيل تقييم',exact:true}).click();
    const review=page.getByRole('dialog',{name:'تسجيل تقييم'});
    assert.equal(await review.locator('[name=assessorId]').count(),0);
    await review.locator('.stage-review-evaluator').waitFor();
    assert.equal(await review.locator('.stage-review-criterion').count(),4);
    assert.deepEqual(await review.locator('.stage-review-star-scale').evaluateAll(rows=>rows.map(row=>row.children.length)),[10,10,10,10]);
    const reviewSections=review.locator('.stage-review-body > .stage-review-criteria');
    assert.ok(await reviewSections.evaluateAll(sections=>sections.every(section=>{
      const top=section.getBoundingClientRect().top;
      return section.querySelector('h3').getBoundingClientRect().top-top>=6;
    })), 'Section headings must sit below their top borders');
    await review.getByRole('button',{name:'إغلاق',exact:true}).click();
    await review.waitFor({state:'hidden'});
    await page.reload();
    await page.locator('[data-recruit=mode][data-id=pool]').click();
    const toolbar=page.locator('.recruitment-pool-toolbar');
    const importButton=page.getByRole('button',{name:'إضافة من ملف',exact:true});
    const sourceTab=label=>toolbar.getByRole('button',{name:label,exact:true});
    assert.equal(await sourceTab('الكل').getAttribute('aria-pressed'),'true');
    for (const label of ['جدارات','تمهير','أخرى']) {
      await sourceTab(label).click();
      assert.equal(await sourceTab(label).getAttribute('aria-pressed'),'true');
    }
    assert.equal(await sourceTab('+ إضافة تبويب').count(),1);
    await sourceTab('الكل').click();
    await importButton.click();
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
    await drawer.getByRole('button',{name:'حفظ المحدد',exact:true}).click();
    await drawer.waitFor({state:'hidden'}).catch(async failure=>{
      const message=await drawer.locator('[role=alert]').first().textContent();
      throw new Error(message||'Import dialog stayed open after saving.',{cause:failure});
    });
    await page.locator('.recruitment-filters input[name=query]').fill(name);
    await page.getByRole('button',{name,exact:true}).click();
    const card=page.getByRole('complementary',{name:'بطاقة المتقدم'});
    await card.getByText('بيانات إضافية',{exact:true}).click();
    await card.getByText('سعودي',{exact:true}).waitFor();
    assert.equal(await card.getByText('اللغة الإنجليزية',{exact:true}).count(),1);

    await page.reload();
    await page.locator('[data-recruit=mode][data-id=pool]').click();
    const matches=importMatches.filter(item=>item.id.startsWith('import-match-'+width+'-'));
    const newPhone='9665070'+String(width).padStart(5,'0');
    const fileFor=(rows)=>({name:'contacts.csv',mimeType:'text/csv',
      buffer:Buffer.from('الاسم,الجوال\n'+rows.map(item=>item.name+','+item.phone).join('\n'))});
    const latest=async()=>(await (await context.request.get(base+'api/recruitment')).json()).candidates;
    const openTamheer=async files=>{
      await importButton.click();
      await source.selectOption('tamheer');
      await upload.setInputFiles(files);
      await drawer.getByRole('button',{name:/موجودة في تبويبات أخرى/}).waitFor();
    };
    const save=drawer.getByRole('button',{name:'حفظ المحدد'});
    const existingList=drawer.locator('[data-import-group=existing]');
    const selectedCount=drawer.locator('[data-import-selection]');
    const moveRows=drawer.locator('[data-import-row]');
    const submitImport=async()=>{
      await save.click();
      await drawer.waitFor({state:'hidden'});
    };

    await openTamheer(fileFor([{name:'متقدمة جديدة',phone:newPhone},...matches]));
    await existingList.click();
    assert.equal(await moveRows.first().isChecked(),false);
    assert.equal(await save.isDisabled(),true);
    await drawer.locator('[data-import-group=fresh]').click();
    await moveRows.first().check();
    await submitImport();
    let saved=await latest();
    assert.equal(saved.find(item=>item.phone===newPhone).source,'tamheer');
    assert.deepEqual(matches.map(item=>saved.find(row=>row.id===item.id).source),matches.map(item=>item.source));

    await openTamheer([fileFor(matches.slice(0,8)),{...fileFor([...matches.slice(8),matches[0]]),name:'contacts-2.csv'}]);
    assert.equal(await existingList.getAttribute('aria-pressed'),'true');
    await moveRows.first().check();
    await moveRows.nth(2).check();
    assert.match(await selectedCount.textContent(),/٢ للنقل/);
    if(process.env.DAWAMAK_IMPORT_EVIDENCE){
      const rect=await drawer.boundingBox();
      assert.ok(rect.width<=width);
      assert.equal(await drawer.evaluate(element=>element.scrollWidth>element.clientWidth),false);
      assert.equal(await drawer.locator('.recruit-import-list').evaluate(element=>element.scrollHeight>element.clientHeight),false);
      await moveRows.nth(2).blur();
      await drawer.evaluate(element=>{element.scrollTop=0;});
      await page.screenshot({path:join(process.env.DAWAMAK_IMPORT_EVIDENCE,'import-review-'+width+'.png'),animations:'disabled'});
      if(width===1240){
        await page.evaluate(()=>window.dawamkomTheme.set('medium'));
        await page.screenshot({path:join(process.env.DAWAMAK_IMPORT_EVIDENCE,'import-review-medium.png'),animations:'disabled'});
        await page.evaluate(()=>window.dawamkomTheme.set('dark'));
      }
    }
    await moveRows.nth(2).uncheck();
    await submitImport();
    saved=await latest();
    assert.equal(saved.find(item=>item.id===matches[0].id).source,'tamheer');
    assert.equal(saved.find(item=>item.id===matches[1].id).source,matches[1].source);

    await openTamheer(fileFor(matches));
    await drawer.locator('[data-import-bulk]').check();
    await drawer.getByRole('button',{name:'التالي'}).click();
    assert.equal(await moveRows.count(),2);
    assert.equal(await moveRows.last().isChecked(),true);
    assert.match(await selectedCount.textContent(),/١٢ للنقل/);
    await drawer.locator('[data-import-bulk]').uncheck();
    assert.equal(await moveRows.last().isChecked(),false);
    assert.equal(await save.isDisabled(),true);
    await drawer.locator('[data-import-bulk]').check();
    await submitImport();
    saved=await latest();
    for(const item of matches){
      const record=saved.find(row=>row.id===item.id);
      assert.equal(record.source,'tamheer');
      assert.equal(record.name,item.name);
      assert.equal(saved.filter(row=>row.phone===item.phone).length,1);
    }
    assert.deepEqual(errors,[]);
    await context.close();
  }
} finally {
  await browser?.close();
  child.kill();
  await childClosed;
  rmSync(directory,{recursive:true,force:true});
}
