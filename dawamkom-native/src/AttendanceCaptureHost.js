import React from 'react';
import {StyleSheet, View} from 'react-native';
import {captureAttendancePng, releaseAttendancePng} from './native-share';
import {useTheme} from './theme';

const Capture = React.createContext(null);
export const useAttendanceCapture = () => React.useContext(Capture);

// Mount the same card outside the scrolling list. iOS can discard descendants
// of list rows that have scrolled out of the viewport between selection and export.
export function AttendanceCaptureHost({children}) {
  const [job, setJob] = React.useState(null);
  const active = React.useRef(null);
  const sequence = React.useRef(0);
  const {c} = useTheme();
  const capture = React.useCallback((card, width, signal) => new Promise((resolve, reject) => {
    if (signal.aborted || active.current || !(width > 0)) {
      reject(Error('Attendance capture unavailable'));
      return;
    }
    const abort = () => finish(Error('Attendance capture cancelled'));
    const timer = setTimeout(() => finish(Error('Attendance card did not lay out')), 12000);
    function finish(error, uri) {
      if (active.current !== next) {
        if (uri) releaseAttendancePng(uri);
        return;
      }
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      active.current = null;
      setJob(null);
      if (error) reject(error);
      else resolve(uri);
    }
    const next = {key: ++sequence.current, card, width, signal, finish, laidOut: () => clearTimeout(timer)};
    active.current = next;
    signal.addEventListener('abort', abort);
    setJob(next);
  }), []);
  React.useEffect(() => () => active.current?.finish(Error('Attendance screen closed')), []);
  return <Capture.Provider value={capture}>
    {children}
    {job && <View style={styles.overlay} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <CaptureSurface key={job.key} job={job} ink={c.text} muted={c.muted}/>
    </View>}
  </Capture.Provider>;
}

function CaptureSurface({job, ink, muted}) {
  const target = React.useRef(null);
  const started = React.useRef(false);
  const onLayout = async ({nativeEvent: {layout}}) => {
    if (started.current || !target.current || layout.width <= 0 || layout.height <= 0) return;
    started.current = true;
    job.laidOut();
    try {
      const uri = await captureAttendancePng(target.current, layout.width, [ink, muted], job.signal);
      job.finish(null, uri);
    } catch (error) {
      job.finish(error);
    }
  };
  return <View ref={target} collapsable={false} collapsableChildren={false} onLayout={onLayout}
    style={{width: job.width, maxWidth: '100%'}}>{job.card}</View>;
}

const styles = StyleSheet.create({
  overlay: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.32)', zIndex: 100, elevation: 20},
});
