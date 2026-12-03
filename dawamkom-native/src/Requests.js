import {useLanguage} from './language';
import React from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {createThemedStyles, face, useLayout, useTheme} from './theme';
import {Gradient} from './ui';
import {ApprovalCard, Button, HistoryCard} from './cards';
import {pendingTeamRequests} from './Home';
import {requestLabel} from './labels';

// renderTeamRequestPage() in manager-preview mode: team requests with three filters and a search box.
export default function Requests({session, onAdd, onOpenRequest, onDecide}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {label, language} = useLanguage();
  const {type: t, row, text} = useLayout();
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState('pending');
  const history = session.teamRequestHistory ?? [];
  const pending = pendingTeamRequests(session);
  const actionable = new Set(pending.map(r => r.id));
  const all = [...new Map([...pending, ...history.filter(r => !actionable.has(r.id))].map(r => [r.id, r])).values()];
  const counts = {pending: pending.length, approved: history.filter(r => r.status === 'Approved').length, declined: history.filter(r => r.status === 'Declined').length};
  const rows = filter === 'approved' ? all.filter(r => r.status === 'Approved') : filter === 'declined' ? all.filter(r => r.status === 'Declined') : pending;
  const q = query.trim().toLocaleLowerCase();
  const shown = rows.filter(r => !q || [r.employee, requestLabel(r.type, language)].some(v => String(v ?? '').toLocaleLowerCase().includes(q)));
  return <View>
    <View style={[st.heading, row]}>
      <Text accessibilityRole="header" style={t(19, 700, c.text, {lineHeight: 28})}>{label('الطلبات', 'Requests', '申请')}</Text>
      <Button tone="teal" label={label('＋ إضافة طلب', '＋ New request', '＋ 新建申请')} onPress={onAdd} style={st.add} textStyle={t(12, 650, c.onAccent, {lineHeight: 18, textAlign: 'center'})}/>
    </View>
    <View style={[st.filters, row]}>
      {[['pending', label('بانتظار الاعتماد · ', 'Pending · ', '待审批 · ') + counts.pending], ['approved', label('معتمد ', 'Approved ', '已批准 ') + counts.approved], ['declined', label('مرفوض ', 'Declined ', '已拒绝 ') + counts.declined]].map(([key, label]) => {
        const on = key === filter;
        return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected: on}} onPress={() => setFilter(key)}
          style={({pressed}) => [st.filter, on && st.filterOn, pressed && {opacity: 0.85}]}>
          {!on && mode === 'dark' && <Gradient from="rgba(255,255,255,0.08)" to="rgba(255,255,255,0.02)" angle={165} radius={9} style={StyleSheet.absoluteFill}/>}
          <View style={st.highlight}/>
          <Text style={t(16, 650, on ? c.onAccent : c.text, {textAlign: 'center', lineHeight: 24})}>{label}</Text>
        </Pressable>;
      })}
    </View>
    <TextInput value={query} onChangeText={setQuery} placeholder={label('ابحث باسم الموظف أو نوع الطلب', 'Search by employee or request type', '按员工或申请类型搜索')} placeholderTextColor={mode === 'light' ? c.muted : '#a9c2c9'}
      accessibilityLabel={label('ابحث باسم الموظف أو نوع الطلب', 'Search by employee or request type', '按员工或申请类型搜索')} returnKeyType="search" style={[st.search, text]}/>
    <View style={{gap: 10}}>
      {shown.map(r => actionable.has(r.id) ?
        <ApprovalCard key={r.id} request={r} onOpen={() => onOpenRequest(r, true)} onDecide={onDecide}/> :
        <HistoryCard key={r.id} request={r} onOpen={() => onOpenRequest(r)}/>)}
      {!shown.length && <Text style={[t(13, 400, c.muted, {lineHeight: 19.5}), {paddingVertical: 12}]}>{label('لا توجد طلبات لعرضها.', 'No requests to show.', '暂无申请。')}</Text>}
    </View>
  </View>;
}

const useStyles = createThemedStyles((c, mode) => ({
  heading: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, height: 44, marginBottom: 12},
  add: {minHeight: 44, height: 44, borderRadius: 8, paddingVertical: 4, paddingHorizontal: 10},
  filters: {flexDirection: 'row-reverse', gap: 4, marginBottom: 12},
  filter: {backgroundColor: mode === 'light' ? c.panel : 'transparent', height: 44, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  filterOn: {backgroundColor: c.mint, borderColor: c.mint},
  highlight: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 9, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)'},
  search: {height: 44, marginTop: 0, marginBottom: 14, borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.panel,
    paddingVertical: 0, paddingHorizontal: 10, color: c.text, fontFamily: face(650), fontSize: 16, textAlign: 'right', writingDirection: 'rtl'},
}));
