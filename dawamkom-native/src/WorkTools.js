import React from 'react';
import {Linking, Pressable, ScrollView, Share, Text, TextInput, View} from 'react-native';
import {File} from 'expo-file-system';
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

import {downloadDocument, fileExtensions} from './downloaded-file';
import FollowUpTicket from './FollowUpTicket';
import WalletAccounts from './WalletAccounts';

const errorLabel = 'Could not complete the action.';

export default function WorkTools({kind, workspace, staffId, session, onChange, onClose, initialTicketId}) {
  const {c, mode} = useTheme();
  const styles = useStyles();
  const warning = mode === 'light' ? c.danger : '#edaba2';
  const {label, language} = useLanguage();
  const {type: t, row, text} = useLayout();
  const documents = kind === 'documents';
  const canOpenDocuments=session?.canViewDocuments||session?.canManageDocuments;
  const canOpenAccounts=session?.canViewWalletAccounts||session?.canManageWalletAccounts;
  const [walletTab,setWalletTab]=React.useState('documents');
  const showingAccounts=documents&&canOpenAccounts&&(!canOpenDocuments||walletTab==='accounts');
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
  const title = documents ? label('المحفظة', 'Wallet', '钱包') : label('مركز المتابعة', 'Follow-up centre');
  const [filter, setFilter] = React.useState('all');
  const [items, setItems] = React.useState(null);
  const [walletGrants, setWalletGrants] = React.useState(null);
  const canViewFiles = session?.canViewDocuments !== false && walletGrants?.canView === true;
  const canManageFiles = session?.canManageDocuments !== false && walletGrants?.canManage === true;

  const [sharingLink, setSharingLink] = React.useState(false);
  const [linkSelection, setLinkSelection] = React.useState(new Set());
  const [activeLinks, setActiveLinks] = React.useState(null);
  const [generatedLink, setGeneratedLink] = React.useState(null);
  const shareEndpoint = workspace.prefix + '/api/documents/shares';
  const [ticketId, setTicketId] = React.useState(initialTicketId ?? null);
  const [missingTicket, setMissingTicket] = React.useState(false);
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
      if (documents) setWalletGrants({canView: result.canView, canManage: result.canManage});
      else { setBranches(result.branches ?? []); setToday(result.today); }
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
    if(showingAccounts)return;
    setError(false);
    load().catch(() => { if (active.current) setError(true); });
  }, [load,showingAccounts]);

  const previewDocument = item => run(async () => {
    const {file, mime} = await downloadDocument(workspace, item);
    await File.preview(file, {mimeType: mime, title: item.name});
  });
  const shareSelected = () => run(async () => {
    const picked = (items ?? []).filter(item => selected.has(item.id));
    if (!picked.length) return;
    const completed = await shareDocumentFiles(async folder => {
      const uris = [];
      for (const item of picked) {
        const {file} = await downloadDocument(workspace, item, folder);
        uris.push(file.uri);
      }
      return uris;
    }, () => active.current);
    if (completed && active.current) setSelected(new Set());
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

  const refreshLinks = async () => {
    const result = await request(shareEndpoint);
    if (!result.ok) throw Error(errorLabel);
    if (active.current) setActiveLinks(result.shares);
  };
  const openShareLinks = () => {
    setSharingLink(true);
    setLinkSelection(new Set());
    setGeneratedLink(null);
    setActiveLinks(null);
    void run(refreshLinks);
  };
  const createShareLink = () => run(async () => {
    const result = await request(shareEndpoint, {action:'create', ids:[...linkSelection]});
    if (!result.ok) throw Error(errorLabel);
    if (active.current) setGeneratedLink({id:result.id, url:new URL(result.path, origin).href});
    await refreshLinks();
  });
  const revokeShareLink = id => run(async () => {
    const result = await request(shareEndpoint, {action:'revoke', id});
    if (!result.ok) throw Error(errorLabel);
    if (active.current) setGeneratedLink(current=>current?.id===id?null:current);
    await refreshLinks();
  });
  const showShareLinks = () => <View style={styles.list}>
    <Text style={t(14, 400, c.muted)}>{label(
      'أي شخص معه الرابط يمكنه عرض وتنزيل المستندات التي تختارها لمدة ٩٠ يومًا.',
      'Anyone with the link can view and download the documents you select for 90 days.')}</Text>
    <Text style={t(15, 700)}>{label('اختر المستندات', 'Select documents')}</Text>
    {items.map(item => <Pressable key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.name}
      accessibilityState={{checked:linkSelection.has(item.id), disabled:busy}} disabled={busy}
      onPress={() => toggle(setLinkSelection, item.id)}
      style={[styles.document, row, linkSelection.has(item.id) && styles.selectedDocument]}>
      <Text aria-hidden style={t(18, 700, c.mint)}>{linkSelection.has(item.id) ? '☑' : '☐'}</Text>
      <Text style={[t(14, 650), {flex:1}]}>{item.name}</Text>
    </Pressable>)}
    {!items.length && <Text style={t(14, 400, c.muted)}>{label('لا توجد مستندات.', 'No documents.')}</Text>}
    <Button tone="teal" label={label('إنشاء الرابط', 'Create link')} disabled={busy || !linkSelection.size} onPress={createShareLink}/>
    {generatedLink && <Button label={label('مشاركة الرابط', 'Share link')} disabled={busy}
      onPress={() => run(() => Share.share({message:generatedLink.url}))}/>}
    <Text style={t(15, 700)}>{label('الروابط النشطة', 'Active links')}</Text>
    {activeLinks?.map(link => <View key={link.id} style={[styles.document,row]}>
      <Text style={[t(14, 400),{flex:1}]}>{link.names.join(label('، ', ', '))}</Text>
      <Button label={label('إلغاء الرابط','Revoke link')} disabled={busy} onPress={() => revokeShareLink(link.id)}/>
    </View>)}
    {activeLinks?.length===0 && <Text style={t(14, 400, c.muted)}>{label('لا توجد روابط نشطة.', 'No active links.')}</Text>}
    {activeLinks===null && !busy && <Button label={label('إعادة المحاولة', 'Retry')} onPress={() => run(refreshLinks)}/>}
  </View>;
  const showWallet = () => <View style={styles.list}>
    <Text style={t(14, 400, c.muted)}>{(items?.length ?? 0) + ' ' + label('مستندًا', 'documents') + ' · ' +
      (items?.filter(item => matchDocument(item, 'soon')).length ?? 0) + ' ' + label('قريبة الانتهاء', 'expiring soon') + ' · ' +
      (items?.filter(item => matchDocument(item, 'undated')).length ?? 0) + ' ' + label('بدون تاريخ', 'undated')}</Text>
    <View style={[row, styles.actions]}>
      {canViewFiles && canManageFiles && iconButton('link',
        label('مشاركة المستندات برابط', 'Share documents by link'), openShareLinks)}
      {canManageFiles && <Button label={label('رفع مستند', 'Upload document')} style={{flex: 1}} tone="teal" disabled={busy}
        onPress={() => run(() => Linking.openURL(new URL(workspace.prefix + '/?walletUpload=1#documents', origin).href))}/>}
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
        {expanded.has(key) && group.items.map(item => <Pressable key={item.id} disabled={busy || !canViewFiles}
          accessibilityRole={canViewFiles ? 'button' : undefined} accessibilityLabel={item.name} accessibilityState={{selected: canViewFiles && selected.has(item.id), disabled: busy || !canViewFiles}}
          accessibilityHint={canViewFiles ? label('اضغط مطولًا لتحديد المستند', 'Hold to select the document', '长按以选择文档') : undefined}
          delayLongPress={250} onLongPress={() => toggle(setSelected, item.id)}
          onPress={() => selected.size ? toggle(setSelected, item.id) : previewDocument(item)}
          style={[styles.document, row, canViewFiles && selected.has(item.id) && styles.selectedDocument]}>
          <View style={{flex: 1, gap: 6}}>
            <Text style={t(14, 700)}>{item.name}</Text>
            <Text style={t(12, 400, c.muted)}>{label('تاريخ الانتهاء', 'Expiry date') + ' · ' + (dateText(item.expiresOn) || '—')}</Text>
            <Text style={t(12, 650, item.expiry === 'expired' ? warning : c.mint)}>{item.expiry === 'expired' ? label('منتهية', 'Expired') :
              matchDocument(item, 'soon') ? label('قريبة الانتهاء', 'Expiring soon') : item.expiresOn ? label('ساري', 'Valid') : label('لا يوجد تاريخ انتهاء', 'No expiry date')}</Text>
          </View>
          {canViewFiles && <Icon name="filePreview" size={21} color={c.mint}/>}
        </Pressable>)}
      </View>)}
      {shown?.length === 0 && <Text style={t(14, 400, c.muted)}>{label('لا توجد مستندات.', 'No documents.')}</Text>}
    </View>
  </View>;
  const ticket = !documents && items?.find(item => item.id === ticketId);
  React.useEffect(() => {
    if (ticketId && items && !ticket) { setMissingTicket(true); setTicketId(null); }
  }, [ticketId, items, ticket]);
  const close = () => {
    if (busy) return;
    if (sharingLink) { setSharingLink(false); setError(false); }
    else if (ticketId) { setTicketId(null); run(load); }
    else if (draft) setDraft(null);
    else onClose();
  };
  const updateList = async () => {
    onChange();
    await load().catch(() => { if (active.current) setError(true); });
  };
  return <BottomSheet visible expanded onClose={close} title={draft ? label('فتح تذكرة', 'Open ticket') : sharingLink ? label('مشاركة المستندات برابط','Share documents by link') : ticket?.name || title}>
    {ticket ? <FollowUpTicket key={ticket.id} workspace={workspace} ticket={ticket} staffId={staffId}
      branches={branches} statusLabels={statusLabels} onChange={updateList}/> : <>
    <ScrollView style={{flex: 1}} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
      {documents&&!sharingLink&&canOpenAccounts&&<View style={[styles.walletTabs,row]}>
          {canOpenDocuments&&<Button label={label('المستندات','Documents')} style={{flex:1}}
            tone={!showingAccounts?'teal':'secondary'} onPress={()=>setWalletTab('documents')}/>}
          <Button label={label('الحسابات','Accounts')} style={{flex:1}} tone={showingAccounts?'teal':'secondary'}
            onPress={()=>setWalletTab('accounts')}/>
        </View>}
        {!showingAccounts&&<>
        {missingTicket && !draft && <Text accessibilityLiveRegion="polite" style={t(14, 500, c.muted)}>{label('لم تعد هذه التذكرة متاحة.', 'This ticket is no longer available.')}</Text>}
      {error ? <Text accessibilityLiveRegion="polite" style={t(14, 650)}>{label('تعذّر إكمال الإجراء. حاول مرة أخرى.', 'Could not complete the action. Try again.', '操作未完成，请重试。')}</Text> : null}
      {error && !items && <Button label={label('إعادة المحاولة', 'Retry')} onPress={() => run(load)}/>}
      {!items && !error ? <Text style={t(14, 400)}>{label("جارٍ التحميل…", "Loading…", "加载中…")}</Text> : null}
      </>}
        {showingAccounts?<WalletAccounts workspace={workspace}/>:documents ? items && (sharingLink && canViewFiles && canManageFiles ? showShareLinks() : showWallet()) : draft ? <View style={styles.list}>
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
      </View> : items && <>
        <View style={[row, styles.ticketTools]}>
          <View style={{flex: 1}}><Field label={label('الحالة', 'Status')}>
            <Select label={label('الحالة', 'Status')} value={filter} options={[{value: 'all', label: label('الكل', 'All')}, ...statusOptions]} onChange={setFilter}/>
          </Field></View>
          <Button tone="teal" label={label('فتح تذكرة', 'Open ticket')} disabled={busy || !eligibleBranches.length}
            onPress={() => setDraft({id: randomUUID(), name: '', branchId: eligibleBranches[0].id, assigneeId: '', dueOn: '', text: '', files: []})}/>
        </View>
        {(shown ?? []).map(item => <Pressable key={item.id} accessibilityRole="button" disabled={busy}
          accessibilityLabel={[item.name, item.number, statusLabels[item.status]].filter(Boolean).join(' · ')}
          onPress={() => {setMissingTicket(false); setTicketId(item.id);}} style={({pressed}) => [styles.ticket, pressed && {backgroundColor: c.subtle}]}>
          <View style={[row, {justifyContent: 'space-between', alignItems: 'center'}]}>
            <Text style={t(14, 400, c.text, {writingDirection: 'ltr'})}>{item.number}</Text>
            <Text style={[styles.status, t(12, 700, item.overdue ? warning : c.muted)]}>
              {item.overdue ? label('متأخرة', 'Overdue') : statusLabels[item.status]}
            </Text>
          </View>
          <Text style={t(16, 700)}>{item.name}</Text>
          <Text style={t(13, 400, c.muted)}>{(branches.find(branch => branch.id === item.branchId)?.name || label('المنشأة', 'Company')) + ' · ' + (dateText(item.dueOn) || '—')}</Text>
        </Pressable>)}
        {shown?.length === 0 && <Text style={t(14, 400)}>{label('لا توجد تذاكر في هذه القائمة.', 'No tickets in this list.')}</Text>}
      </>}
    </ScrollView></>}
    {documents && !sharingLink && canViewFiles && selected.size > 0 && <ShareButton onPress={shareSelected} busy={busy}
      label={label('مشاركة المستندات المحددة', 'Share selected documents', '共享所选文档')}/>}
  </BottomSheet>;
}

const useStyles = createThemedStyles(c => ({
  list: {gap: 10, paddingBottom: 10},
  input: {padding: 10, marginTop: 8, borderWidth: 1, borderColor: c.line, borderRadius: 8, color: c.text},
  actions: {alignItems: 'center', gap: 6},
  walletPanel: {borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, gap: 8},
  walletTabs: {gap:4,borderWidth:1,borderColor:c.line,borderRadius:12,padding:4,backgroundColor:c.inset},
  folder: {borderTopWidth: 1, borderColor: c.line, gap: 4},
  document: {borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 8, alignItems: 'center', gap: 8},
  selectedDocument: {borderColor: c.mint, borderWidth: 2, padding: 7},
  iconButton: {width: 40, height: 40, borderRadius: 9, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center'},
  ticketTools: {alignItems: 'flex-end', gap: 8},
  ticket: {padding: 15, marginTop: 8, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: c.line},
  status: {backgroundColor: c.inset, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12},
}));
