import React, { createContext, useContext, useEffect, useState } from 'react';

export type AppTheme = 'mineral' | 'slate';

interface ThemeContextValue {
  theme: AppTheme;
  toggleTheme: () => void;
  setTheme: (t: AppTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'mineral',
  toggleTheme: () => {},
  setTheme: () => {},
});

const KEY = 'tzx_mineral_theme';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(KEY) : null;
    return saved === 'slate' ? 'slate' : 'mineral';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(KEY, theme);
  }, [theme]);

  const setTheme = (t: AppTheme) => setThemeState(t);
  const toggleTheme = () => setThemeState((p) => (p === 'mineral' ? 'slate' : 'mineral'));

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
