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
  name:!run&&!i?'ريم عبدالله محمد بن سالم الشمري':
    ['ريم الشمري','سارة العتيبي','عبدالله العنزي','نورة الحربي','محمد البلوي'][i%5]+' '+(i+1),
  phone:'96650'+String(7300000+run*100+i),
  source:i%2?'other':'jadarat',
})));
const contactCount=19131;
const largeDirectory=Array.from({length:contactCount-importMatches.length},(_,index)=>({
  id:'directory-'+index,
  name:index===contactCount-importMatches.length-1?'جهة اتصال آخر صفحة':'ريم عبدالله محمد عبدالرحمن صالح الحربي '+index,
  phone:'96651'+String(1000000+index),
  email:'directory-'+index+'@example.test',source:'jadarat',city:'تبوك',intakeStatus:'pool',
  specialty:'اللغة الإنجليزية',language:'متقدم',nationality:'سعودية',
  contactHistory:[{date:'2026-01-01',note:'ملاحظة تجريبية لقياس حجم تنزيل بيانات جهات الاتصال. '.repeat(5)}],
}));
const stageCriteria=['english','attire','communication','availability'];
const workspace = {company:'Fixture',staff,locations:[{id:'a',name:'Branch A'},{id:'b',name:'Branch B'}],
  staffRoles:['Employee','Manager'],requests:[],punches:[],workPeriods:[],workAssignments:[],
  recruitment:{version:0,candidates:[...importMatches,...largeDirectory],campaigns:[{
    id:'candidate-review-fixture',title:'ترشيح تجريبي',job:'خدمة العملاء',branch:'all',source:'jadarat',deadline:'2026-12-31',
    stages:[{id:'hr',criteria:stageCriteria.map(id=>({id,maxPoints:10}))},
      {id:'language',label:'رسالة الواتساب بموعد الزيارة',evaluatorId:'account-owner'},{id:'manager',label:'دعوة للزيارة',kind:'communication',channel:'whatsapp',evaluatorId:'account-owner'},{id:'decision'}],
    scorecard:stageCriteria.map(id=>({id})),
    members:[...importMatches.slice(0,13).map(({id},index)=>({candidateId:id,stage:'hr',priority:'medium',outcome:'active',reviews:index===0?[{
      stage:'hr',by:'مقيّم تجريبي',date:'2026-12-01',stageStars:4,criteriaScores:{english:8,attire:6,communication:9,availability:7},
    }]:[]})),{candidateId:largeDirectory[0].id,stage:'language',priority:'medium',outcome:'active',reviews:[]},
      {candidateId:largeDirectory[1].id,stage:'manager',priority:'medium',outcome:'active',reviews:[]}],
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
    const secondActions=secondRow.locator('[popovertarget="staff-actions-second"]');
    await secondActions.click();
    await page.locator('#staff-actions-second:popover-open').waitFor();
    assert.ok(page.url().endsWith('#staff'));
    await secondActions.click();
    await page.locator('#staff-actions-second:popover-open').waitFor({state:'hidden'});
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
    if(width===1240){
      const summary=await (await context.request.get(base+'api/recruitment?view=workspace')).json();
      assert.equal(summary.contactCount,contactCount);
      assert.equal(summary.candidates.length,0);
      assert.equal(summary.campaigns[0].members.length,0);
      const cdp=await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:120,
        downloadThroughput:625*1024,uploadThroughput:500*1024});
      const start=performance.now();
      const firstPage=page.waitForResponse(response=>response.url().includes('view=contacts')&&response.ok());
      await page.locator('[data-recruit=mode][data-id=pool]').click();
      const table=page.locator('.recruitment-contact-table');
      await table.locator('tbody tr').first().waitFor();
      const readyMs=Math.round(performance.now()-start);
      const raw=await (await firstPage).body();
      const result=JSON.parse(raw);
      assert.equal(result.contacts.length,10);
      assert.equal(result.total,contactCount);
      assert.ok(raw.byteLength<12000,'First page must remain small');
      assert.equal(Object.hasOwn(result.contacts[0],'contactHistory'),false);
      assert.ok(readyMs<6000,'First page must be usable before the client timeout');
      await page.locator('[data-contact-pick-page]').check();
      await page.locator('[data-recruit=contact-select-all]').click();
      const nextPage=page.waitForResponse(response=>response.url().includes('view=contacts')&&response.url().includes('page=1')&&response.ok());
      await page.locator('[data-recruit=contact-page][data-id="1"]').click();
      await nextPage;
      await table.getByRole('button',{name:importMatches[10].name,exact:true}).waitFor();
      assert.equal(await page.locator('[data-contact-pick]').first().isChecked(),true);
      await page.locator('[data-contact-pick]').first().uncheck();
      const selection=await page.locator('[data-contact-selection-count]').innerText();
      assert.ok(selection.includes(new Intl.NumberFormat('ar-SA').format(contactCount-1)));

      const search=page.locator('input[name=query]');
      let failSearch=true;
      const route='**/api/recruitment?view=contacts&*';
      const simulateDrop=request=>failSearch?request.abort('internetdisconnected'):request.continue();
      await page.route(route,simulateDrop);
      await search.fill('جهة اتصال آخر صفحة');
      await page.getByText('تعذّر تحميل البيانات. تحقق من الاتصال وحاول مجددًا.').waitFor();
      assert.equal(await search.inputValue(),'جهة اتصال آخر صفحة');
      failSearch=false;
      await page.locator('[data-recruit=retry-contacts]').click();
      const last=table.getByRole('button',{name:'جهة اتصال آخر صفحة',exact:true});
      await last.waitFor();
      assert.equal(await table.locator('tbody tr').count(),1);
      await last.click();
      await page.getByRole('complementary',{name:'بطاقة المتقدم'}).getByText('جهة اتصال آخر صفحة',{exact:true}).waitFor();
      if(process.env.DAWAMKOM_RECRUITMENT_QA_SCREENSHOT)await page.screenshot({path:process.env.DAWAMKOM_RECRUITMENT_QA_SCREENSHOT});
      await page.unroute(route,simulateDrop);
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
      await page.locator('[data-recruit=home]').click();
      console.log('Recruitment browser check: '+contactCount+' contacts, '+raw.byteLength+' bytes on the first page, '+readyMs+'ms to rows.');
    }
    await page.locator('[data-recruit=mode][data-id=campaigns]').click();
    await page.locator('[data-recruit=open]').click();
    const campaignToolbar=page.locator('.recruitment-campaign-toolbar');
    await campaignToolbar.getByRole('button',{name:'تعديل المراحل',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'تحديد مرشحين',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'الأسماء المقترحة',exact:true}).count(),0);
    if(width===1240){
      await campaignToolbar.getByRole('button',{name:/إضافة مرشحين/}).click();
      const picker=page.locator('#stage-contact-dialog');
      await picker.locator('input[type=search]').fill(largeDirectory.at(-1).phone.replace(/^966/,'0'));
      await picker.getByText(largeDirectory.at(-1).name,{exact:true}).waitFor();
      assert.equal(await picker.locator('[data-stage-contact-results] input[type=checkbox]').count(),1);
      const field=picker.locator('input[type=search]');
      const earlier=largeDirectory[2], later=largeDirectory.at(-1);
      await field.fill('');
      await field.evaluate((input,phones)=>{
        const clipboardData=new DataTransfer();
        clipboardData.setData('text/plain',phones);
        input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,cancelable:true,bubbles:true}));
      },later.phone.replace(/^966/,'0')+'\n+'+earlier.phone+' 0509999999');
      await picker.getByText(earlier.name,{exact:true}).waitFor();
      assert.deepEqual(await picker.locator('.stage-contact-person strong').allTextContents(),[later.name,earlier.name]);
      assert.match(await picker.locator('[data-stage-contact-total]').textContent(),/بلا نتيجة/);
      const existing=largeDirectory[0];
      const intl=phone=>'+966 (0) '+phone.slice(3,5)+' '+phone.slice(5,8)+'-'+phone.slice(8);
      await field.fill(intl(existing.phone)+'، '+later.phone.replace(/^966/,'0')+', 12345؛ '+intl(earlier.phone));
      const existingRow=picker.locator('.stage-contact-row').filter({hasText:existing.name});
      await existingRow.getByText(/مضاف للترشيح.*رسالة الواتساب/).waitFor();
      assert.equal(await existingRow.getByRole('checkbox').isDisabled(),true);
      assert.deepEqual(await picker.locator('.stage-contact-person strong').allTextContents(),[existing.name,later.name,earlier.name]);
      await picker.getByText('تم تجاوز أرقام بصيغة غير واضحة.').waitFor();
      assert.equal(await picker.locator('[data-stage-contact-results] input:enabled').count(),2);
      await picker.getByRole('button',{name:'إغلاق',exact:true}).click();
      await picker.waitFor({state:'hidden'});
      const suggestions=await context.request.get(base+'api/recruitment?view=suggestions&campaign=candidate-review-fixture');
      assert.equal(suggestions.status(),200);
      const suggested=await suggestions.json();
      assert.equal(suggested.matches.length,50);
      assert.ok(suggested.total>19000);
    }
    const stageList=page.locator('.recruitment-stage-body').first();
    const cards=stageList.locator('[data-recruit=board-card]');
    await cards.first().waitFor();
    const candidateChoice=stageList.locator('[data-board-move-pick]').first();
    const selectedActions=campaignToolbar.locator('[data-board-move]');
    const board=page.locator('.recruitment-board');
    const boardTop=()=>board.evaluate(element=>element.getBoundingClientRect().top+window.scrollY);
    const beforeSelection=await boardTop();
    await selectedActions.waitFor({state:'hidden'});
    await candidateChoice.check();
    await selectedActions.getByRole('button',{name:'حذف',exact:true}).waitFor();
    await selectedActions.getByRole('button',{name:'نقل إلى',exact:true}).waitFor();
    assert.equal(await boardTop(),beforeSelection);
    const selectAll=selectedActions.getByRole('checkbox',{name:'تحديد كل النتائج'});
    await selectAll.check();
    assert.equal(await board.locator('[data-board-move-pick]:not(:checked)').count(),0);
    assert.equal(await boardTop(),beforeSelection);
    await selectAll.uncheck();
    await selectedActions.waitFor({state:'hidden'});
    assert.equal(await boardTop(),beforeSelection);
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
    const firstName=cards.first().locator('.recruitment-candidate-name');
    assert.equal(await firstName.innerText(),'ريم الشمري');
    assert.equal(await firstName.getAttribute('title'),importMatches[0].name);
    const evaluatedSquare=cards.first().locator('.recruitment-stage-status[data-stage-state="complete"]');
    assert.equal(await evaluatedSquare.innerText(),'✓');
    assert.match(await evaluatedSquare.getAttribute('data-stage-label'),/الموارد البشرية/);
    await cards.first().click();
    assert.equal(await page.locator('#recruitment-candidate-popover h2').innerText(),importMatches[0].name);
    assert.equal(await page.getByRole('button',{name:'نقل للمرحلة التالية',exact:true}).count(),0);
    const stageReview=page.locator('#recruitment-candidate-popover [data-review-stage=hr]');
    assert.equal(await stageReview.locator('summary bdi').innerText(),'7.5/10');
    assert.equal(await stageReview.evaluate(element=>element.open),true);
    assert.equal(await stageReview.locator('.candidate-stage-score-row:visible').count(),5);
    const path=page.locator('#recruitment-candidate-popover .candidate-path');
    assert.equal(await path.evaluate(element=>element.open),false);
    assert.deepEqual(await stageReview.locator('.candidate-stage-score-row bdi').allTextContents(),['8/10','6/10','9/10','7/10','7.5/10']);
    assert.equal(await stageReview.locator('.candidate-stage-evaluator').innerText(),'مقيّم تجريبي');
    if(width===1240){
      const stars=stageReview.locator('.candidate-stage-stars').first();
      for(const appearance of ['light','medium']){
        await page.evaluate(value=>window.dawamkomTheme.set(value),appearance);
        assert.equal(await stars.evaluate(element=>getComputedStyle(element).webkitTextStrokeWidth),'0.75px');
        assert.notEqual(await stars.evaluate(element=>getComputedStyle(element).webkitTextStrokeColor),
          await stars.locator('span').evaluate(element=>getComputedStyle(element).color));
      }
      await page.evaluate(()=>window.dawamkomTheme.set('dark'));
    }
    await page.getByRole('button',{name:'تفاصيل المرشح',exact:true}).click();
    const nomination=page.getByRole('dialog',{name:'تفاصيل المرشح'});
    const detailTabs=nomination.locator('[data-nomination-tab]');
    await detailTabs.first().waitFor();
    assert.deepEqual(await detailTabs.allTextContents(),['التقييمات','بيانات المرشح']);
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
    if(width===1240){
      const card=page.locator('[data-recruit=board-card][data-id="'+largeDirectory[0].id+'"]');
      assert.equal(await card.locator('.recruitment-stage-status[data-stage-state="complete"]').count(),0);
      assert.equal(await card.locator('.recruitment-stage-status[data-stage-state="skipped"]').innerText(),'–');
      assert.equal(await card.locator('.recruitment-stage-status[data-stage-state="current"]').getAttribute('data-stage-label'),'رسالة الواتساب بموعد الزيارة');
      await card.click();
      const popup=page.locator('#recruitment-candidate-popover');
      await popup.getByText('عرض مسار الترشيح',{exact:true}).click();
      const skipped=popup.locator('[data-review-stage=hr]');
      await skipped.getByText('لم يُسجّل تقييم',{exact:true}).waitFor();
      assert.equal(await skipped.locator('.candidate-timeline-marker').innerText(),'١');
      const stage=popup.locator('[data-review-stage=language]');
      assert.equal(await stage.evaluate(element=>element.open),true);
      await stage.getByText('لا توجد معايير تقييم لهذه المرحلة.',{exact:true}).waitFor();
      assert.equal(await stage.locator('.candidate-stage-score-row,.candidate-stage-stars').count(),0);
      assert.equal(await popup.locator('.candidate-compact-scorecard').count(),0);
      await popup.getByRole('button',{name:'إضافة ملاحظة',exact:true}).click();
      const note=page.getByRole('dialog',{name:'إضافة ملاحظة',exact:true});
      assert.equal(await note.locator('.stage-review-criterion,[data-stage-overall]').count(),0);
      await note.locator('[name=note]').fill('تم إرسال موعد الزيارة.');
      await note.getByRole('button',{name:'حفظ الملاحظة',exact:true}).click();
      await note.waitFor({state:'hidden'});
      const openCard=popup.locator('[data-review-stage=language]');
      if(!await popup.isVisible())await card.click();
      assert.equal(await openCard.evaluate(element=>element.open),true);
      await openCard.getByText('تم إرسال موعد الزيارة.',{exact:true}).waitFor();
      assert.equal(await openCard.locator('.candidate-stage-score-row').count(),0);
      const appointment=page.locator('[data-recruit=board-card][data-id="'+largeDirectory[1].id+'"]');
      await appointment.click();
      await popup.getByRole('button',{name:'تحديد موعد',exact:true}).click();
      await popup.locator('.date-control-display').fill('13/12/2026');
      const time=popup.locator('[name=visitTime]');
      const wheel=page.getByRole('dialog',{name:'اختيار الوقت'});
      await time.click();
      const hours=wheel.getByRole('spinbutton',{name:'الساعة'});
      await hours.press('Escape');
      await wheel.waitFor({state:'hidden'});
      assert.equal(await popup.locator('[name=visitDate]').inputValue(),'2026-12-13');
      assert.equal(await time.inputValue(),'');
      await time.click();
      await hours.press('Home');
      for(let i=0;i<3;i++)await hours.press('ArrowDown');
      await wheel.getByRole('spinbutton',{name:'الدقائق'}).press('Home');
      await wheel.getByRole('spinbutton',{name:'الفترة'}).press('End');
      await wheel.getByRole('button',{name:'تم',exact:true}).click();
      assert.equal(await time.inputValue(),'16:00');
      await popup.getByRole('button',{name:'حفظ الموعد',exact:true}).click();
      await popup.getByRole('button',{name:'تعديل',exact:true}).waitFor();
      const confirmed=await context.request.get(base+'api/recruitment?view=workspace&campaign=candidate-review-fixture&contact='+largeDirectory[1].id);
      const member=(await confirmed.json()).campaigns[0].members.find(item=>item.candidateId===largeDirectory[1].id);
      assert.ok(member);
      assert.equal(member.stageAppointments.manager.date,'2026-12-13');
      assert.equal(member.stageAppointments.manager.time,'16:00');

    }
    await page.reload();
    await page.locator('[data-recruit=mode][data-id=pool]').click();
    const toolbar=page.locator('.recruitment-contact-filters');
    const importButton=page.getByRole('button',{name:'إضافة من ملف',exact:true});
    const classification=toolbar.getByRole('combobox',{name:'تخصيص',exact:true});
    const clearFilters=toolbar.getByRole('button',{name:'مسح المرشحات',exact:true});
    const addTab=toolbar.getByRole('button',{name:'+ إضافة تبويب',exact:true});
    assert.equal(await classification.inputValue(),'all');
    assert.equal(await clearFilters.isDisabled(),true);
    for (const label of ['جدارات','تمهير','أخرى']) {
      await classification.selectOption({label});
      assert.equal(await classification.locator('option:checked').textContent(),label);
    }
    assert.equal(await addTab.count(),1);
    assert.ok((await addTab.boundingBox()).x<(await clearFilters.boundingBox()).x);
    await clearFilters.click();
    assert.equal(await classification.inputValue(),'all');
    assert.equal(await clearFilters.isDisabled(),true);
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
    await toolbar.getByRole('searchbox',{name:'بحث بالاسم أو الجوال',exact:true}).fill(name);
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

  for (const width of [1240,390]) {
    const context=await browser.newContext({viewport:{width,height:800}});
    await context.addCookies([{name:'dawamkom_company',value:token,url:base}]);
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'#recruitment');
    await page.locator('[data-recruit=mode][data-id=forms]').click();
    const createForm=page.getByRole('button',{name:'إنشاء نموذج تقديم',exact:true});
    const builder=page.getByRole('dialog',{name:'إنشاء نموذج تقديم'});
    const formTitle=builder.getByRole('textbox',{name:'عنوان النموذج'});
    const saveForm=async title=>{
      await formTitle.fill(title);
      await builder.getByRole('button',{name:'حفظ النموذج',exact:true}).click();
      await builder.waitFor({state:'hidden'});
      await page.getByRole('heading',{name:title,exact:true}).waitFor();
    };
    if(width===1240){
      await createForm.click();
      await builder.locator('[name=campaignId]').selectOption('candidate-review-fixture');
      await saveForm('نموذج للترشيح الموجود');
    }
    await createForm.click();
    const newCampaign=page.getByRole('dialog',{name:'ترشيح جديد',exact:true});
    const campaignTitle='ترشيح للتقديم '+width;
    await newCampaign.getByRole('textbox',{name:'اسم الترشيح'}).fill(campaignTitle);
    await newCampaign.getByRole('textbox',{name:'الوظيفة'}).fill('موظف استقبال');
    await newCampaign.locator('[name=deadline]').evaluate(node=>{
      node.value=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
      node.dispatchEvent(new Event('input',{bubbles:true}));
      node.dispatchEvent(new Event('change',{bubbles:true}));
    });
    if(process.env.DAWAMAK_FORM_EVIDENCE)
      await page.screenshot({path:join(process.env.DAWAMAK_FORM_EVIDENCE,'campaign-'+width+'.png'),animations:'disabled'});
    const continueToForm=newCampaign.getByRole('button',{name:'حفظ ومتابعة',exact:true});
    if(width===1240){
      await page.route('**/api/recruitment?**',route=>route.request().method()==='POST'
        ? route.fulfill({status:400,json:{error:'تعذّر الحفظ التجريبي'}}) : route.continue());
      await continueToForm.click();
      await newCampaign.getByText('تعذّر الحفظ التجريبي',{exact:true}).waitFor();
      assert.equal(await newCampaign.getByRole('textbox',{name:'اسم الترشيح'}).inputValue(),campaignTitle);
      await page.unroute('**/api/recruitment?**');
    }
    await continueToForm.click();
    await newCampaign.waitFor({state:'hidden'});
    await builder.waitFor();
    const selected=builder.locator('select[name=campaignId] option:checked');
    assert.equal(await selected.textContent(),campaignTitle);
    assert.equal(await formTitle.inputValue(),'التقديم على موظف استقبال');
    if(process.env.DAWAMAK_FORM_EVIDENCE)
      await page.screenshot({path:join(process.env.DAWAMAK_FORM_EVIDENCE,'builder-'+width+'.png'),animations:'disabled'});
    const formName='نموذج استقبال '+width;
    await saveForm(formName);
    await page.reload();
    await page.locator('[data-recruit=mode][data-id=forms]').click();
    await page.getByRole('heading',{name:formName,exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    await context.close();
  }
} finally {
  await browser?.close();
  child.kill();
  await childClosed;
  rmSync(directory,{recursive:true,force:true});
}
