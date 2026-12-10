import {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo} from 'react-native';

export function useCopyConfirmation(message) {
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  function confirmCopy(key) {
    clearTimeout(timer.current);
    setCopied(key);
    AccessibilityInfo.announceForAccessibility(message);
    timer.current = setTimeout(() => setCopied(null), 1800);
  }

  function clearCopy() {
    clearTimeout(timer.current);
    setCopied(null);
  }

  return {copied, confirmCopy, clearCopy};
}
