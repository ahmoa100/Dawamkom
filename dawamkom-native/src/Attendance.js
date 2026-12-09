import React from 'react';
import {useLanguage} from './language';
import {permissionPunch, personalAttendanceCard, personalDepartureExcused, teamMatchesStatus, teamPeople, teamShiftBlocks, teamStatusFilters} from './attendance-model.mjs';
import {requestLabel} from './labels';
import {ActivityIndicator, Alert, Animated, Pressable, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createThemedStyles, useLayout, useTheme} from './theme';
import {Gradient} from './ui';
import {Icon} from './icons';
import {DateField, Select} from './fields';
import {clock, dateText, monthLabel, recordedDuration, weekdays} from './format';
import {shareAttendanceCards} from './native-share';
import {useAttendanceCapture} from './AttendanceCaptureHost';

// The الحضور tab in manager-preview mode: أنا (own calendar) / فريقي (team cards), measured at 375 px.
const SCOPE_KEY = 'dawamkom-attendance-scope';

// CSS color-mix(in srgb, a p%, b)
function mix(a, p, b) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v * p + y[i] * (1 - p)).toString(16).padStart(2, '0')).join('');
}
const glow = {complete: '#25cb83', issue: '#ed5265', missing: '#e3ab48'};
const attendanceLabels = translate => ({
  complete: translate('حضور مكتمل', 'Attendance complete', '考勤完整'),
  issue: translate('بصمة ناقصة أو غياب', 'Missing punch or absence', '缺卡或缺勤'),
  missing: translate('بصمة ناقصة', 'Missing punch', '缺卡'),
  off: translate('لا يلزم الحضور', 'No attendance required', '无需出勤'),
  pending: translate('الفترة لم تكتمل بعد', 'Shift still in progress', '班次尚未结束'),
});
const shiftTime = (day, hm) => Date.parse(day + 'T' + hm + ':00+03:00');
const toMinutes = hm => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const periodDuration = p => p.flexible ? p.duration : (toMinutes(p.end) - toMinutes(p.start) + 1440) % 1440;
const addMonth = (month, delta) => { const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + delta, 1)); return d.toISOString().slice(0, 7); };
const addDay = (day, delta) => new Date(Date.parse(day + 'T12:00:00Z') + delta * 86400000).toISOString().slice(0, 10);
const indic = value => String(value).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const teamDuration = (minutes, language) => {
  const m = Math.max(0, Math.round(minutes || 0)), h = Math.floor(m / 60), rest = m % 60;
  return language === 'ar' ? indic(h) + ' س ' + indic(rest) + ' د' :
    language === 'zh-CN' ? h + ' 小时 ' + rest + ' 分钟' : h + ' h ' + rest + ' min';
};
const formatPunch = (punch,{name,missing,permissionMissed},translate,language,timeFormat) => {
  const permission = translate('استئذان','Permission','已获准');
  const withPermission = punch?.arrivalWithPermission || punch?.departureWithPermission;
  const excusedWithoutPunch = !punch && permissionMissed;
  return [withPermission || excusedWithoutPunch ? permission : name,
    punch ? clock(Date.parse(punch.time),timeFormat,language) : excusedWithoutPunch ? '—' : missing];
};

export default function Attendance({session, api, onCorrection, scrollY, onShareAction, onOwnHeight}) {
  const {c} = useTheme();
  const st = useStyles();
  const {label: translate, language} = useLanguage();
  const {type: t, row} = useLayout();
  const [top, setTop] = React.useState(0);
  const manager = Boolean(session.canReviewTeam);
  const [scope, setScope] = React.useState(manager ? 'team' : 'own');
  React.useEffect(() => {
    if (!manager) return;
    AsyncStorage.getItem(SCOPE_KEY).then(v => { if (v === 'own' || v === 'team') setScope(v); }).catch(() => {});
  }, [manager]);
  const choose = value => { setScope(value); AsyncStorage.setItem(SCOPE_KEY, value).catch(() => {}); };
  const own = !manager || scope === 'own';
  React.useLayoutEffect(() => {
    if (own) return () => onOwnHeight?.(null);
  }, [own, onOwnHeight]);
  return <View key={own ? 'own' : 'team'} onLayout={({nativeEvent: {layout}}) => {
    setTop(layout.y);
    if (own) onOwnHeight?.(layout.height);
  }}>
    <View style={[st.heading, row]}>
      <Text accessibilityRole="header" style={t(19, 700, c.text, {lineHeight: 28})}>{translate("الحضور", "Attendance", "考勤")}</Text>
      {manager && <View style={[st.tabs, row]} accessibilityRole="tablist">
        {[['own', translate("أنا", "Me", "我的考勤")], ['team', translate("فريقي", "My team", "我的团队")]].map(([key, label]) => {
          const on = scope === key;
          return <Pressable key={key} accessibilityRole="tab" accessibilityState={{selected: on}} onPress={() => choose(key)}
            style={({pressed}) => [st.tab, on && st.tabOn, pressed && {opacity: 0.85}]}>
            {!on && <Gradient from="rgba(255,255,255,0.08)" to="rgba(255,255,255,0.02)" angle={165} radius={9} style={StyleSheet.absoluteFill}/>}
            <Text style={t(16, 650, on ? c.onAccent : c.text, {textAlign: 'center', lineHeight: 24})}>{label}</Text>
          </Pressable>;
        })}
      </View>}
    </View>
    {own ? <Own session={session} api={api} onCorrection={onCorrection}/> : <Team session={session} api={api} scrollY={scrollY} top={top} onShareAction={onShareAction}/>}
  </View>;
}

function Own({session, api, onCorrection}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const light = mode === 'light';
  const {label: translate, language} = useLanguage();
  const {type: t, row} = useLayout();
  const {width, fontScale} = useWindowDimensions();
  const compactWeekdays = language === 'ar' && (width < 350 || fontScale > 1.2);
  const today = session.today;
  const [month, setMonth] = React.useState(today.slice(0, 7));
  const [days, setDays] = React.useState(null);
  const [error, setError] = React.useState('');
  const [selected, setSelected] = React.useState(today);
  React.useEffect(() => { setDays(null); }, [month, session.staffId]);
  React.useEffect(() => {
    let live = true;
    setError('');
    api('calendar?month=' + month).then(result => {
      if (!live) return;
      if (result.ok === false || !Array.isArray(result.days)) throw Error();
      setDays(result.days);
    }).catch(() => { if (live) { setDays(null); setError(true); } });
    return () => { live = false; };
  }, [month, session.staffId, session.serverNow, session.offlineSnapshot]);
  const go = delta => { const next = addMonth(month, delta); setMonth(next); setSelected(next === today.slice(0, 7) ? today : next + '-01'); };
  const first = new Date(month + '-01T12:00:00Z').getUTCDay();
  const count = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
  const weekCount = Math.ceil((first + count) / 7);
  const weekdayLabels = language === 'ar' ? weekdays : weekdays.map((_, i) =>
    new Intl.DateTimeFormat(language, {weekday: 'short', timeZone: 'UTC'}).format(new Date(Date.UTC(2026, 10, 22 + i))));
  const byDate = new Map((days ?? []).map(d => [d.date, d]));
  const day = byDate.get(selected);
  return <View>
    <View style={[st.calHeader, row]}>
      <MonthButton label={language === 'ar' ? '›' : '‹'} a11y={translate("الشهر السابق", "Previous month", "上个月")} onPress={() => go(-1)}/>
      <Text style={t(16, 700, c.text, {textAlign: 'center'})}>{language === 'ar' ? monthLabel(month) : new Intl.DateTimeFormat(language, {month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(month + '-01T00:00:00Z'))}</Text>
      <MonthButton label={language === 'ar' ? '‹' : '›'} a11y={translate("الشهر التالي", "Next month", "下个月")} onPress={() => go(1)}/>
    </View>
    <View style={st.calendar}>
      <View style={[row, st.calendarRow]}>
        {weekdayLabels.map(w => (
          <Text key={w} accessibilityLabel={w} numberOfLines={1} adjustsFontSizeToFit
            style={[st.calendarColumn, t(12.5, 400, c.muted, {textAlign: 'center', lineHeight: 20})]}>
            {compactWeekdays ? w.slice(2) : w}
          </Text>
        ))}
      </View>
      {Array.from({length: weekCount}, (_, week) => (
        <View key={week} style={[row, st.calendarRow]}>
          {Array.from({length: 7}, (_, column) => {
            const number = week * 7 + column - first + 1;
            if (number < 1 || number > count) return <View key={column} style={st.calendarColumn}/>;
            const date = month + '-' + String(number).padStart(2, '0');
            const d = byDate.get(date);
            const status = d?.missingPunchKinds?.length && d.status !== 'complete' ? 'missing' : d?.status;
            const g = glow[status] ?? '#8ca8b6';
            const on = date === selected;
            return <Pressable key={date} accessibilityRole="button" accessibilityState={{selected: on}} accessibilityLabel={dateText(date)}
              onPress={() => setSelected(date)} style={[st.calendarColumn, st.dayWrap]}>
              <Gradient from={light ? mix(g, 0.19, c.panel) : mix(g, 0.38, '#172c34')} to={light ? c.panel : '#20313c'} angle={0} radius={11}
                style={[st.day, {borderColor: light ? mix(g, 0.36, c.line) : mix(g, 0.6, '#31454e')}]}>
                <Gradient from="rgba(255,255,255,0.094)" to="rgba(255,255,255,0)" angle={165} radius={10} style={StyleSheet.absoluteFill}/>
                <Text numberOfLines={1} adjustsFontSizeToFit style={t(16, 500, light ? c.text : '#f5fcfa', {lineHeight: 22, textAlign: 'center'})}>{number}</Text>
                {status === 'missing' && <View style={st.flag}><Text allowFontScaling={false} style={st.flagText}>!</Text></View>}
              </Gradient>
              {on && <View pointerEvents="none" style={st.dayOn}/>}
            </Pressable>;
          })}
        </View>
      ))}
    </View>
    {!days && !error && <ActivityIndicator color={c.mint} style={{marginTop: 20}}/>}
    {error ? <Text style={[t(14, 400, light ? c.danger : '#ffb4ad'), {marginTop: 16}]}>{translate("تعذّر تحميل التقويم.", "Could not load the calendar.", "无法加载日历。")}</Text> : null}
    {day && <DaySummary day={day} today={today} timeFormat={session.timeFormat}
      canCorrect={day.date <= today && (session.attendanceTypes ?? []).includes('Missed punch')} onCorrection={onCorrection}/>}
  </View>;
}

function MonthButton({label, a11y, onPress}) {
  const {c} = useTheme();
  const st = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={({pressed}) => [st.monthButton, pressed && {opacity: 0.8}]}>
    <Text style={{fontSize: 25, lineHeight: 30, color: c.text, textAlign: 'center'}}>{label}</Text>
  </Pressable>;
}

function DaySummary({day, today, timeFormat, canCorrect, onCorrection}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {label: translate, language} = useLanguage();
  const {type: t, row} = useLayout();
  const punches = day.punches ?? [];
  const ins = punches.filter(p => p.kind === 'in'), outs = punches.filter(p => p.kind === 'out');
  const holiday = Array.isArray(day.officialHoliday) ? day.officialHoliday[0] : day.officialHoliday;
  const periods = day.periods ?? [];
  const calendarIsFuture=day.date>today;
  const card=holiday||calendarIsFuture?null:personalAttendanceCard(day);
  const permission = translate('استئذان', 'Permission', '已获准');
  const label=holiday?.name??(typeof holiday==='string'?holiday:null)??(calendarIsFuture?
    translate('مستقبلية','Future date','未来日期'):card?attendanceCardLabel(card,translate,language):attendanceLabels(translate)[day.status]??'');
  const {tint,pillBg,pillFg}=attendanceCardAppearance(card?.status,c,mode);
  const required = periods.reduce((sum, p) => sum + periodDuration(p), 0);
  const worked = day.workedMinutes ?? 0;
  const timed = ins.length > 0 && outs.length > 0;
  const showDiff = required > 0 && day.date <= today && day.status !== 'pending' && day.status !== 'off' && !(day.attendedWithPermission && !timed);
  const diff = worked - required;
  const missing=translate('لا يوجد سجل','No record','暂无记录');
  const arrivalExcused=periods.some(period=>period.arrivalExcused || period.duringWorkExcused) ||
    day.teamCard?.rows?.some(punch=>punch.arrivalExcused || punch.duringWorkExcused);
  const tiles = [
    formatPunch(permissionPunch(day,ins[0]),{name:translate('أول حضور','First clock-in','首次上班打卡'),missing,
      permissionMissed:arrivalExcused},translate,language,timeFormat),
    formatPunch(permissionPunch(day,outs.at(-1)),{name:translate('آخر انصراف','Last clock-out','最后下班打卡'),missing,
      permissionMissed:personalDepartureExcused(day)},translate,language,timeFormat),
    [translate("مدة العمل", "Time worked", "工作时长"), timed ? recordedDuration(worked, language) : '—'],
    [translate("الفرق", "Difference", "差额"), showDiff ? (diff < 0 ? '−' : '') + recordedDuration(Math.abs(diff), language) : '—', showDiff && diff < 0],
  ];
  return <View style={[st.summary,tint]}>
    <View style={[st.summaryHead, row]}>
      <Text accessibilityRole="header" style={t(15, 700)}>{translate("ملخص ", "Summary ", "摘要 ") + dateText(day.date)}</Text>
      {label ? <View style={[st.badge, {backgroundColor:pillBg}]}><Text style={t(12, 650, pillFg, {lineHeight: 18, textAlign: 'center'})}>{label}</Text></View> : null}
    </View>
    {periods.map((p, i) => <React.Fragment key={i}>
      <View style={[st.shift, row]}>
        <Text style={t(13, 700, c.text, {lineHeight: 19.5})}>{p.name}</Text>
        <Text style={[t(13, 400, c.text, {lineHeight: 19.5, textAlign: 'center'}), st.shiftTime]}>{clock(shiftTime(day.date, p.start), timeFormat, language) + ' — ' + clock(shiftTime(day.date, p.end), timeFormat, language)}</Text>
        <Text style={t(10.8, 400, p.missedArrival ? c.danger : c.muted, {lineHeight: 16})}>{p.missedArrival ?
          statusNames(translate).absent : recordedDuration(periodDuration(p), language)}</Text>
      </View>
      {periods.length > 1 && (p.arrivalExcused || p.arrivalWithPermissionTime || p.departureWithPermissionTime || p.departureExcused) &&
      <View style={[st.tiles, row]}>
        {(p.arrivalExcused || p.arrivalWithPermissionTime) &&
        <View style={[st.tile, row]}>
          <Text style={t(12, 400, c.muted)}>{permission}</Text>
          <Text style={t(12, 700, c.text)}>{p.arrivalWithPermissionTime ?
            clock(Date.parse(p.arrivalWithPermissionTime),timeFormat,language) : '—'}</Text>
        </View>}
        {(p.arrivalExcused || p.departureWithPermissionTime || p.departureExcused) &&
        <View style={[st.tile, row]}>
          <Text style={t(12, 400, c.muted)}>{p.departureWithPermissionTime || p.departureExcused ? permission :
            translate('انصراف','Clock-out','下班')}</Text>
          <Text style={t(12, 700, c.text)}>{p.departureExcused && !p.departureWithPermissionTime ? '—' :
            clock(Date.parse(p.departureWithPermissionTime ?? p.checkoutTime),timeFormat,language)}</Text>
        </View>}
      </View>}
    </React.Fragment>)}
    <View style={[st.tiles, row]}>
      {tiles.map(([name, value, deficit], index) => <View key={index} style={[st.tile, row]}>
        <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{name}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={t(12, 700, deficit ? (mode === 'light' ? c.danger : 'rgb(239,120,131)') : c.text, {lineHeight: 18,flexShrink:1})}>{value}</Text>
      </View>)}
    </View>
    {canCorrect && <Pressable accessibilityRole="button" onPress={() => onCorrection(day.date)} style={({pressed}) => [st.correction, row, pressed && {opacity: 0.8}]}>
      <Icon name="cardCorrection" size={23} color={c.mint}/>
      <Text style={t(12, 400, c.mint, {lineHeight: 18})}>{translate("توجد مشكلة؟ قدّم طلب تصحيح", "Something wrong? Request a correction", "有问题？申请更正")}</Text>
    </Pressable>}
  </View>;
}

// Team view: date toolbar, branch, status chips and one card per person.
const tones = {present: '#71c998', late: '#e6af51', incomplete: '#e48e67', absent: '#e17279'};
const pills = {present: ['rgb(36,72,56)', 'rgb(166,230,191)'], absent: ['rgb(84,46,40)', 'rgb(255,192,171)'],
  incomplete: ['rgb(99,63,50)', 'rgb(255,208,180)'], late: ['rgb(80,59,31)', 'rgb(255,210,147)']};
const lightPills = {present: ['#DEF1E6', '#155F44'], absent: ['#F5E3E4', '#833D46'],
  incomplete: ['#F9E9DF', '#87462A'], late: ['#FFF0D2', '#784808']};
const statusNames = translate => ({
  present: translate('حاضر', 'Present', '出勤'), late: translate('متأخر', 'Late', '迟到'),
  incomplete: translate('غير مكتمل', 'Incomplete', '未完成'), absent: translate('غياب', 'Absent', '缺勤'),
  permission: translate('استئذان معتمد', 'Approved attendance permission', '已批准的考勤许可'),
  awaitingArrival: translate('لم يسجل بعد', 'No clock-in yet', '尚未打卡'),
  notStarted: translate('لم يبدأ الدوام', 'Shift not started', '班次尚未开始'),
});

function Team({session, api, scrollY, top, onShareAction}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {label: translate, language} = useLanguage();
  const {type: t, row} = useLayout();
  const [teamY, setTeamY] = React.useState(0);
  const cardWidth = React.useRef(0);
  const [chipsY, setChipsY] = React.useState(0);
  const today = session.today;
  const [date, setDate] = React.useState(today);
  const [branch, setBranch] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => { setData(null); }, [date, session.staffId]);
  React.useEffect(() => {
    let live = true;
    setError('');
    api('team-attendance?date=' + encodeURIComponent(date)).then(result => {
      if (!live) return;
      if (result.ok === false) throw Error();
      setData(result);
    }).catch(() => { if (live) { setData(null); setError(true); } });
    return () => { live = false; };
  }, [date, session.staffId, session.serverNow, session.offlineSnapshot]);
  const people = React.useMemo(() => teamPeople(data, branch, language), [data, branch, language]);
  const {primary, optional} = React.useMemo(() => teamStatusFilters(people), [people]);
  const visibleFilter = [...primary, ...optional].some(({key}) => key === filter) ? filter : 'all';
  React.useEffect(() => {
    if (data && filter !== visibleFilter) setFilter(visibleFilter);
  }, [data, filter, visibleFilter]);
  const shown = React.useMemo(() => people.filter(person => teamMatchesStatus(person, visibleFilter)), [people, visibleFilter]);
  const filterLabels = {...statusNames(translate), all: translate('الكل', 'All', '全部'),
    leave: translate('الإجازات', 'Leave', '休假'), excused: translate('حاضر باستئذان', 'Present with permission', '获准提前离岗')};
  const chip = ({key, count}, optionalChip = false) => {
    const on = visibleFilter === key;
    const label = filterLabels[key];
    return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected: on}} onPress={() => setFilter(key)}
      style={({pressed}) => [st.chip, optionalChip && st.optionalChip, on && st.tabOn, pressed && {opacity: 0.85}]}>
      <Text numberOfLines={1} style={t(12, 650, on ? c.onAccent : c.text, {textAlign: 'center', lineHeight: 18})}>{data ? label + ' ' + count : label}</Text>
    </Pressable>;
  };
  const branches = data?.branches ?? [];
  // The status chips stay pinned under the top bar while the cards scroll, as on the live page.
  const pinAt = top + teamY + chipsY - 8;
  const pin = scrollY && pinAt > 0 ? {transform: [{translateY: scrollY.interpolate({inputRange: [pinAt, pinAt + 1], outputRange: [0, 1], extrapolateLeft: 'clamp'})}]} : null;
  const dateLabel = translate("تاريخ الحضور", "Attendance date", "考勤日期");
  return <View onLayout={({nativeEvent: {layout}}) => { cardWidth.current = layout.width; setTeamY(layout.y); }}>
    <View style={[st.datebar, row]}>
      <StepButton label={translate("السابق", "Previous", "上一天")} onPress={() => setDate(addDay(date, -1))}/>
      <View style={st.dateField}>
        <DateField value={date} max={today} label={dateLabel} onChange={setDate}/>
      </View>
      <StepButton label={translate("التالي", "Next", "下一天")} disabled={date >= today} onPress={() => setDate(addDay(date, 1))}/>
    </View>
    {branches.length > 1 && <View style={{marginTop: 12}}>
      <Select label={translate("الفرع", "Branch", "分支")} value={branch} placeholder={translate("كل الفروع", "All branches", "所有分支")} options={branches.map(b => ({value: b.id, label: b.name}))} onChange={setBranch}/>
    </View>}
    <Animated.View onLayout={e => setChipsY(e.nativeEvent.layout.y)} style={[st.chips, pin]}>
      <View style={[st.chipRow, row]}>{primary.map(item => chip(item))}</View>
      {optional.length > 0 && <View style={[st.chipRow, st.optionalChipRow, row]}>
        {optional.map(item => chip(item, true))}
      </View>}
    </Animated.View>
    {!data && !error && <ActivityIndicator color={c.mint} style={{marginTop: 20}}/>}
    {error ? <Text style={[t(14, 400, mode === 'light' ? c.danger : '#ffb4ad'), {marginTop: 12}]}>{translate("تعذّر تحميل الحضور لهذا اليوم.", "Could not load attendance for this day.", "无法加载当天的考勤。")}</Text> : null}
    {data && !shown.length && <Text style={[t(13, 400, c.muted), {paddingVertical: 12}]}>{translate("لا توجد سجلات بهذا الاختيار.", "No records match these filters.", "没有符合筛选条件的记录。")}</Text>}
    {shown.length > 0 && <SelectableTeamCards key={JSON.stringify([session.staffId, date, branch, visibleFilter])}
      people={shown} worked={data.workedMinutesByStaff} workedByShift={data.workedMinutesByShift} timeFormat={session.timeFormat} onShareAction={onShareAction} cardWidth={cardWidth}/>}
  </View>;
}

function SelectableTeamCards({people, worked, workedByShift, timeFormat, onShareAction, cardWidth}) {
  const st = useStyles();
  const {label: translate} = useLanguage();
  const [selected, setSelected] = React.useState(() => new Set());
  const [busy, setBusy] = React.useState(false);
  const sharing = React.useRef(null);
  const capture = useAttendanceCapture();
  React.useEffect(() => () => sharing.current?.abort(), []);
  const errorTitle = translate('تعذّرت مشاركة البطاقات', 'Could not share cards', '无法分享卡片');
  const shareLabel = translate('مشاركة بطاقات الحضور المحددة', 'Share selected attendance cards', '分享所选考勤卡片');
  const selectHint = translate('اضغط مطولاً للتحديد', 'Touch and hold to select', '长按以选择');

  const toggle = id => {
    if (sharing.current) return;
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const renderCard = React.useCallback(person => <TeamCard person={person} worked={worked?.[person.id]}
    workedByShift={workedByShift && (workedByShift[person.id] ?? {})} timeFormat={timeFormat}/>, [worked, workedByShift, timeFormat]);
  const share = React.useCallback(async () => {
    if (!selected.size || sharing.current) return;
    const controller = new AbortController();
    sharing.current = controller;
    setBusy(true);
    try {
      const byId = new Map(people.map(person => [person.id, person]));
      const cards = [...selected].map(id => {
        const person = byId.get(id);
        if (!person) throw Error('Card is no longer available');
        return renderCard(person);
      });
      const shared = await shareAttendanceCards(cards, card => capture(card, cardWidth.current, controller.signal), controller.signal);
      if (shared && !controller.signal.aborted) setSelected(new Set());
    } catch {
      if (!controller.signal.aborted) Alert.alert(errorTitle);
    } finally {
      sharing.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [selected, people, renderCard, capture, cardWidth, errorTitle]);
  React.useLayoutEffect(() => {
    if (!selected.size) return;
    onShareAction({onPress: share, busy, label: shareLabel});
    return () => onShareAction(null);
  }, [onShareAction, share, busy, shareLabel, selected.size]);

  return people.map(person => {
    const active = selected.has(person.id);
    return <Pressable key={person.id} style={[st.cardSpace, active && st.cardSelected]} accessibilityRole="button"
      accessibilityState={{selected: active}} accessibilityHint={selected.size ? undefined : selectHint}
      accessibilityActions={[{name: 'longpress', label: selectHint}]}
      onAccessibilityAction={({nativeEvent}) => { if (nativeEvent.actionName === 'longpress') toggle(person.id); }}
      delayLongPress={250} onLongPress={() => toggle(person.id)} onPress={() => { if (selected.size) toggle(person.id); }}>
      {renderCard(person)}
    </Pressable>;
  });
}

function StepButton({label, onPress, disabled}) {
  const {c} = useTheme();
  const {type: t} = useLayout();
  const st = useStyles();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed}) => [st.step, (pressed || disabled) && {opacity: disabled ? 0.5 : 0.8}]}>
    <Text style={t(12, 650, c.text, {textAlign: 'center', lineHeight: 18})}>{label}</Text>
  </Pressable>;
}

function attendanceCardAppearance(status,c,mode){
  const tone=status==='permission'?'present':status;
  const shade=tones[tone];
  const [pillBg,pillFg]=(mode==='light'?lightPills:pills)[tone]??[c.inset,c.muted];
  const tint=shade?{backgroundColor:mix(shade,.13,c.panel),borderColor:mix(shade,.36,c.line)}:null;
  return {tint,pillBg,pillFg};
}

function attendanceCardLabel(person,translate,language){
  if(person.status==='leave')return attendanceLeaveLabel(person,language)||translate('إجازة معتمدة','Approved leave','已批准休假');
  if(person.completedWithArrivalPermission)return translate('مكتمل','Complete','已完成');
  if(person.withPermission)return translate('حاضر باستئذان','Present with permission','获准提前离岗');
  const statuses=person.rows.map(row=>row.shiftStatus).filter(Boolean);
  if(person.status==='present'&&statuses.length&&statuses.every(status=>status==='complete'))return translate('مكتمل','Complete','已完成');
  return statusNames(translate)[person.status];
}

const attendanceLeaveLabel=(person,language)=>person.leaveTypes.map(type=>requestLabel(type,language)).join(language==='ar'?'، ':language==='zh-CN'?'、':', ');

function TeamCard({person, worked, workedByShift, timeFormat}) {
  const {c, mode} = useTheme();
  const st = useStyles();
  const {label: translate, language} = useLanguage();
  const {type: t, row} = useLayout();
  const {tint,pillBg,pillFg}=attendanceCardAppearance(person.status,c,mode);
  const blocks=teamShiftBlocks(person.rows,workedByShift);
  const multi=blocks.length>1;
  const leaveLabel=attendanceLeaveLabel(person,language);
  const pill=attendanceCardLabel(person,translate,language);
  const dayTotal = worked ?? blocks.reduce((sum, b) => sum + (b.minutes ?? 0), 0);
  const hours = b => b.head ? clock(b.head.scheduledStart, timeFormat, language) + ' - ' + clock(b.head.scheduledEnd, timeFormat, language) : null;
  const cell = (dt, dd, wide) => <View style={[st.dd, row, wide && st.ddWide, language==='en' && !wide && st.ddStacked]}>
    <Text numberOfLines={1} style={t(12, 400, c.muted, {lineHeight: 18})}>{dt}</Text>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[t(12, 700, c.text, {lineHeight: 18}), {flexShrink: 1}]}>{dd}</Text>
  </View>;
  return <View collapsable={false} style={[st.card,tint]}>
    <View style={[st.cardTop, row]}>
      <View style={st.initial}><Text style={t(15, 400, c.text, {textAlign: 'center', lineHeight: 22})}>{Array.from(person.name.trim())[0] ?? '•'}</Text></View>
      <View style={{flex: 1}}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={t(16, 700, c.text, {lineHeight: 24})}>{person.name}</Text>
        {!multi && hours(blocks[0] ?? {}) && <Text numberOfLines={1} style={t(12, 400, c.muted, {lineHeight: 18})}>{hours(blocks[0])}</Text>}
        {person.status !== 'leave' && Boolean(leaveLabel) && <Text style={t(12, 400, c.muted, {lineHeight: 18})}>{leaveLabel}</Text>}
      </View>
      <View style={[st.pill, {backgroundColor: pillBg}]}><Text style={t(12, 400, pillFg, {lineHeight: 18, textAlign: 'center'})}>{pill}</Text></View>
    </View>
    {blocks.map((b, i) => <View key={i} style={i ? st.shiftSplit : null}>
      {multi && <Text numberOfLines={1} style={[t(12, 400, c.muted, {lineHeight: 18}), {marginTop: i ? 12 : 8}]}>{[b.period, hours(b)].filter(Boolean).join(' · ')}</Text>}
      <View style={[st.dl, row]}>
        {cell(...formatPunch(b.first,{name:translate('حضور','Clock-in','上班'),missing:b.missedArrival ? statusNames(translate).absent : '–',
          permissionMissed:b.arrivalExcused},translate,language,timeFormat))}
        {cell(...formatPunch(b.last,{name:translate('انصراف','Clock-out','下班'),missing:'–',
          permissionMissed:b.departureExcused},translate,language,timeFormat))}
        {cell(translate("إجمالي", "Total", "合计"), multi ? (b.minutes != null ? teamDuration(b.minutes, language) : '–') : (b.first && dayTotal ? teamDuration(dayTotal, language) : '–'))}
      </View>
    </View>)}
    {multi && <View style={[st.dl, {direction: 'ltr', flexDirection: 'row'}]}>{cell(translate("إجمالي اليوم", "Daily total", "当日合计"), dayTotal ? teamDuration(dayTotal, language) : '–', true)}</View>}
  </View>;
}

const useStyles = createThemedStyles((c, mode) => ({
  heading: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginBottom: 12},
  tabs: {flexDirection: 'row-reverse', gap: 4},
  tab: {width: 88, height: 44, borderRadius: 10, borderWidth: 1, borderColor: c.line, backgroundColor: mode === 'light' ? c.panel : 'transparent', alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  tabOn: {backgroundColor: c.mint, borderColor: c.mint},
  calHeader: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8},
  monthButton: {width: 44, height: 44, borderRadius: 8, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, alignItems: 'center', justifyContent: 'center'},
  calendar: {rowGap: 5},
  calendarRow: {columnGap: 5},
  calendarColumn: {flex: 1, minWidth: 0},
  dayWrap: {minHeight: 44, borderRadius: 11},
  dayOn: {...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: mode === 'light' ? c.mint : 'rgb(175,242,220)', borderRadius: 11},
  day: {flex: 1, borderWidth: 1, paddingVertical: 6, alignItems: 'center', justifyContent: 'center'},
  flag: {position: 'absolute', top: 3, left: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: '#edbb60', alignItems: 'center', justifyContent: 'center'},
  flagText: {fontFamily: 'Tajawal_800ExtraBold', fontSize: 11, lineHeight: 14, color: '#34280e', textAlign: 'center'},
  summary: {marginTop: 20, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel},
  summaryHead: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8},
  badge: {borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3},
  shift: {flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-around', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 4},
  shiftTime: {borderLeftWidth: 1, borderRightWidth: 1, borderColor: c.line, paddingHorizontal: 8},
  tiles: {flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 4, marginTop: 4},
  tile: {width: '48%', flexGrow: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5, paddingHorizontal: 7, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel},
  correction: {flexDirection: 'row-reverse', alignItems: 'center', gap: 6, minHeight: 44, marginTop: 4},
  datebar: {alignItems: 'flex-end', gap: 8},
  dateField: {flex: 1},
  step: {width: 59, height: 44, borderRadius: 8, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, alignItems: 'center', justifyContent: 'center'},
  chips: {gap: 4, marginTop: 12, marginBottom: 2, paddingVertical: 8, marginHorizontal: -12, paddingHorizontal: 12, backgroundColor: c.page, zIndex: 10, elevation: 10},
  chipRow: {gap: 4},
  optionalChipRow: {flexWrap: 'wrap'},
  optionalChip: {flexGrow: 0, paddingHorizontal: 10},
  chip: {flexGrow: 1, height: 44, paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, alignItems: 'center', justifyContent: 'center'},
  cardSpace: {marginTop: 10},
  // Expand the pressable around the capture view so the border never shifts or appears in the shared card.
  cardSelected: {borderRadius: 17, borderWidth: 2, borderColor: c.mint, marginHorizontal: -2, marginTop: 8, marginBottom: -2},
  card: {padding: 12, borderRadius: 15, borderWidth: 1, backgroundColor: c.panel, borderColor: c.line},
  cardTop: {flexDirection: 'row-reverse', alignItems: 'center', gap: 10},
  initial: {width: 34, height: 34, borderRadius: 17, backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center'},
  pill: {borderRadius: 20, paddingVertical: 4, paddingHorizontal: 7},
  dl: {flexDirection: 'row-reverse', gap: 7, marginTop: 10},
  dd: {flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 4, backgroundColor: mode === 'light' ? '#F1F5F0' : c.page, borderRadius: 10, paddingVertical: 5, paddingHorizontal: 7},
  ddStacked: {flexDirection:'column',alignItems:'flex-start',justifyContent:'flex-start',gap:2},
  ddWide: {flexGrow: 0, flexShrink: 0, flexBasis: '45%', minWidth: 132},
  shiftSplit: {marginTop: 12, borderTopWidth: 1, borderTopColor: mode === 'light' ? c.line : 'rgba(120,160,170,0.25)'},
}));
