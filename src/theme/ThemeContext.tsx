import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyThemeColors, ThemeMode } from './colors';

const THEME_STORAGE_KEY = 'omnisaver-theme-mode';

interface ThemeContextValue {
  mode: ThemeMode;
  isLight: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  isLight: false,
  setMode: () => undefined,
  toggleMode: () => undefined,
});

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (cancelled) return;
        if (saved === 'light' || saved === 'dark') {
          applyThemeColors(saved);
          setModeState(saved);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    applyThemeColors(next);
    setModeState(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const toggleMode = useCallback(() => {
    setMode(mode === 'dark' ? 'light' : 'dark');
  }, [mode, setMode]);

  if (!ready) return null;

  return (
    <ThemeContext.Provider value={{ mode, isLight: mode === 'light', setMode, toggleMode }}>
      {/* No remount on theme change: setMode() first rebuilds every
          registered StyleSheet via applyThemeColors(), then this context
          update re-renders AppContent (a useTheme consumer) and its whole
          subtree in place. Tab, open modal and scroll state are preserved,
          so switching themes on the profile screen stays on that screen. */}
      {children}
    </ThemeContext.Provider>
  );
};
