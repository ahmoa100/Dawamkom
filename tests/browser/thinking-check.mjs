import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { validBoardPresentation } from '../../public/board-sketch.js';

const board={id:'board',name:'لوحة تجريبية',space:'boards',access:'owner',ownerId:'owner',members:[],version:1,
  items:[{id:1,type:'note',text:'فكرة تجريبية',x:85,y:85,width:185,height:140}]};
const actor={id:'owner',name:'Fixture owner'};
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE});
const evidence=process.env.DAWAMKOM_BOARD_SCREENSHOTS;
const response=()=>({ actor, boards:[board], people:[], templates:[] });
try {
  const page=await browser.newPage({viewport:{width:1280,height:840},acceptDownloads:true});
  const errors=[];
  let unavailable=true;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://board.test/**',async route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/api/team-boards'){
      if(unavailable)return route.fulfill({status:503,json:{error:'Temporarily unavailable'}});
      if(route.request().method()==='POST'){
        const edit=route.request().postDataJSON();
        assert.equal(edit.operation,'save');
        assert.equal(edit.version,board.version);
        assert.ok(edit.items.every(validBoardPresentation));
        Object.assign(board,{items:edit.items,version:board.version+1,lastSaveId:edit.saveId});
      }
      return route.fulfill({json:response()});
    }
    const file=pathname==='/team-boards'?'team-boards.html':pathname.slice(1);
    if(!/^[\w-]+\.(html|js|woff2)$/.test(file))return route.fulfill({status:404,body:''});
    const body=await readFile(new URL('../../public/'+file,import.meta.url));
    await route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':'font/woff2'});
  });
  await page.goto('https://board.test/team-boards?space=boards');
  const thinking=page.locator('#thinkingMode');
  const classic=page.locator('.toolbar');
  const canvas=page.locator('#canvas');
  await page.getByText('تعذّر تحميل اللوحات.',{exact:true}).waitFor();
  assert.equal(await page.locator('#newNote').isDisabled(),true);
  unavailable=false;
  await page.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
  await page.locator('.item.note').waitFor();
  await page.locator('#newNote').click();
  assert.equal(await page.locator('#newNote').getAttribute('aria-expanded'),'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#workspaceTabs,#back').count(),0);
  assert.equal(await thinking.innerText(),'');
  assert.equal(await thinking.locator('circle').count(),3);
  assert.equal(await thinking.evaluate(el=>getComputedStyle(el).backgroundColor),await classic.evaluate(el=>getComputedStyle(el).backgroundColor));
  for(const width of [925,780,390]){
    await page.setViewportSize({width,height:840});
    for(const selector of ['#thinkingMode','#newTemplates','#newNote','#newBoard','#zoomIn']){
      assert.equal(await page.locator(selector).evaluate(el=>{
        const box=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
      }),true,selector+' is clickable at '+width+'px');
    }
  }
  await page.setViewportSize({width:1280,height:840});
  await thinking.click();
  assert.equal(await thinking.getAttribute('aria-label'),'العودة إلى أدوات اللوحة');
  for(const [name,letter] of [['تحديد','V'],['مستطيل','R'],['معيّن','D'],['دائرة','O'],['سهم','A'],['خط','L'],['رسم حر','P'],['نص','T'],['ملاحظة','N'],['ممحاة','E']]){
    const control=page.getByRole('button',{name,exact:true});
    assert.equal(await control.getAttribute('aria-keyshortcuts'),letter);
    assert.equal(await control.locator('kbd').innerText(),letter);
    await page.keyboard.press(letter);
    assert.equal(await control.getAttribute('aria-pressed'),'true');
  }
  await canvas.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'ق',code:'KeyR',bubbles:true,cancelable:true})));
  assert.equal(await canvas.getAttribute('data-thinking-tool'),'rectangle');
  await page.keyboard.press('Shift+X');
  assert.equal(await canvas.getAttribute('data-thinking-tool'),'shape-from-draw');
  await page.keyboard.press('V');
  assert.equal(await classic.isVisible(),false);
  assert.equal(await canvas.getAttribute('data-thinking'),'');
  const draw=async (tool,points)=>{
    await page.getByRole('button',{name:tool,exact:true}).click();
    const bounds=await canvas.boundingBox();
    await page.mouse.move(bounds.x+points[0][0],bounds.y+points[0][1]);
    await page.mouse.down();
    for(const point of points.slice(1))await page.mouse.move(bounds.x+point[0],bounds.y+point[1],{steps:9});
    await page.mouse.up();
  };
  await draw('مستطيل',[[352,144],[482,222]]);
  const rect=page.locator('#surface .shape').first();
  await rect.waitFor();
  assert.ok(Number.parseFloat(await rect.evaluate(el=>el.style.left))%17!==0 ||
    Number.parseFloat(await rect.evaluate(el=>el.style.top))%17!==0);
  assert.equal(await rect.evaluate(el=>Number.parseFloat(el.style.width)),130);
  await draw('رسم حر',[[514,122],[544,151],[578,118],[641,152]]);
  await page.locator('.item.stroke').waitFor();
  await draw('سهم',[[450,276],[602,231]]);
  await page.locator('.item.arrow').waitFor();
  await page.getByRole('button',{name:'نص',exact:true}).click();
  const bounds=await canvas.boundingBox();
  await page.mouse.click(bounds.x+400,bounds.y+345);
  const field=page.getByRole('textbox',{name:'اكتب نصًا',exact:true});
  assert.ok(await field.evaluate(el=>el===document.activeElement));
  await field.press('r');
  assert.equal(await field.inputValue(),'r');
  assert.equal(await canvas.getAttribute('data-thinking-tool'),'select');
  await field.fill('أفكار الفريق');
  await page.getByRole('button',{name:'تنسيق النص',exact:true}).click();
  await page.locator('#font').selectOption('Arial');
  await page.locator('#fontSize').selectOption('32');
  const center=page.locator('#centerBoardText');
  await center.click();await center.click();
  assert.equal(await center.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await field.evaluate(el=>({ size:getComputedStyle(el).fontSize, alignment:getComputedStyle(el).textAlign,
    font:getComputedStyle(el).fontFamily, centered:el.closest('article').hasAttribute('data-center-text') })),
  {size:'32px',alignment:'center',font:'Arial',centered:true});
  if(evidence){
    await mkdir(evidence,{recursive:true});
    await page.screenshot({path:evidence+'/boards-thinking-format.jpg',quality:90});
  }
  await page.keyboard.press('Escape');
  const more=page.getByRole('button',{name:'المزيد من أدوات التفكير'});
  await more.click();
  assert.equal(await page.locator('#thinkingMore button').count(),10);
  for(const [tool,key] of [['image','9'],['frame','F'],['shape-from-draw','Shift+X'],['laser','K'],['fill','B']])
    assert.equal(await page.locator('[data-thinking-extra="'+tool+'"] kbd').innerText(),key);
  await page.locator('[data-thinking-extra="mermaid"]').click();
  await page.getByRole('textbox',{name:'Mermaid',exact:true}).fill('flowchart LR\n  A[Start] --> B[Finish]');
  await page.locator('#editor #submit').click();
  await page.waitForFunction(()=>document.querySelectorAll('.item.arrow').length===2);
  const extra=async name=>{
    await more.click();await page.locator('[data-thinking-extra="'+name+'"]').click();
  };
  await extra('fill');
  await rect.click();
  assert.equal(await rect.getAttribute('data-filled'),'');
  await extra('text-diagram');
  await page.getByRole('textbox',{name:'نص المخطط',exact:true}).fill('التخطيط → المراجعة');
  await page.locator('#editor #submit').click();
  await page.waitForFunction(()=>document.querySelectorAll('.item.arrow').length===3);
  await more.click();
  const fileChooser=page.waitForEvent('filechooser');
  await page.locator('[data-thinking-extra="image"]').click();
  const raster = await page.evaluate(()=>{
    const image=document.createElement('canvas');
    image.width=60;image.height=44;
    const paint=image.getContext('2d');paint.fillStyle='#327d68';paint.fillRect(0,0,60,44);
    return image.toDataURL('image/png').split(',')[1];
  });
  await (await fileChooser).setFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(raster,'base64')});
  await page.locator('.item.image img').waitFor();
  await extra('embed');
  await page.getByRole('textbox',{name:'رابط الصفحة',exact:true}).fill('https://example.org/');
  await page.locator('#editor #submit').click();
  await page.locator('.item.embed').waitFor();
  assert.equal(await page.locator('.item.embed iframe').count(),0);
  await extra('frame');
  await page.mouse.move(bounds.x+706,bounds.y+100);await page.mouse.down();
  await page.mouse.move(bounds.x+911,bounds.y+235,{steps:12});await page.mouse.up();
  await page.locator('.item.section').waitFor();
  await extra('shape-from-draw');
  await page.mouse.move(bounds.x+674,bounds.y+400);await page.mouse.down();
  for(const [x,y] of [[760,400],[760,481],[674,481],[674,400]])await page.mouse.move(bounds.x+x,bounds.y+y,{steps:10});
  await page.mouse.up();
  assert.equal(await page.locator('.item.shape').count(),2);
  await extra('lasso');
  await page.mouse.move(bounds.x+340,bounds.y+130);await page.mouse.down();
  for(const [x,y] of [[495,130],[495,240],[340,240],[340,130]])await page.mouse.move(bounds.x+x,bounds.y+y,{steps:10});
  await page.mouse.up();
  assert.equal(await rect.getAttribute('class').then(value=>value.includes('group-selected')),true);
  await extra('laser');
  await page.mouse.move(bounds.x+912,bounds.y+528);await page.mouse.down();
  await page.mouse.move(bounds.x+966,bounds.y+555,{steps:8});await page.mouse.up();
  await page.locator('.board-thinking-preview[data-tool=laser]').waitFor({state:'detached'});
  await page.getByRole('button',{name:'ممحاة',exact:true}).click();
  await rect.click();
  assert.equal(await page.locator('.item.shape').count(),1);
  await more.click();
  const download=page.waitForEvent('download');
  await page.locator('[data-thinking-extra="export"]').click();
  assert.equal((await download).suggestedFilename(),'dawamkom-wireframe.html');
  await page.waitForFunction(()=>!Object.keys(sessionStorage).some(key=>key.startsWith('dawamkom-board-draft:')));
  assert.ok(board.items.some(item=>item.type==='text'&&item.fontSize===32&&item.font==='Arial'&&item.centerText));
  if(evidence)await page.screenshot({path:evidence+'/boards-thinking.jpg',quality:90});
  await thinking.click();
  assert.equal(await thinking.getAttribute('aria-label'),'أدوات التفكير');
  assert.equal(await classic.isVisible(),true);
  assert.equal(await canvas.getAttribute('data-thinking'),null);
  await page.reload();
  await field.waitFor();
  assert.equal(await field.inputValue(),'أفكار الفريق');
  assert.equal(await field.evaluate(el=>getComputedStyle(el).fontSize),'32px');
  assert.equal(await thinking.getAttribute('aria-label'),'أدوات التفكير');
  assert.deepEqual(errors,[]);
  console.log('Thinking tools, off-grid drawing, text format, diagrams, image and embed, lasso, erase, HTML export and saved reload passed.');
} finally { await browser.close(); }
