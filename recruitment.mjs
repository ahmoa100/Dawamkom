import { randomUUID } from 'node:crypto';

export const recruitmentSources = {jadarat:'جدارات',tamheer:'تمهير',other:'أخرى'};
export const candidateFields = ['name','phone','email','city','nationality','age','gender','maritalStatus','drives','children','experience','employed','mixedWork','specialty','language','availability','accommodation'];
export const candidatePhone = phone => String(phone ?? '').normalize('NFKC')
  .replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16)).replace(/[^0-9]/g,'')
  .replace(/^(?:00966|966|0)(?=5\d{8}$)/,'');
const priorities = ['high', 'medium', 'low'];
const outcomes = ['active', 'later', 'excluded', 'hired'];
const stages = ['hr', 'language', 'manager', 'decision'];

export const recruitmentState = workspace => workspace.recruitment ?? { version: 0, candidates: [], campaigns: [] };

export function updateRecruitment(data, body, actor, today, branches, access) {
  const require = (condition, message) => { if (!condition) throw new Error(message); };
  const field = (value, limit, required = false) => {
    require(typeof value === 'string' && value.trim().length <= limit && (!required || value.trim()), 'تحقق من الحقول المطلوبة.');
    return value.trim();
  };
  require(body.version === data.version, 'تغيّرت بيانات التوظيف. حدّث الصفحة وحاول مرة أخرى.');
  const candidate = data.candidates.find(item => item.id === body.candidateId);
  const campaign = data.campaigns.find(item => item.id === body.campaignId);
  const member = campaign?.members.find(item => item.candidateId === candidate?.id);
  const sources = {...recruitmentSources,...data.sources};
  const addCandidate = (row, source, existing) => {
    const details = Object.fromEntries(candidateFields.map(key=>[key,field(row[key]??'',key==='phone'?40:200,['name','phone'].includes(key))]));
    const number = candidatePhone(details.phone);
    require(number.length>=8 && number.length<=15 && !existing.has(number),'رقم الجوال غير صحيح أو مسجّل مسبقًا.');
    existing.add(number);
    data.candidates.push({id:randomUUID(),...details,number,source,createdOn:today});
  };
  if (body.operation === 'candidate' || body.operation === 'import') {
    require(access.edit && Object.hasOwn(sources,body.source),'تحقق من الصلاحيات ومصدر التقديم.');
    const rows = body.operation==='candidate'?[body]:body.rows;
    require(Array.isArray(rows)&&rows.length>=1&&rows.length<=100,'اختر من ١ إلى ١٠٠ متقدم في كل دفعة حفظ.');
    const existing = new Set(data.candidates.map(item=>item.number));
    for (const row of rows) {
      require(row && typeof row==='object' && !Array.isArray(row),'سجل غير صالح.');
      addCandidate(row,body.source,existing);
    }
  } else if (body.operation === 'source') {
    require(access.edit,'تحتاج صلاحية تعديل التوظيف.');
    const label=field(body.label,60,true);
    require(!Object.values(sources).some(name=>name.toLowerCase()===label.toLowerCase()),'هذا المصدر موجود.');
    (data.sources??={})[randomUUID()]=label;
  } else if (body.operation === 'criteria') {
    require(access.edit,'تحتاج صلاحية تعديل التوظيف.');
    data.criteria=field(body.criteria,500);
  } else if (body.operation === 'campaign') {
    require(access.edit && Object.hasOwn(sources,body.source) && (body.branch === 'all' || branches.some(branch => branch.id === body.branch)), 'اختر المصدر والفرع.');
    require(typeof body.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deadline) &&
      Number.isFinite(Date.parse(body.deadline)) && new Date(body.deadline).toISOString().slice(0, 10) === body.deadline &&
      body.deadline >= today, 'اختر تاريخ إغلاق صحيحًا.');
    data.campaigns.push({ id: randomUUID(), title: field(body.title, 120, true), job: field(body.job, 120, true),
      source: body.source, branch: body.branch, deadline: body.deadline, criteria: field(body.criteria, 500), members: [],
      stages: stages.map(id => ({ id })) });
  } else {
    require(access.edit && campaign, 'الترشيح غير متاح أو لا تملك صلاحية تعديله.');
    if (body.operation === 'stages') {
      require(Array.isArray(body.stages) && body.stages.length >= 1 && body.stages.length <= 12, 'أضف مرحلة واحدة على الأقل.');
      const ids = new Set();
      const edited = body.stages.map(stage => {
        require(stage && typeof stage === 'object', 'مرحلة غير صالحة.');
        const previous = campaign.stages.find(item => item.id === stage.id);
        require(!stage.id || (previous && !ids.has(stage.id)), 'مرحلة غير صالحة أو مكررة.');
        const id = previous?.id ?? randomUUID();
        ids.add(id);
        return { id, label: field(stage.label, 70, true) };
      });
      require(campaign.members.every(item => ids.has(item.stage)), 'انقل المتقدمين من المرحلة قبل حذفها.');
      campaign.stages = edited;
    } else if (body.operation === 'add') {
      require(campaign.deadline >= today, 'انتهت فترة الترشيح.');
      require(Array.isArray(body.members) && body.members.length > 0 && body.members.length <= 100, 'حدد الأسماء التي تريد إضافتها.');
      for (const row of body.members) {
        require(row && data.candidates.some(item => item.id === row.id && !item.excluded) &&
          campaign.stages.some(stage => stage.id === row.stage), 'تحقق من المتقدم والمرحلة.');
        if (!campaign.members.some(item => item.candidateId === row.id))
          campaign.members.push({ candidateId: row.id, stage: row.stage, priority: 'medium', outcome: 'active', reviews: [] });
      }
    } else if (body.operation === 'review') {
      require(member && !candidate.excluded && campaign.stages.some(stage => stage.id === body.stage) &&
        priorities.includes(body.priority) && outcomes.includes(body.outcome), 'تحقق من المرحلة والتقييم.');
      const note = field(body.note, 1000);
      require((body.outcome === member.outcome && !body.excludeFuture) || access.decide, 'تحتاج صلاحية تسجيل القرار.');
      require(!body.excludeFuture || body.outcome === 'excluded', 'اختر الاستبعاد لتطبيقه على الترشيحات المستقبلية.');
      require(body.outcome !== 'excluded' || note, 'اكتب سبب الاستبعاد.');
      const rating = field(body.rating, 40);
      if (note || rating) member.reviews.push({ stage: member.stage, label: campaign.stages.find(stage => stage.id === member.stage)?.label,
        note, rating, by: actor, date: today });
      member.stage = body.stage;
      member.priority = body.priority;
      member.outcome = body.outcome;
      if (body.excludeFuture) candidate.excluded = true;
    } else {
      throw new Error('إجراء غير معروف.');
    }
  }
  data.version++;
}
