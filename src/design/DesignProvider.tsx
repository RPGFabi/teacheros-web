import type { ReactNode } from 'react';
import { ThemeProvider } from '@hoelzle/react-ui';

/** TeacherOS startet dunkel; eine spaetere Auswahl des Nutzers (ThemeSwitch) bleibt im Browser gespeichert. */
export const DEFAULT_THEME = 'dark' as const;
export const THEME_STORAGE_KEY = 'teacheros-theme';

export function DesignProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider defaultTheme={DEFAULT_THEME} storageKey={THEME_STORAGE_KEY}>
      {children}
    </ThemeProvider>
  );
}
