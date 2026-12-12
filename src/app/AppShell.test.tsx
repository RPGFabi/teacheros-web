import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from '@hoelzle/react-auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { Me } from '../account/AccountPage';
import { DesignProvider, THEME_STORAGE_KEY } from '../design/DesignProvider';
import { fakeClient } from '../test/fakeHttp';
import { allPortals, visiblePortals } from './routes';

const me = (permissions = ['teaching.view'], modules = ['core']): Me => ({
  account: { id: 'synthetic-account', status: 'active', mfa_required: false, person: { id: 'synthetic-person', first_name: 'Alex', last_name: 'Muster' } },
  permissions, modules, session: { used_mfa: true, expires_at: '2026-12-13T10:00:00Z' }
});
function setup(data = me(), initialPortal?: 'teacher' | 'admin' | 'inventory' | 'gradebook', onLogout = vi.fn()) {
  const api = fakeClient({ 'GET /api/me': { data } });
  const auth = fakeClient({ 'POST /refresh': { status: 401 } });
  const view = render(<DesignProvider><AuthProvider authClient={auth.client} apiClients={[]}><App apiClient={api.client} initialPortal={initialPortal} onLogout={onLogout} /></AuthProvider></DesignProvider>);
  return { ...api, ...view, onLogout };
}
afterEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme; });

describe('Rahmen, Profil und Navigation (#115)', () => {
  it('schließt das Profil mit Escape, Außenklick und beim Verlassen per Tab', async () => {
    setup();
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Profil' });
    await user.click(trigger);
    expect(screen.getByRole('region', { name: 'Profil und Einstellungen' })).toHaveTextContent('Alex Muster');
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    await user.click(screen.getByRole('heading', { name: 'Dashboard', level: 1 }));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    screen.getByRole('button', { name: 'Abmelden' }).focus();
    await user.tab();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('speichert Hell/Dunkel und bietet die echte Abmeldung an', async () => {
    const { onLogout } = setup();
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Profil' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Hell' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    await userEvent.click(screen.getByRole('button', { name: 'Dunkel' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Abmelden' }));
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it('erreicht vorhandene Portale über Mehr, aktualisiert Titel und führt den Fokus zum Inhalt', async () => {
    setup(me(['teaching.view', 'accounts.view']));
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name: 'Mehr' }));
    expect(document.getElementById('app-content')).toHaveFocus();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    await userEvent.click(screen.getByRole('link', { name: 'Zum Inhalt' }));
    expect(window.location.hash).toBe('#/mehr');
    expect(screen.getByRole('heading', { name: 'Mehr', level: 1 })).toBeInTheDocument();
    const more = screen.getByRole('navigation', { name: 'Weitere Bereiche' });
    await userEvent.click(within(more).getByRole('link', { name: 'Konten' }));
    expect(screen.getByRole('heading', { name: 'Konten', level: 1 })).toBeInTheDocument();
    expect(document.title).toBe('Konten · Pultwerk');
    expect(window.location.hash).toBe('#/konten');
    act(() => { window.history.replaceState(null, '', '#/mehr'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(screen.getByRole('heading', { name: 'Mehr', level: 1 })).toBeInTheDocument();
    expect(document.title).toBe('Mehr · Pultwerk');
  });

  it('öffnet vorbereitete Bereiche nur mit Modul und Recht und fragt keine Fachdaten ab', async () => {
    const { calls } = setup(me(['teaching.view'], ['core', 'grade']), 'gradebook');
    await screen.findByRole('heading', { name: 'Notenbuch', level: 1 });
    expect(screen.getByText('In Vorbereitung')).toBeInTheDocument();
    expect(calls.map((call) => call.url)).toEqual(['/api/me']);
    expect(screen.queryByRole('link', { name: 'Stundenplan' })).not.toBeInTheDocument();
  });

  it.each([me(['teaching.view']), me([], ['core', 'grade'])])('weist einen direkten Link ohne Modul oder Recht zurück', async (data) => {
    const { calls } = setup(data, 'gradebook');
    await waitFor(() => expect(screen.queryByText('Kontodaten werden geladen …')).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Notenbuch' })).not.toBeInTheDocument();
    expect(calls.map((call) => call.url)).toEqual(['/api/me']);
  });

  it('bietet ohne Fachrechte nur Mein Konto, keine Lehrkräfte-, Verwaltungs- oder P3-Portale', async () => {
    setup(me([]));
    await screen.findByRole('heading', { name: 'Mein Konto', level: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Profil' }));
    expect(screen.queryByRole('link', { name: 'Lehrkräfte' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Schulverwaltung' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Eltern' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Schüler/innen' })).not.toBeInTheDocument();
  });

  it('kann fehlgeschlagene Kontodaten erneut laden', async () => {
    let failed = true;
    const api = fakeClient({ 'GET /api/me': () => failed ? { status: 503 } : { data: me() } });
    render(<DesignProvider><App apiClient={api.client} /></DesignProvider>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kontodaten konnten nicht geladen');
    failed = false;
    await userEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(api.calls).toHaveLength(2);
  });

  it('prüft Modul und Recht auch für alle vorbereiteten Navigationseinträge', () => {
    const prepared = allPortals.filter((p) => p.prepared);
    expect(visiblePortals(me(['teaching.view', 'school_settings.manage', 'students.view']), prepared)).toEqual([]);
    expect(visiblePortals(me([], ['core', 'planner', 'grade', 'class', 'observe', 'connect', 'forms', 'attendance']), prepared)).toEqual([]);
    expect(visiblePortals(me(['*'], ['core', 'planner', 'grade']), prepared)).toEqual([]);
    expect(visiblePortals(me(['teaching.view'], ['core', 'grade']), prepared).map((p) => p.id)).toEqual(['gradebook']);
  });
});
