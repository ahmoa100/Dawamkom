import test from 'node:test';
import assert from 'node:assert/strict';
import { renderApplicationPage } from '../public/recruitment-application-page.js';

const form = {version:1,title:'التقديم',introduction:'نرجو الدقة',questions:[],contactFields:[]};

test('general info shows a read-first button and its text only when filled', () => {
  const plain = renderApplicationPage({company:'شركة',form});
  assert.doesNotMatch(plain, /يرجى القراءة أولاً/);
  const page = renderApplicationPage({company:'شركة',form:{...form,generalInfo:'ساعات العمل <8>'}});
  assert.match(page, /popovertarget="job-general-info">يرجى القراءة أولاً/);
  assert.match(page, /ساعات العمل &#60;8&#62;/);
  assert.match(page, /نرجو الدقة/);
});
