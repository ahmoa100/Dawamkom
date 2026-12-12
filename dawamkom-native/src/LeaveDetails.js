import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {useLanguage} from './language';
import {IconButton} from './ui';
import {dateText} from './format';
import {requestLabel} from './labels';

export const availableLeave = balance => balance && Object.hasOwn(balance, 'available') ? (Number.isFinite(balance.available) ? balance.available : null) :
  Number.isFinite(balance?.current) && Number.isFinite(balance?.opening) ? balance.current + balance.opening : null;

export function AccountPageHeader({title, onBack}) {
  const {c} = useTheme();
  const styles = useStyles();
  const {label, rtl} = useLanguage();
  const {type: t, row} = useLayout();
  return <View style={[styles.header, row]}>
    <IconButton label={label('رجوع', 'Back')} onPress={onBack}>
      <Text style={t(25, 700, c.text, {textAlign: 'center', writingDirection: 'ltr'})}>{rtl ? '›' : '‹'}</Text>
    </IconButton>
    <Text accessibilityRole="header" style={t(19, 700)}>{title}</Text>
  </View>;
}

const arc = (start, end) => {
  const point = fraction => {
    const angle = fraction * Math.PI;
    return [150 - 130 * Math.cos(angle), 150 - 130 * Math.sin(angle)].join(' ');
  };
  return 'M ' + point(start) + ' A 130 130 0 0 1 ' + point(end);
};

export default function LeaveDetails({session, onBack}) {
  const {c, mode} = useTheme();
  const styles = useStyles();
  const earnedColor = mode === 'light' ? c.mint : '#7bd6a2';
  const openingColor = mode === 'light' ? '#48619a' : '#91a9fa';
  const {label, language} = useLanguage();
  const {type: t, row} = useLayout();
  const [filter, setFilter] = React.useState('all');
  const balance = session.leaveBalance;
  const formatter = new Intl.NumberFormat(language, {maximumFractionDigits: 2, numberingSystem: 'latn'});
  const number = value => Number.isFinite(value) ? formatter.format(value) : '—';
  const available = availableLeave(balance);
  const showPriorLeave = filter !== 'current' && Number.isFinite(session.priorDocumentedLeaveDays) && session.priorDocumentedLeaveDays > 0;
  const maximum = (balance?.entitlement ?? 0) + (balance?.opening ?? 0);
  const earned = maximum > 0 ? Math.max(0, Math.min(1, (balance?.current ?? 0) / maximum)) : 0;
  const opening = maximum > 0 ? Math.max(0, Math.min(1 - earned, (balance?.opening ?? 0) / maximum)) : 0;
  const title = label('الإجازات', 'Leave');
  const filters = [
    ['all', label('الكل', 'All')],
    ['current', label('الإجازات المجدولة والحالية', 'Scheduled and current')],
    ['previous', label('السابقة', 'Previous')],
  ];
  const details = [
    [label('الاستحقاق السنوي حسب العقد', 'Annual entitlement under the contract'), Number.isFinite(balance?.entitlement) ?
      label(number(balance.entitlement) + ' يومًا', number(balance.entitlement) + ' days') : '—'],
    [label('المكتسب في السنة التعاقدية حتى اليوم', 'Earned this contractual year to date'), number(balance?.current), earnedColor],
    [label('الرصيد الافتتاحي للسنة', 'Year opening balance'), number(balance?.opening), openingColor],
    [label('تاريخ انتهاء الرصيد الافتتاحي', 'Opening balance expiry date'), dateText(balance?.openingExpires) || '—'],
    [label('الرصيد المستحق حتى اليوم', 'Accrued balance to date'), number(balance?.accrued)],
    [label('المتاح للاستخدام', 'Available to use'), number(available)],
  ];
  const leaves = (session.ownLeaveRequests ?? (session.ownRequests ?? []).filter(item => /leave/i.test(item.type)))
    .filter(item => item.status === 'Approved' && (filter === 'all' || ((item.end ?? item.date) >= session.today) === (filter === 'current')))
    .sort((a, b) => filter === 'current' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));

  return <View>
    <AccountPageHeader title={title} onBack={onBack}/>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={t(19, 700)}>{title}</Text>
      <View accessibilityRole="tablist" style={[styles.filters, row]}>
        {filters.map(([key, caption]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{selected: key === filter}}
          onPress={() => setFilter(key)} style={[styles.filter, key === filter && styles.selected]}>
          <Text style={t(12, 500, key === filter ? c.onAccent : c.muted, {textAlign: 'center'})}>{caption}</Text>
        </Pressable>)}
      </View>
      {filter === 'all' && <>
        <Text accessibilityRole="header" style={t(16, 700)}>{label('تفاصيل الإجازة السنوية', 'Annual leave details')}</Text>
        <View style={styles.gauge}>
          <Svg width="100%" height="100%" viewBox="0 0 300 165">
            <Path d={arc(0, 1)} stroke={c.line} strokeWidth={18} strokeLinecap="round" fill="none"/>
            {earned > 0 && <Path d={arc(0, earned)} stroke={earnedColor} strokeWidth={18} strokeLinecap="round" fill="none"/>}
            {opening > 0 && <Path d={arc(earned, earned + opening)} stroke={openingColor} strokeWidth={18} strokeLinecap="round" fill="none"/>}
          </Svg>
          <View style={styles.gaugeValue}>
            <Text style={t(30, 700, c.text, {textAlign: 'center', writingDirection: 'ltr'})}>{number(available)}</Text>
            <Text style={t(13, 400, c.muted, {textAlign: 'center'})}>{label('المتاح للاستخدام', 'Available to use')}</Text>
          </View>
        </View>
        {details.map(([caption, value, color]) => <View key={caption} style={[styles.detail, row]}>
          {color && <View style={[styles.dot, {backgroundColor: color}]}/>}
          <Text style={[t(14, 400, c.muted), {flex: 1}]}>{caption}</Text>
          <Text style={t(14, 500, c.text, {writingDirection: 'ltr'})}>{value}</Text>
        </View>)}
        <Text style={t(14, 400, c.muted)}>{label('يُحسب المتاح من الاستحقاق منذ التعيين بعد خصم الإجازات المستخدمة وإضافة صافي التعديلات اليدوية. إذا تمت تسوية الرصيد، يظهر عدد الأيام المعتمد في التسوية.',
          'Available leave is the entitlement earned since hire, less leave used, plus net manual adjustments. A settled balance shows the approved number of days.')}</Text>
      </>}
      {leaves.map(item => {
        const end = item.end ?? item.date;
        const status = item.date > session.today ? label('مستقبلية', 'Upcoming') : end < session.today ? label('السابقة', 'Previous') : label('حالية', 'Current');
        return <View key={item.id} style={styles.leave}>
          <View style={[styles.detail, row]}>
            <Text style={[t(14, 700), {flex: 1}]}>{requestLabel(item.type, language)}</Text>
            <Text style={t(12, 500, c.mint)}>{status}</Text>
          </View>
          <Text style={t(13, 400, c.muted)}>{dateText(item.date) + (end !== item.date ? ' — ' + dateText(end) : '')}</Text>
          {Number.isFinite(item.days) && <Text style={t(13, 400, c.muted)}>{label('عدد الأيام', 'Days') + ' · ' + number(item.days)}</Text>}
          {Number.isFinite(item.deductedDays) && <Text style={t(13, 400, c.muted)}>{label('الرصيد المستقطع', 'Days deducted') + ' · ' + number(item.deductedDays)}</Text>}
        </View>;
      })}
      {showPriorLeave &&
        <View style={styles.leave}>
          <Text style={t(14, 700)}>{label('إجازة موثقة سابقاً', 'Previously documented leave')}</Text>
          <Text style={t(13, 400, c.muted)}>{label('عدد الأيام', 'Days') + ' · ' + number(session.priorDocumentedLeaveDays)}</Text>
        </View>}
      {filter !== 'all' && !leaves.length && !showPriorLeave &&
        <Text style={t(14, 400, c.muted)}>{label('لا توجد إجازات في هذه القائمة.', 'No leave in this list.')}</Text>}
    </View>
  </View>;
}

const useStyles = createThemedStyles(c => ({
  header: {alignItems: 'center', gap: 12, paddingBottom: 12, marginBottom: 16, borderBottomWidth: 1, borderColor: c.line},
  card: {padding: 20, borderWidth: 1, borderColor: c.line, borderRadius: 14, backgroundColor: c.panel},
  filters: {gap: 8, marginTop: 18, marginBottom: 18},
  filter: {flex: 1, minHeight: 52, padding: 5, borderWidth: 1, borderColor: c.line, borderRadius: 9, justifyContent: 'center'},
  selected: {backgroundColor: c.mint},
  gauge: {width: '100%', aspectRatio: 300 / 165, marginTop: 22, marginBottom: 20},
  gaugeValue: {...StyleSheet.absoluteFill, justifyContent: 'flex-end', paddingBottom: '9%', alignItems: 'center'},
  detail: {alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.line},
  dot: {width: 9, height: 9, borderRadius: 3},
  leave: {marginTop: 12, paddingBottom: 8, gap: 4},
}));
