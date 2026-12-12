import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DesignProvider, THEME_STORAGE_KEY } from './DesignProvider';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('DesignProvider', () => {
  it('startet TeacherOS im dunklen Farbschema', () => {
    render(<DesignProvider><p>App</p></DesignProvider>);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('uebernimmt eine gespeicherte Wahl des Nutzers', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    render(<DesignProvider><p>App</p></DesignProvider>);
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
