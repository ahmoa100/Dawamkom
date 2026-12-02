import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const server=createServer((req,res)=>{
 if(req.url==='/file'){res.setHeader('Content-Type','application/pdf');return res.end('%PDF-1.5 sample')}
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(`<html dir="rtl"><link rel="stylesheet" href="/style.css"><main><div class="mobile-wallet-groups"><div><article class="employee-wallet-document"><strong>One</strong><div class="employee-wallet-expiry"><small>تاريخ الانتهاء</small><span>20/12/2030</span><span class="badge employee-wallet-expiry-badge">ساري</span></div><div class="actions"><button class="button secondary compact employee-wallet-icon" aria-label="معاينة">◉</button><button class="button secondary compact employee-wallet-icon" aria-label="مشاركة">↑</button></div></article><article class="employee-wallet-document"><strong>Two</strong><div class="employee-wallet-expiry"><small>تاريخ الانتهاء</small><span>20/12/2030</span><span class="badge employee-wallet-expiry-badge">ساري</span></div><div class="actions"><button class="button secondary compact employee-wallet-icon" aria-label="معاينة">◉</button><button class="button secondary compact employee-wallet-icon" aria-label="مشاركة">↑</button></div></article></div></div></main><script type="module">import {mountWalletCards} from '/document-wallet.js';const root=document.querySelector('main');mountWalletCards(root,[...root.querySelectorAll('article')].map((row,i)=>({row,file:{id:String(i),mime:'application/pdf',name:row.querySelector("strong").textContent},url:'/file'})),(ar,en)=>en);</script>`)}
 if(!/^\/[a-z.-]+$/.test(req.url)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript':'text/css');res.end(readFileSync(new URL('../../public'+req.url, import.meta.url)));}catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE});
try {
 const page=await browser.newPage({viewport:{width:390,height:750},acceptDownloads:true});
 await page.addInitScript(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}));
 await page.goto('http://127.0.0.1:'+server.address().port);
 const rows=page.locator('article');
 assert.equal(await page.getByRole('checkbox').count(),0);
 assert.equal(await page.locator('.wallet-bulk-share').count(),0);
 const box1=await rows.first().boundingBox();
 await page.mouse.move(box1.x+box1.width/2,box1.y+10);await page.mouse.down();
 await page.waitForTimeout(550);await page.mouse.up();
 await rows.last().locator('strong').click();
 assert.equal(await page.locator('.share-selected').count(),2);
 const send=page.getByRole('button',{name:'Share (2)',exact:true});
 assert.equal((await send.innerText()).trim(),'');
 assert.equal(await send.locator('svg').count(),1);
 assert.equal(await rows.first().locator('.card-selection-toggle svg').count(),0);
 assert.equal(await rows.first().evaluate(row=>getComputedStyle(row).outlineStyle),'solid');
 await send.click();
 assert.equal(await page.locator('.share-downloads a').count(),2);
 const downloaded=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download all as ZIP'}).click();
 const zip=await downloaded;
 assert.match(zip.suggestedFilename(),/\.zip$/);
 const bytes=readFileSync(await zip.path());assert.ok(bytes.includes(Buffer.from('One.pdf'))&&bytes.includes(Buffer.from('Two.pdf')));
 await page.getByRole('button',{name:'Close',exact:true}).click();
 const card=page.locator('article').first();
 const box=await card.boundingBox();
 assert.ok(box.height<=88,JSON.stringify(box));
 assert.equal(await card.locator('.employee-wallet-expiry span').first().textContent(),'20/12/2030');
 for(const sel of ['.employee-wallet-expiry small','.employee-wallet-expiry-badge','.actions button'])assert.ok(await card.locator(sel).first().isVisible(),sel);
 assert.equal(await page.locator('.wallet-reorder-handle').count(),0);
 console.log('Compact cards, all metadata, actions and ZIP passed at 390px; card height '+box.height);
}finally{await browser.close();server.close()}
