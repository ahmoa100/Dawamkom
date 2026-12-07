import assert from 'node:assert/strict';

export async function checkWorkspaceMenu(page) {
  const context=page.context();
  const originalUrl=page.url();
  const company=new URL(originalUrl);
  const menu=page.getByRole('button',{name:'مساحات العمل',exact:true});
  const links=page.locator('#workspace-nav-links');
  const checkMenu=async expanded=>{
    assert.equal(await menu.getAttribute('aria-expanded'),String(expanded));
    assert.equal(await links.isVisible(),expanded);
    assert.equal(page.url(),originalUrl);
    assert.equal(context.pages().length,1);
  };
  await checkMenu(false);
  await menu.getByText('مساحات العمل',{exact:true}).click();
  await checkMenu(true);
  await menu.locator('i').click();
  await checkMenu(false);
  await menu.press('Enter');
  await checkMenu(true);
  assert.deepEqual(await links.locator('a').allTextContents(),['لوحات','مهام','مشاريع']);
  for (const [label,space] of [['لوحات','boards'],['مهام','tasks'],['مشاريع','workflow']]) {
    const [tab]=await Promise.all([
      context.waitForEvent('page'),
      links.getByRole('link',{name:label,exact:true}).click(),
    ]);
    await tab.waitForURL(new URL('team-boards?space='+space,company).href);
    if(space==='tasks'){
      await tab.getByRole('heading',{name:'مهامي',exact:true}).waitFor();
      assert.equal(await tab.locator('#workspaceTabs').count(),0);
    }else if (space === 'boards') {
      await tab.locator('#thinkingMode').waitFor();
      assert.equal(await tab.locator('#workspaceTabs, #back').count(),0);
    }else await tab.locator('#workspaceTabs [aria-current=page]').waitFor();
    assert.equal(await tab.evaluate(()=>window.opener===null),true);
    await tab.close();
    await checkMenu(true);
  }
  await menu.press('Space');
  await checkMenu(false);
}
