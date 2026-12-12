import {useLanguage} from './language';
import React from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {createThemedStyles, face, useLayout, useTheme} from './theme';
import {Gradient} from './ui';
import {ApprovalCard, Button, HistoryCard} from './cards';
import {RequestRow} from './Home';
import {requestListForScope} from './request-list.mjs';
import {requestLabel} from './labels';

export default function Requests({session, initialScope = 'team', initialFilter = 'pending', onAdd, onOpenRequest, onDecide}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {label, language} = useLanguage();
  const {type: t, row, text} = useLayout();
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState(initialFilter);
  const [scope, setScope] = React.useState(initialScope);
  const list = requestListForScope(session, scope);
  const q = query.trim().toLocaleLowerCase();
  const shown = list[filter].filter(request => {
    const type = requestLabel(request.type, language, request.excuseType) ?? '';
    return type.toLocaleLowerCase().includes(q) || (list.team && (request.employee ?? '').toLocaleLowerCase().includes(q));
  });
  const searchLabel = list.team ? label('ابحث باسم الموظف أو نوع الطلب', 'Search by employee or request type', '按员工或申请类型搜索')
    : label('ابحث عن نوع الطلب', 'Search by request type', '按申请类型搜索');
  return <View>
    <View style={[st.heading, row]}>
      <Text accessibilityRole="header" style={t(19, 700, c.text, {lineHeight: 28})}>{label('الطلبات', 'Requests', '申请')}</Text>
      <Button tone="teal" label={label('＋ إضافة طلب', '＋ New request', '＋ 新建申请')} onPress={onAdd} style={st.add} textStyle={{fontSize: 12, lineHeight: 18}}/>
    </View>
    {list.canViewTeam && <View style={[st.filters, row]}>
      {[[false, label('طلباتي', 'My requests', '我的申请')], [true, label('طلبات الفريق', 'Team requests', '团队申请')]].map(([team, title]) =>
        <Pressable key={title} accessibilityRole="button" accessibilityState={{selected: list.team === team}} onPress={() => {
          setScope(team ? 'team' : 'own'); setFilter('pending'); setQuery('');
        }} style={[st.filter, list.team === team && st.filterOn]}>
          <Text style={t(14, 650, list.team === team ? c.onAccent : c.text)}>{title}</Text>
        </Pressable>)}
    </View>}
    {session.offlineSnapshot ? <Text style={t(14, 400, c.muted)}>{label('اتصل بالإنترنت لعرض الطلبات.', 'Reconnect to view requests.', '请联网查看申请。')}</Text> : <>
      <View style={[st.filters, row]}>
        {[['pending', label('بانتظار الاعتماد · ', 'Pending · ', '待审批 · ') + list.pending.length], ['approved', label('معتمد ', 'Approved ', '已批准 ') + list.approved.length], ['declined', label('مرفوض ', 'Declined ', '已拒绝 ') + list.declined.length]].map(([key, label]) => {
          const on = key === filter;
          return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected: on}} onPress={() => setFilter(key)}
            style={({pressed}) => [st.filter, on && st.filterOn, pressed && {opacity: 0.85}]}>
            {!on && mode === 'dark' && <Gradient from="rgba(255,255,255,0.08)" to="rgba(255,255,255,0.02)" angle={165} radius={9} style={StyleSheet.absoluteFill}/>}
            <View style={st.highlight}/>
            <Text style={t(16, 650, on ? c.onAccent : c.text, {textAlign: 'center', lineHeight: 24})}>{label}</Text>
          </Pressable>;
        })}
      </View>
      <TextInput value={query} onChangeText={setQuery} placeholder={searchLabel} placeholderTextColor={mode === 'light' ? c.muted : '#a9c2c9'}
        accessibilityLabel={searchLabel} returnKeyType="search" style={[st.search, text]}/>
      <View style={{gap: 10}}>
        {shown.map(request => {
          if (!list.team) return <RequestRow key={request.id} request={request} onPress={() => onOpenRequest(request)}/>;
          if (filter === 'pending') return <ApprovalCard key={request.id} request={request} onOpen={() => onOpenRequest(request, true)} onDecide={onDecide}/>;
          return <HistoryCard key={request.id} request={request} onOpen={() => onOpenRequest(request)}/>;
        })}
        {!shown.length && <Text style={[t(13, 400, c.muted, {lineHeight: 19.5}), {paddingVertical: 12}]}>{label('لا توجد طلبات لعرضها.', 'No requests to show.', '暂无申请。')}</Text>}
      </View>
    </>}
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
