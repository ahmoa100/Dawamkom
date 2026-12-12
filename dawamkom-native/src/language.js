import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const languages = ['ar', 'en'];
export const languageNames = {ar: 'العربية', en: 'English'};
const storageKey = 'dawamkom-native-language';
const Language = React.createContext(null);

export function LanguageProvider({children}) {
  const [language, setLanguage] = React.useState('ar');
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(saved => {
      if (!active) return;
      if (saved === 'zh-CN') {
        setLanguage('en');
        return AsyncStorage.setItem(storageKey, 'en');
      }
      if (languages.includes(saved)) setLanguage(saved);
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  const change = React.useCallback(async next => {
    if (!languages.includes(next)) return;
    setLanguage(next);
    await AsyncStorage.setItem(storageKey, next);
  }, []);
  const value = React.useMemo(() => ({
    language, rtl: language === 'ar', change,
    label: (arabic, english) => language === 'ar' ? arabic : english,
  }), [language, change]);
  return <Language.Provider value={value}>{ready ? children : null}</Language.Provider>;
}

export const useLanguage = () => React.useContext(Language);
