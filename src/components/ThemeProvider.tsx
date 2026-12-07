'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from 'react';

import { HoverTooltipLayer } from '@/components/HoverTooltipLayer';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (next: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
  setTheme: () => {},
});

const listeners = new Set<() => void>();

function subscribeTheme(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === 'hudsnotes-theme') callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

function getThemeSnapshot(): ThemeMode {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function persistThemeCookie(next: ThemeMode) {
  try {
    document.cookie = `hudsnotes_theme=${next}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // Ignore cookie errors
  }
}

export function ThemeProvider({
  children,
  initialTheme = 'light',
}: {
  children: React.ReactNode;
  initialTheme?: ThemeMode;
}) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    () => initialTheme
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem('hudsnotes-theme');
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const target: ThemeMode =
        saved === 'dark' || saved === 'light'
          ? saved
          : initialTheme === 'dark'
            ? 'dark'
            : prefersDark
              ? 'dark'
              : 'light';
      if (document.documentElement.dataset.theme !== target) {
        document.documentElement.dataset.theme = target;
        listeners.forEach((fn) => fn());
      }
      persistThemeCookie(target);
    } catch {
      // Storage may be disabled in private mode
    }
  }, [initialTheme]);

  const setTheme = useCallback((next: ThemeMode) => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('hudsnotes-theme', next);
    } catch {
      // Storage may be disabled in private mode
    }
    persistThemeCookie(next);
    listeners.forEach((fn) => fn());
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(getThemeSnapshot() === 'light' ? 'dark' : 'light');
  }, [setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
      <HoverTooltipLayer />
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
