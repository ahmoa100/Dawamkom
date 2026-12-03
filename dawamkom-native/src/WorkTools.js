import React from 'react';
import {Linking, Pressable, ScrollView, Share, Text, TextInput, View} from 'react-native';
import {Directory, File, Paths} from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import {randomUUID} from 'expo-crypto';
import {employeeRequest, origin, request} from '../api';
import {Button} from './cards';
import {BottomSheet, DateField, Field, Select, TextArea} from './fields';
import {Icon} from './icons';
import {dateText} from './format';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {useLanguage} from './language';
import {shareDocumentFiles} from './native-share';
import ShareButton from './ShareButton';

const fileExtensions = {'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg'};
function documentFile(folder, title, extension) {
  const titlePart = String(title ?? '').replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  const existing = titlePart.match(/\.(pdf|png|jpe?g)$/i);
  const clean = existing ? titlePart.slice(0, -existing[0].length) : titlePart;
  const fileExtension = existing && existing[1].toLowerCase().replace('jpeg', 'jpg') === extension ? existing[1] : extension;
  const encoder = new TextEncoder();
  let stem = '', length = 0;
  for (const character of clean) {
    length += encoder.encode(character).length;
    if (length > 230) break;
    stem += character;
  }
  stem = stem || 'document';
  let file = new File(folder, stem + '.' + fileExtension);
  for (let suffix = 2; file.exists; suffix++) file = new File(folder, stem + ' (' + suffix + ').' + fileExtension);
  return file;
}

async function downloadDocument(workspace, item, shareFolder) {
  const url = new URL(workspace.prefix + '/api/documents', origin);
  url.searchParams.set('id', item.id);
  const result = await fetch(url.href, {credentials: 'include'});
  const mime = result.headers.get('content-type')?.split(';')[0];
  if (!result.ok || !Object.hasOwn(fileExtensions, mime)) throw Error('Unsupported or unavailable document');
  const bytes = new Uint8Array(await result.arrayBuffer());
  const folder = shareFolder ?? new Directory(Paths.cache, 'dawamkom-documents');
  if (!shareFolder) {
    folder.create({idempotent: true});
    for (const cached of folder.list()) {
      if (cached instanceof File && cached.modificationTime && Date.now() - cached.modificationTime > 3600000) {
        try { cached.delete(); } catch {}
      }
    }
  }
  const file = documentFile(folder, item.name, fileExtensions[mime]);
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

export default function WorkTools({kind, workspace, staffId, onChange, onClose}) {
  const {c, mode} = useTheme();
  const styles = useStyles();
  const warning = mode === 'light' ? c.danger : '#edaba2';
  const {label, language} = useLanguage();
  const {type: t, row, text} = useLayout();
  const documents = kind === 'documents';
  const statusLabels = {
    new: label('بانتظار الإجراء', 'Awaiting action'),
    'in-progress': label('قيد التنفيذ', 'In progress', '进行中'),
    completed: label('مكتملة', 'Completed', '已完成'),
  };
  const documentFilters = [
    {value: 'all', label: label('الكل', 'All', '全部')},
    {value: 'soon', label: label('قريبة الانتهاء', 'Expiring soon', '即将到期')},
    {value: 'undated', label: label('بدون تاريخ', 'No expiry date', '无到期日期')},
  ];
  const title = documents ? label('محفظة المستندات', 'Documents') : label('مركز المتابعة', 'Follow-up centre');
  const [filter, setFilter] = React.useState('all');
  const [items, setItems] = React.useState(null);
  const [task, setTask] = React.useState(null);
  const [assignee, setAssignee] = React.useState('');
  const [taskStatus, setTaskStatus] = React.useState('');
  const [taskDue, setTaskDue] = React.useState('');
  const [thread, setThread] = React.useState(null);
  const [comment, setComment] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [branches, setBranches] = React.useState([]);
  const [today, setToday] = React.useState('');
  const [draft, setDraft] = React.useState(null);
  const [selected, setSelected] = React.useState(new Set());
  const [expanded, setExpanded] = React.useState(new Set());
  const [busy, setBusy] = React.useState(false);
  const running = React.useRef(false);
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
    if (active.current) {
      setItems(documents ? result.documents : result.tickets);
      if (!documents) { setBranches(result.branches ?? []); setToday(result.today); }
    }
  }, [documents, endpoint]);

  const run = async action => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(false);
    try {
      await action();
    } catch {
      if (active.current) setError(true);
    } finally {
      running.current = false;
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
      setTask({...data, source: item});
      setAssignee(data.assigneeId ?? '');
      setTaskStatus(data.status);
      setTaskDue(item.dueOn ?? '');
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
  const previewDocument = item => run(async () => {
    const {file, mime} = await downloadDocument(workspace, item);
    await File.preview(file, {mimeType: mime, title: item.name});
  });
  const shareSelected = () => run(async () => {
    const picked = (items ?? []).filter(item => selected.has(item.id));
    if (!picked.length) return;
    const folder = new Directory(Paths.cache, 'dawamkom-share-' + randomUUID());
    folder.create();
    try {
      const uris = [];
      for (const item of picked) {
        const {file} = await downloadDocument(workspace, item, folder);
        uris.push(file.uri);
      }
      if (!active.current) return;
      const completed = await shareDocumentFiles(uris);
      if (completed && active.current) setSelected(new Set());
    } finally {
      if (folder.exists) folder.delete();
    }
  });
  const toggle = (setter, key) => setter(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  React.useEffect(() => {
    setSelected(current => current.size ? new Set() : current);
  }, [filter, search]);
  const options = people => people.map(person => ({value: person.id, label: language === 'ar' ? person.name : person.nameEn || person.name}));
  const createTicket = () => run(async () => {
    const attachments = await Promise.all(draft.files.map(async file => ({
      name: file.name, mime: file.mimeType, data: await new File(file.uri).base64(),
    })));
    const result = await employeeRequest(workspace, 'follow-up/tickets', {
      operation: 'create', requestId: draft.id, branchId: draft.branchId, assigneeId: draft.assigneeId, dueOn: draft.dueOn,
      name: draft.name.trim(), text: draft.text.trim(), attachments,
    });
    if (!result.ok) throw Error(errorLabel);
    setDraft(null);
    setFilter('all');
    await load();
    onChange();
  });
  const chooseAttachments = () => run(async () => {
    const result = await DocumentPicker.getDocumentAsync({type: Object.keys(fileExtensions), multiple: true, copyToCacheDirectory: true});
    if (result.canceled) return;
    if (result.assets.length > 3 || result.assets.some(file => !Object.hasOwn(fileExtensions, file.mimeType) ||
      (file.size ?? new File(file.uri).size) > 2 * 1024 * 1024)) throw Error(errorLabel);
    setDraft(current => ({...current, files: result.assets}));
  });
  const matchDocument = (item, value) => {
    const status = item.expiryStatus ?? (item.expiresOn ? item.expiry : 'undated');
    return value === 'all' || status === value || (value === 'soon' && status === 'urgent');
  };
  const byStatus = items?.filter(item => documents ? matchDocument(item, filter) : filter === 'all' || item.status === filter);
  const query = search.trim().toLocaleLowerCase(language);
  const shown = query ? byStatus?.filter(item => [item.name, item.branchName, item.number]
    .some(value => String(value ?? '').toLocaleLowerCase(language).includes(query))) : byStatus;
  const delivery = operation => change('tickets', {itemId: task.itemId, expectedVersion: task.version, operation});
  const statusOptions = Object.entries(statusLabels).map(([value, label]) => ({value, label}));
  const eligibleBranches = branches.filter(branch => branch.assignees.length);
  const groups = new Map();
  if (documents) for (const item of shown ?? []) {
    const key = item.branchId ?? '';
    if (!groups.has(key)) groups.set(key, {name: item.branchName || label('المنشأة', 'Company'), items: []});
    groups.get(key).items.push(item);
  }

  const iconButton = (name, caption, action, disabled = busy) => <Pressable accessibilityRole="button" accessibilityLabel={caption}
    disabled={disabled} onPress={action} style={[styles.iconButton, disabled && {opacity: 0.45}]}>
    <Icon name={name} size={21} color={c.mint}/>
  </Pressable>;
  const showWallet = () => <View style={styles.list}>
    <Text accessibilityRole="header" style={t(23, 700)}>{title}</Text>
    <Text style={t(14, 400, c.muted)}>{(items?.length ?? 0) + ' ' + label('مستندًا', 'documents') + ' · ' +
      (items?.filter(item => matchDocument(item, 'soon')).length ?? 0) + ' ' + label('قريبة الانتهاء', 'expiring soon') + ' · ' +
      (items?.filter(item => matchDocument(item, 'undated')).length ?? 0) + ' ' + label('بدون تاريخ', 'undated')}</Text>
    <View style={[row, styles.actions]}>
      {iconButton('link', label('مشاركة الرابط', 'Share link'), () => run(() => {
        const url = new URL(workspace.prefix + '/access?view=documents', origin).href;
        return Share.share({message: url, url});
      }))}
      <Button label={label('رفع مستند', 'Upload document')} style={{flex: 1}} tone="teal" disabled={busy}
        onPress={() => run(() => Linking.openURL(new URL(workspace.prefix + '/?walletUpload=1#documents', origin).href))}/>
    </View>
    <View style={styles.walletPanel}>
      <View style={[row, styles.actions, {flexWrap: 'wrap'}]}>
        {documentFilters.map(option => <Button key={option.value}
          label={option.label + ' · ' + (items?.filter(item => matchDocument(item, option.value)).length ?? 0)}
          tone={filter === option.value ? 'teal' : 'secondary'} onPress={() => setFilter(option.value)}
          textStyle={{fontSize: 12}}/>)}
      </View>
      <TextInput value={search} onChangeText={setSearch} style={[styles.input, text]} keyboardAppearance={mode}
        accessibilityLabel={label('بحث باسم المستند', 'Search by document name')}
        placeholder={label('بحث باسم المستند', 'Search by document name')} placeholderTextColor={c.muted}/>
      <View style={[row, styles.actions]}>
        <Button label={label('مسح المرشحات', 'Clear filters')} disabled={filter === 'all' && !search} onPress={() => { setFilter('all'); setSearch(''); }}/>
        <Text style={t(13, 400, c.muted)}>{(shown?.length ?? 0) + label(' من ', ' of ') + (items?.length ?? 0)}</Text>
      </View>
      {[...groups].map(([key, group]) => <View key={key} style={styles.folder}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded: expanded.has(key)}} onPress={() => toggle(setExpanded, key)} style={[row, styles.actions, {minHeight: 52}]}>
          <Icon name="wallet" color={c.mint} size={21}/>
          <Text style={[t(15, 700), {flex: 1}]}>{group.name}</Text>
          <Text style={t(12, 650, c.muted)}>{group.items.length + ' ' + label('مستندات', 'documents')}</Text>
          <Text style={t(15, 700)}>{expanded.has(key) ? '⌄' : '›'}</Text>
        </Pressable>
        {expanded.has(key) && group.items.map(item => <Pressable key={item.id} disabled={busy}
          accessibilityRole="button" accessibilityLabel={item.name} accessibilityState={{selected: selected.has(item.id), disabled: busy}}
          accessibilityHint={label('اضغط مطولًا لتحديد المستند', 'Hold to select the document', '长按以选择文档')}
          delayLongPress={250} onLongPress={() => toggle(setSelected, item.id)}
          onPress={() => selected.size ? toggle(setSelected, item.id) : previewDocument(item)}
          style={[styles.document, row, selected.has(item.id) && styles.selectedDocument]}>
          <View style={{flex: 1, gap: 6}}>
            <Text style={t(14, 700)}>{item.name}</Text>
            <Text style={t(12, 400, c.muted)}>{label('تاريخ الانتهاء', 'Expiry date') + ' · ' + (dateText(item.expiresOn) || '—')}</Text>
            <Text style={t(12, 650, item.expiry === 'expired' ? warning : c.mint)}>{item.expiry === 'expired' ? label('منتهية', 'Expired') :
              matchDocument(item, 'soon') ? label('قريبة الانتهاء', 'Expiring soon') : item.expiresOn ? label('ساري', 'Valid') : label('لا يوجد تاريخ انتهاء', 'No expiry date')}</Text>
          </View>
          <Icon name="filePreview" size={21} color={c.mint}/>
        </Pressable>)}
      </View>)}
      {shown?.length === 0 && <Text style={t(14, 400, c.muted)}>{label('لا توجد مستندات.', 'No documents.')}</Text>}
    </View>
  </View>;
  const close = () => {
    if (busy) return;
    if (thread) { setThread(null); setComment(''); }
    else if (task) setTask(null);
    else if (draft) setDraft(null);
    else onClose();
  };
  return <BottomSheet visible expanded onClose={close} title={draft ? label('فتح تذكرة', 'Open ticket') : task?.name || thread?.name || title}>
    <ScrollView style={{flex: 1}} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
      {error ? <Text accessibilityLiveRegion="polite" style={t(14, 650)}>{label('تعذّر إكمال الإجراء. حاول مرة أخرى.', 'Could not complete the action. Try again.', '操作未完成，请重试。')}</Text> : null}
      {error && !items && <Button label={label('إعادة المحاولة', 'Retry')} onPress={() => run(load)}/>}
      {!items && !error ? <Text style={t(14, 400)}>{label("جارٍ التحميل…", "Loading…", "加载中…")}</Text> : null}
      {documents ? items && showWallet() : draft ? <View style={styles.list}>
        <Field label={label('الموضوع', 'Subject')}><TextInput style={[styles.input, text]} keyboardAppearance={mode} value={draft.name} maxLength={180} onChangeText={name => setDraft({...draft, name})}/></Field>
        <Field label={label('الفرع', 'Branch')}><Select label={label('الفرع', 'Branch')} value={draft.branchId} options={options(eligibleBranches)}
          onChange={branchId => setDraft({...draft, branchId, assigneeId: ''})}/></Field>
        <Field label={label('إسناد إلى', 'Assign to')}><Select label={label('إسناد إلى', 'Assign to')} value={draft.assigneeId}
          options={options(eligibleBranches.find(branch => branch.id === draft.branchId)?.assignees ?? [])}
          placeholder={label('اختر المسؤول', 'Choose assignee')} onChange={assigneeId => setDraft({...draft, assigneeId})}/></Field>
        <Field label={label('موعد الإنجاز', 'Completion deadline')}><DateField value={draft.dueOn} min={today} label={label('موعد الإنجاز', 'Completion deadline')} onChange={dueOn => setDraft({...draft, dueOn})}/></Field>
        <Field label={label('تعليق', 'Comment')}><TextArea value={draft.text} onChangeText={text => setDraft({...draft, text})}/></Field>
        <Button label={label('إضافة مرفقات', 'Add attachments')} disabled={busy} onPress={chooseAttachments}/>
        {draft.files.map(file => <Text key={file.uri} style={t(12, 400, c.muted)}>{file.name}</Text>)}
        <Button tone="teal" label={label('إرسال', 'Send')} disabled={busy || !draft.name.trim() || !draft.assigneeId || !draft.dueOn} onPress={createTicket}/>
      </View> : thread ? <View style={styles.card}>
        <Text accessibilityRole="header" style={t(16, 700)}>{thread.name}</Text>
        {(thread.comments ?? []).map(item => <View key={item.id} style={styles.card}>
          {item.text ? <Text style={t(14, 400)}>{item.text}</Text> : null}
          {item.attachment ? <Text style={t(13, 400, c.muted)}>{item.attachment.name}</Text> : null}
          <Text style={t(12, 400, c.muted)}>{dateText(item.at)}</Text>
        </View>)}
        {thread.canReply ? <>
          <TextInput value={comment} onChangeText={setComment} maxLength={2000} multiline style={[styles.input, text]} keyboardAppearance={mode}
            accessibilityLabel={label('اكتب تعليقًا', 'Write a comment', '撰写评论')}/>
          <Button label={label('إرسال', 'Send', '发送')} disabled={busy || !comment.trim()} onPress={sendComment}/>
        </> : null}
        <Button label={label('رجوع', 'Back', '返回')} disabled={busy} onPress={() => { setThread(null); setComment(''); }}/>
      </View> : task ? <View style={styles.card}>
        <Text accessibilityRole="header" style={t(16, 700)}>{task.name}</Text>
        <Text style={t(13, 400, c.muted)}>{statusLabels[task.status] ?? label("بانتظار الإسناد", "Awaiting assignment", "待分配")}</Text>
        {task.deliveryPending ? <Text style={t(13, 400, c.muted)}>{label("بانتظار اعتماد التسليم", "Awaiting delivery approval", "待验收")}</Text> : null}
        <Field label={label('إسناد إلى', 'Assign to')}><Select label={label('إسناد إلى', 'Assign to')} value={assignee} onChange={setAssignee}
          options={options(task.assignees ?? [])} placeholder={label('غير مسند', 'Unassigned')} disabled={busy || task.source.kind === 'document'}/></Field>
        <Field label={label('موعد الإنجاز', 'Completion deadline')}><DateField value={taskDue} label={label('موعد الإنجاز', 'Completion deadline')} onChange={setTaskDue}/></Field>
        <Field label={label('الحالة', 'Status')}><Select label={label('الحالة', 'Status')} value={taskStatus} onChange={setTaskStatus}
          options={statusOptions.filter(option => option.value !== 'completed' || task.source.canClose !== false || task.status === 'completed')} disabled={busy}/></Field>
        <Button tone="teal" label={label('حفظ', 'Save')} disabled={busy}
          onPress={() => change('tickets', {operation: 'details', itemId: task.itemId, expectedVersion: task.version, assigneeId: assignee || null, dueOn: taskDue || null, status: taskStatus})}/>
        <Button label={label('التعليقات', 'Comments')} disabled={busy} onPress={() => run(() => loadThread(task.itemId))}/>
        {task.canSubmitDelivery ? <Button label={label("تسليم المهمة", "Submit task", "提交任务")} disabled={busy} onPress={() => delivery('submit-delivery')}/> : null}
        {task.canApproveDelivery ? <Button label={label("اعتماد التسليم", "Approve delivery", "确认验收")} disabled={busy} onPress={() => delivery('approve-delivery')}/> : null}
        <Button label={label("رجوع", "Back", "返回")} disabled={busy} onPress={() => setTask(null)}/>
      </View> : items && <>
        <View style={[row, styles.ticketTools]}>
          <View style={{flex: 1}}><Field label={label('الحالة', 'Status')}>
            <Select label={label('الحالة', 'Status')} value={filter} options={[{value: 'all', label: label('الكل', 'All')}, ...statusOptions]} onChange={setFilter}/>
          </Field></View>
          <Button tone="teal" label={label('فتح تذكرة', 'Open ticket')} disabled={busy || !eligibleBranches.length}
            onPress={() => setDraft({id: randomUUID(), name: '', branchId: eligibleBranches[0].id, assigneeId: '', dueOn: '', text: '', files: []})}/>
        </View>
        {(shown ?? []).map(item => <View key={item.id} style={styles.ticket}>
          <View style={[row, {justifyContent: 'space-between', alignItems: 'center'}]}>
            <Text style={t(14, 400, c.text, {writingDirection: 'ltr'})}>{item.number}</Text>
            <Text style={[styles.status, t(12, 700, item.overdue ? warning : c.muted)]}>
              {item.overdue ? label('متأخرة', 'Overdue') : statusLabels[item.status]}
            </Text>
          </View>
          <Text style={t(16, 700)}>{item.name}</Text>
          <Text style={t(13, 400, c.muted)}>{(branches.find(branch => branch.id === item.branchId)?.name || label('المنشأة', 'Company')) + ' · ' + (dateText(item.dueOn) || '—')}</Text>
          <View style={[row, styles.actions, {justifyContent: 'flex-end'}]}>
            {item.status === 'new' && item.assigneeId === staffId &&
              <Button label={label('استلام', 'Receive')} disabled={busy} onPress={() => change('receive', {itemId: item.id, expectedVersion: item.version})}/>}
            {item.editable && <Button label={label('تعديل', 'Edit')} disabled={busy} onPress={() => inspect(item)}/>}
          </View>
        </View>)}
        {shown?.length === 0 && <Text style={t(14, 400)}>{label('لا توجد تذاكر في هذه القائمة.', 'No tickets in this list.')}</Text>}
      </>}
    </ScrollView>
    {documents && selected.size > 0 && <ShareButton onPress={shareSelected} busy={busy}
      label={label('مشاركة المستندات المحددة', 'Share selected documents', '共享所选文档')}/>}
  </BottomSheet>;
}

const useStyles = createThemedStyles(c => ({
  list: {gap: 10, paddingBottom: 10},
  input: {padding: 10, marginTop: 8, borderWidth: 1, borderColor: c.line, borderRadius: 8, color: c.text},
  actions: {alignItems: 'center', gap: 6},
  card: {padding: 12, marginTop: 8, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.inset},
  walletPanel: {borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, gap: 8},
  folder: {borderTopWidth: 1, borderColor: c.line, gap: 4},
  document: {borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 8, alignItems: 'center', gap: 8},
  selectedDocument: {borderColor: c.mint, borderWidth: 2, padding: 7},
  iconButton: {width: 40, height: 40, borderRadius: 9, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
  ticketTools: {alignItems: 'flex-end', gap: 8},
  ticket: {padding: 15, marginTop: 8, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: c.line},
  status: {backgroundColor: c.inset, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12},
}));
