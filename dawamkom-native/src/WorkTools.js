import React from 'react';
import {ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {Directory, File, Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {employeeRequest, origin, request} from '../api';
import {Button} from './cards';
import {BottomSheet, Select} from './fields';
import {dateText} from './format';
import {c, useLayout} from './theme';
import {useLanguage} from './language';

const fileExtensions = {'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg'};
async function downloadDocument(workspace, item) {
  const url = new URL(workspace.prefix + '/api/documents', origin);
  url.searchParams.set('id', item.id);
  const result = await fetch(url.href, {credentials: 'include'});
  const mime = result.headers.get('content-type')?.split(';')[0];
  if (!result.ok || !Object.hasOwn(fileExtensions, mime)) throw Error('Unsupported or unavailable document');
  const bytes = new Uint8Array(await result.arrayBuffer());
  const folder = new Directory(Paths.cache, 'dawamkom-documents');
  folder.create({idempotent: true});
  for (const cached of folder.list()) {
    if (cached instanceof File && cached.modificationTime && Date.now() - cached.modificationTime > 3600000) {
      try { cached.delete(); } catch {}
    }
  }
  const file = new File(folder, Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + fileExtensions[mime]);
  file.create();
  try {
    file.write(bytes);
  } catch (error) {
    try { file.delete(); } catch {}
    throw error;
  }
  return {file, mime};
}
const errorLabel = 'Could not complete the action.';

export default function WorkTools({kind, workspace, staffId, onClose, onChange}) {
  const {label, language} = useLanguage();
  const {type: t, row, text} = useLayout();
  const documents = kind === 'documents';
  const statusLabels = {
    new: label('بانتظار الاستلام', 'Awaiting receipt', '待接收'),
    'in-progress': label('قيد التنفيذ', 'In progress', '进行中'),
    completed: label('مكتملة', 'Completed', '已完成'),
  };
  const documentFilters = [
    {value: 'all', label: label('الكل', 'All', '全部')},
    {value: 'soon', label: label('قريبة الانتهاء', 'Expiring soon', '即将到期')},
    {value: 'undated', label: label('بدون تاريخ', 'No expiry date', '无到期日期')},
    {value: 'expired', label: label('منتهية', 'Expired', '已过期')},
  ];
  const [filter, setFilter] = React.useState('all');
  const [items, setItems] = React.useState(null);
  const [task, setTask] = React.useState(null);
  const [assignee, setAssignee] = React.useState('');
  const [thread, setThread] = React.useState(null);
  const [comment, setComment] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const endpoint = documents ? workspace.prefix + '/api/documents/list' : workspace.prefix + '/api/employee/follow-up/tickets';
  const active = React.useRef(true);
  React.useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const load = React.useCallback(async () => {
    const result = await request(endpoint);
    if (!result.ok) throw Error(errorLabel);
    if (active.current) setItems(documents ? result.documents : result.tickets);
  }, [documents, endpoint]);

  const run = async action => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await action();
    } catch {
      if (active.current) setError(true);
    } finally {
      if (active.current) setBusy(false);
    }
  };
  React.useEffect(() => {
    load().catch(() => { if (active.current) setError(true); });
  }, [load]);

  const inspect = item => run(async () => {
    const data = await employeeRequest(workspace, 'follow-up/options?itemId=' + encodeURIComponent(item.id));
    if (!data.ok) throw Error(errorLabel);
    if (active.current) {
      setTask(data);
      setAssignee(data.assigneeId ?? '');
    }
  });
  const loadThread = async itemId => {
    const data = await employeeRequest(workspace, 'follow-up/tickets?itemId=' + encodeURIComponent(itemId));
    if (!data.ok) throw Error(errorLabel);
    if (active.current) setThread({itemId, ...data});
  };
  const sendComment = () => run(async () => {
    const result = await employeeRequest(workspace, 'follow-up/tickets', {
      operation: 'comment', itemId: thread.itemId, expectedVersion: thread.version, text: comment.trim(),
    });
    if (!result.ok) throw Error(errorLabel);
    if (active.current) setComment('');
    await loadThread(thread.itemId);
    onChange();
  });
  const change = (action, body) => run(async () => {
    const result = await employeeRequest(workspace, 'follow-up/' + action, body);
    if (!result.ok) throw Error(errorLabel);
    if (active.current) setTask(null);
    await load();
    onChange();
  });
  const documentAction = (item, share) => run(async () => {
    if (share && !await Sharing.isAvailableAsync()) throw Error(errorLabel);
    const {file, mime} = await downloadDocument(workspace, item);
    if (share) await Sharing.shareAsync(file.uri, {mimeType: mime});
    else await File.preview(file, {mimeType: mime, title: item.name});
  });
  const byStatus = documents && filter !== 'all' ? (items ?? []).filter(item => {
    const status = item.expiryStatus ?? (item.expiresOn ? item.expiry : 'undated');
    return status === filter || (filter === 'soon' && status === 'urgent');
  }) : items;
  const query = search.trim().toLocaleLowerCase(language);
  const shown = query ? byStatus?.filter(item => [item.name, item.branchName, item.number]
    .some(value => String(value ?? '').toLocaleLowerCase(language).includes(query))) : byStatus;
  const delivery = operation => change('tickets', {itemId: task.itemId, expectedVersion: task.version, operation});

  return <BottomSheet visible onClose={onClose} title={documents ? label("محفظة المستندات", "Documents", "文档") : label("مركز المتابعة", "Follow-up centre", "跟进中心")}>
    <ScrollView style={styles.list}>
      {error ? <Text accessibilityLiveRegion="polite" style={t(14, 650)}>{label('تعذّر إكمال الإجراء. حاول مرة أخرى.', 'Could not complete the action. Try again.', '操作未完成，请重试。')}</Text> : null}
      {!items && !error ? <Text style={t(14, 400)}>{label("جارٍ التحميل…", "Loading…", "加载中…")}</Text> : null}
      <Button label={label("تحديث", "Refresh", "刷新")} disabled={busy} onPress={() => run(load)}/>
      {documents ? <Select label={label("حالة المستند", "Document status", "文档状态")} value={filter} options={documentFilters} onChange={setFilter}/> : null}
      {!task && !thread ? <TextInput value={search} onChangeText={setSearch} style={[styles.input, text]}
        accessibilityLabel={label('بحث', 'Search', '搜索')}
        placeholder={documents ? label('ابحث باسم المستند', 'Search by document name', '按文档名称搜索') : label('ابحث عن مهمة', 'Search tasks', '搜索任务')}
        placeholderTextColor={c.muted}/> : null}
      {thread ? <View style={styles.card}>
        <Text accessibilityRole="header" style={t(16, 700)}>{thread.name}</Text>
        {(thread.comments ?? []).map(item => <View key={item.id} style={styles.card}>
          {item.text ? <Text style={t(14, 400)}>{item.text}</Text> : null}
          {item.attachment ? <Text style={t(13, 400, c.muted)}>{item.attachment.name}</Text> : null}
          <Text style={t(12, 400, c.muted)}>{dateText(item.at)}</Text>
        </View>)}
        {thread.canReply ? <>
          <TextInput value={comment} onChangeText={setComment} maxLength={2000} multiline style={[styles.input, text]}
            accessibilityLabel={label('اكتب تعليقًا', 'Write a comment', '撰写评论')}/>
          <Button label={label('إرسال', 'Send', '发送')} disabled={busy || !comment.trim()} onPress={sendComment}/>
        </> : null}
        <Button label={label('رجوع', 'Back', '返回')} disabled={busy} onPress={() => { setThread(null); setComment(''); }}/>
      </View> : task ? <View style={styles.card}>
        <Text accessibilityRole="header" style={t(16, 700)}>{task.name}</Text>
        <Text style={t(13, 400, c.muted)}>{statusLabels[task.status] ?? label("بانتظار الإسناد", "Awaiting assignment", "待分配")}</Text>
        {task.deliveryPending ? <Text style={t(13, 400, c.muted)}>{label("بانتظار اعتماد التسليم", "Awaiting delivery approval", "待验收")}</Text> : null}
        {task.assignees?.length ? <>
          <Select label={label("إسناد إلى", "Assign to", "分配给")} value={assignee} onChange={setAssignee}
            options={task.assignees.map(person => ({value: person.id, label: language === 'ar' ? person.name : person.nameEn || person.name}))} disabled={busy}/>
          <Button label={label("حفظ الإسناد", "Save assignment", "保存分配")} disabled={busy || !assignee || assignee === task.assigneeId}
            onPress={() => change('update', {itemId: task.itemId, expectedVersion: task.version, assigneeId: assignee, status: task.status})}/>
        </> : null}
        {task.canSubmitDelivery ? <Button label={label("تسليم المهمة", "Submit task", "提交任务")} disabled={busy} onPress={() => delivery('submit-delivery')}/> : null}
        {task.canApproveDelivery ? <Button label={label("اعتماد التسليم", "Approve delivery", "确认验收")} disabled={busy} onPress={() => delivery('approve-delivery')}/> : null}
        <Button label={label("رجوع", "Back", "返回")} disabled={busy} onPress={() => setTask(null)}/>
      </View> : (shown ?? []).map(item => <View key={item.id} style={styles.card}>
        <Text style={t(15, 700)}>{item.name}</Text>
        {item.branchName ? <Text style={t(13, 400, c.muted)}>{item.branchName}</Text> : null}
        {documents ? <>
          <Text style={t(13, 400, c.muted)}>{item.expiresOn ? dateText(item.expiresOn) : label("بدون تاريخ انتهاء", "No expiry date", "无到期日期")}</Text>
          <View style={[styles.actions, row]}>
            <Button label={label("معاينة", "Preview", "预览")} disabled={busy} onPress={() => documentAction(item, false)}/>
            <Button label={label("مشاركة", "Share", "分享")} disabled={busy} onPress={() => documentAction(item, true)}/>
          </View>
        </> : <>
          <Text style={t(13, 400, c.muted)}>{statusLabels[item.status] ?? label("بانتظار الإسناد", "Awaiting assignment", "待分配")}</Text>
          {item.dueOn ? <Text style={t(13, 400, c.muted)}>{dateText(item.dueOn)}</Text> : null}
          {item.status === 'new' && item.assigneeId === staffId ? <Button label={label("استلام", "Receive", "接收")} disabled={busy}
            onPress={() => change('receive', {itemId: item.id, expectedVersion: item.version})}/> : null}
            <Button label={label('التعليقات', 'Comments', '评论')} disabled={busy} onPress={() => run(() => loadThread(item.id))}/>
          {item.editable && item.status !== 'completed' ? <Button label={label("إدارة المهمة", "Manage task", "管理任务")} disabled={busy} onPress={() => inspect(item)}/> : null}
        </>}
      </View>)}
      {shown?.length === 0 ? <Text style={t(14, 400)}>{documents ? label("لا توجد مستندات.", "No documents.", "暂无文档。") : label("لا توجد مهام متابعة.", "No follow-up tasks.", "暂无跟进任务。")}</Text> : null}
    </ScrollView>
  </BottomSheet>;
}

const styles = StyleSheet.create({
  list: {maxHeight: 440},
  input: {padding: 10, marginTop: 8, borderWidth: 1, borderColor: c.line, borderRadius: 8, color: c.text},
  actions: {flexDirection: 'row-reverse', gap: 8},
  card: {padding: 12, marginTop: 8, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.inset},
});
