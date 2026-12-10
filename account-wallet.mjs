import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';

const fields = ['url','username','password'];
const limits = {name:160,url:2048,username:512,password:1024};

export function accountWallet(keyHex) {
  if (typeof keyHex !== 'string' || !/^[a-f0-9]{64}$/i.test(keyHex)) return null;
  const key = Buffer.from(keyHex,'hex');
  const aad = (workspaceId,id) => Buffer.from(JSON.stringify([workspaceId,id]));
  const seal = (workspaceId,id,secret) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(aad(workspaceId,id));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(secret),'utf8'),cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map(value=>value.toString('base64url')).join('.');
  };
  const unseal = (workspaceId,row) => {
    const [iv,tag,encrypted] = row.sealed.split('.').map(value=>Buffer.from(value,'base64url'));
    const cipher = createDecipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(aad(workspaceId,row.id));
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(encrypted),cipher.final()]).toString('utf8'));
  };
  return {
    list(workspaceId,rows,canView) {
      return rows.map(row=>{
        const {id,name,version}=row;
        if(!canView)return {id,name,version};
        const {url,username,password}=unseal(workspaceId,row);
        return {id,name,url,username,version,hasPassword:Boolean(password)};
      });
    },
    password(workspaceId,row) { return unseal(workspaceId,row).password; },
    save(workspaceId,rows,body) {
      const {id,version}=body;
      if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id))throw Error('معرّف الحساب غير صالح.');
      const previous=rows.find(row=>row.id===id);
      if(body.operation==='create'&&previous)return rows;
      if(body.operation!=='create'&&(body.operation!=='edit'||!previous||previous.version!==version))
        throw Object.assign(Error('تغيّر الحساب. افتحه من جديد قبل الحفظ.'),{status:409});
      const secret = previous?unseal(workspaceId,previous):{};
      const name = previous && !Object.hasOwn(body,'name') ? previous.name : readField('name',body.name);
      for(const field of fields){
        if(previous && !Object.hasOwn(body,field))continue;
        secret[field]=readField(field,body[field]);
      }
      if(!name&&!fields.some(field=>secret[field]))
        throw Error('أدخل معلومة واحدة على الأقل لحفظ الحساب.');
      if(secret.url) validateUrl(secret.url);
      const row={id,name,version:(previous?.version??0)+1,sealed:seal(workspaceId,id,secret)};
      return previous?rows.map(value=>value.id===id?row:value):[...rows,row];
    }
  };
}

function readField(field,value) {
  if(value===undefined)return '';
  if(typeof value!=='string'||value.length>limits[field])
    throw Error('تحقّق من اسم الموقع والرابط واسم المستخدم وكلمة المرور.');
  if(!value.trim())return '';
  return field==='password'?value:value.trim();
}

function validateUrl(value) {
  const invalid='أدخل رابط موقع صالحًا يبدأ بـ https:// أو http://.';
  let url;
  try{url=new URL(value);}catch{throw Error(invalid);}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error(invalid);
}
