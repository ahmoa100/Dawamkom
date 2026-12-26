import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {copyFileSync, cpSync, mkdtempSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

// Runs the real server from a temporary folder, so the demo workspace never touches local data.
const root=fileURLToPath(new URL('../../',import.meta.url));
const dir=mkdtempSync(join(tmpdir(),'dawamkom-document-replace-'));
for(const name of readdirSync(root))if(name.endsWith('.mjs')||name.endsWith('.pem'))copyFileSync(join(root,name),join(dir,name));
for(const name of ['public','ota'])cpSync(join(root,name),join(dir,name),{recursive:true});
const server=spawn(process.execPath,['server.mjs'],{cwd:dir,env:{PATH:process.env.PATH,PORT:'0'},stdio:['ignore','pipe','inherit']});
const port=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('startup timeout')),15000);
  server.stdout.on('data',text=>{const match=String(text).match(/port (\d+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
  server.on('exit',code=>reject(Error('server exit '+code)));
});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_BROWSER_EXECUTABLE});
try{
  const page=await browser.newPage({viewport:{width:1280,height:840}});
  page.setDefaultTimeout(15000);
  const pdf=name=>({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 '+name)});
  const saved=[];
  page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.endsWith('/api/documents'))saved.push(request.postDataJSON());});
  await page.goto('http://127.0.0.1:'+port+'/demo#documents');
  const form=page.locator('#document-upload-form');
  const review=page.locator('dialog[aria-labelledby="document-review-title"]');
  const row=name=>page.locator('.document-wallet-table tbody tr').filter({hasText:name});
  const approve=async()=>{await review.waitFor({timeout:60000});await review.locator('[type=submit]').click();await review.waitFor({state:'detached'});};

  await page.locator('#open-document-upload').click();
  await form.locator('[name=branchId]').selectOption({index:1});
  await form.locator('[name=file]').setInputFiles(pdf('First.pdf'));
  await form.getByRole('button',{name:'قراءة ومراجعة'}).click({timeout:8000});
  await approve();
  await row('First').waitFor({state:'attached'});
  const branch=saved[0].branchId;
  assert.ok(branch);

  // Replacing hides the branch field, so it must not block the submit.
  await page.evaluate(()=>document.querySelectorAll('[data-document-branch]').forEach(group=>{group.open=true;}));
  await row('First').locator('[data-wallet-row-renew]').click();
  assert.equal(await form.locator('[name=branchId]').isVisible(),false);
  await form.locator('[name=file]').setInputFiles(pdf('Renewed.pdf'));
  await form.getByRole('button',{name:'قراءة ومراجعة'}).click({timeout:8000});
  await approve();
  await row('Renewed').waitFor({state:'attached'});
  assert.equal(await row('First').count(),0);
  assert.ok(saved[1].replaceId);
  assert.equal(saved[1].branchId,undefined);

  // A new upload after a replacement must ask for the branch again.
  await page.locator('#document-upload-dialog').evaluate(dialog=>dialog.close());
  await page.locator('#open-document-upload').click();
  assert.equal(await form.locator('[name=branchId]').isVisible(),true);
  assert.equal(await form.locator('[name=branchId]').isEnabled(),true);
  assert.equal(await form.evaluate(form=>form.checkValidity()),false);
  console.log('Replacing a document opens the review and saves; a new upload still requires a branch.');
}finally{
  await browser.close();
  server.removeAllListeners('exit');server.kill();
  await new Promise(resolve=>server.exitCode===null&&server.signalCode===null?server.once('close',resolve):resolve());
  rmSync(dir,{recursive:true,force:true});
}
