import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const board={id:'board',name:'Title fixture',space:'boards',access:'owner',ownerId:'owner',members:[],version:1,
  items:[{id:1,type:'section',text:'شخصي',x:85,y:85,width:408,height:204}]};
const actor={id:'owner',name:'Fixture owner'};
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE});
try{
  const page=await browser.newPage({viewport:{width:1280,height:840}});
  await page.route('https://board.test/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/team-boards'){
      if(route.request().method()==='POST'){
        const edit=route.request().postDataJSON();
        assert.equal(edit.operation,'save');
        Object.assign(board,{items:edit.items,version:board.version+1,lastSaveId:edit.saveId});
      }
      return route.fulfill({json:{actor,boards:[board],people:[],templates:[]}});
    }
    const file=url.pathname==='/team-boards'?'team-boards.html':url.pathname.slice(1);
    if(!/^[\w-]+\.(html|js)$/.test(file))return route.fulfill({status:404,body:''});
    const body=await readFile(new URL('../../public/'+file,import.meta.url),'utf8');
    await route.fulfill({body,contentType:file.endsWith('.html')?'text/html':'text/javascript'});
  });
  await page.goto('https://board.test/team-boards');
  const field=page.getByRole('textbox',{name:'عنوان القسم'});
  const size=()=>field.evaluate(el=>{
    const title=el.getBoundingClientRect(),section=el.closest('article').getBoundingClientRect();
    return {width:el.offsetWidth,height:el.offsetHeight,scroll:el.scrollHeight-el.clientHeight,
      centered:Math.abs((section.left+section.right-title.left-title.right)/2)<1,
      inside:title.left>=section.left && title.right<=section.right};
  });
  const small=await size();
  const long='تنظيم أعمال الفريق الأسبوعية ومتابعة التقدم في جميع المهام والأولويات '.repeat(2).slice(0,118);
  await field.fill(long);
  const wrapped=await size();
  assert.ok(wrapped.width>small.width && wrapped.height>small.height);
  assert.ok(wrapped.centered && wrapped.inside && wrapped.scroll<=1);
  await field.press('Enter');
  assert.equal(await field.inputValue(),long);
  await page.waitForFunction(()=>!Object.keys(sessionStorage).some(key=>key.startsWith('dawamkom-board-draft:')));
  assert.equal(board.items[0].text,long);
  // Older records can contain a title longer than the current editor's 120-character limit.
  board.items[0].text='W'.repeat(210);
  board.items[0].width=170;
  board.access='view';
  await page.reload();
  assert.equal(await field.inputValue(),board.items[0].text);
  assert.equal(await field.getAttribute('readonly'),'');
  const narrow=await size();
  assert.ok(narrow.height>wrapped.height && narrow.inside && narrow.centered && narrow.scroll<=1);
  console.log('Centered section title expands, wraps, saves and reopens in a narrow read-only section.');
}finally{await browser.close();}
