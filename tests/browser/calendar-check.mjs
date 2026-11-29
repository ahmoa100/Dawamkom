import { chromium } from 'playwright';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const base = new URL('../../public/', import.meta.url);
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<html lang="ar" dir="rtl" data-theme="dark"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"><dialog class="catalog-dialog" aria-label="طلب جديد"><form><header><h2>طلب جديد</h2></header><label>تاريخ البداية<input name="date" type="date" required value="2026-11-29"></label><label>الحضور<input name="time" type="time" value="13:31"></label></form></dialog><script type="module">import "/date-controls.js";document.querySelector("dialog").showModal();</script>');}
 if(!/^\/[a-z.-]+$/.test(req.url)){res.writeHead(404).end();return;}
 try {res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript':'text/css');res.end(readFileSync(new URL(req.url.slice(1), base)));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE,headless:true});
try {
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('.date-control-picker').click();
  const wheel=page.locator('.value-wheel-dialog');
  const cols=wheel.getByRole('spinbutton');
  const cal=page.locator('.date-calendar:popover-open');
  assert.equal(await cal.locator('.date-calendar-grid button').count(),42);
  assert.equal(await cal.getAttribute('dir'),'rtl');
  await cal.locator('[data-next]').click();
  await cal.locator('[data-prev]').click();
  await cal.locator('.date-calendar-month').click();
  await cal.locator('select').selectOption('10');
  await cal.locator('input[type=number]').fill('2026');
  await cal.getByRole('button',{name:'انتقال'}).click();
  await cal.locator('.date-calendar-grid button:not(.date-calendar-adjacent)').filter({hasText:/^28$/}).click();
  assert.equal(await page.locator('input[name=date]').inputValue(),'2026-11-28');
  await page.locator('input[name=time]').click();
  assert.equal(await cols.nth(0).getAttribute('aria-valuenow'),'1');
  await cols.nth(1).press('ArrowDown');
  await wheel.getByRole('button',{name:'إلغاء'}).click();
  assert.equal(await page.locator('input[name=time]').inputValue(),'13:31');
  await page.locator('input[name=time]').click();
  await cols.nth(1).press('ArrowDown');
  await wheel.getByRole('button',{name:'تم',exact:true}).click();
  assert.equal(await page.locator('input[name=time]').inputValue(),'13:32');
  const drawer=await page.locator('.catalog-dialog').boundingBox();assert.equal(drawer.x,0);
  assert.ok(drawer.width>=Math.min(width-24,460) && drawer.width<=width);
  assert.deepEqual(errors,[]);
  console.log('Passed width',width);
  await page.close();
 }
} finally {await browser.close();server.close();}
