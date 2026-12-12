import { AuthProvider } from '@hoelzle/react-auth';
import type { ReactNode } from 'react';
import { DesignProvider } from './design/DesignProvider';
import { render as baseRender, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import { fakeClient } from './test/fakeHttp';
import { createBlock } from './test/roleFixtures';

const testAuth = fakeClient({ 'POST /refresh': { status: 401 } }).client;
const render = (ui: ReactNode) => baseRender(<AuthProvider authClient={testAuth} apiClients={[]}>{ui}</AuthProvider>, { wrapper: DesignProvider });

async function portalLink(name: string) {
  await waitFor(() => expect(screen.queryByText('Kontodaten werden geladen …')).not.toBeInTheDocument());
  const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
  const primary = within(nav).queryByRole('link', { name });
  if (primary) return primary;
  if (!screen.queryByRole('navigation', { name: 'Weitere Bereiche' })) {
    await userEvent.click(within(nav).getByRole('link', { name: 'Mehr' }));
  }
  return within(screen.getByRole('navigation', { name: 'Weitere Bereiche' })).findByRole('link', { name });
}

describe('App-Schale', () => {
  const me = { account: { id: 'a', status: 'active', mfa_required: false }, permissions: ['teaching.view', 'students.view'], session: { used_mfa: true, expires_at: '' } };
  it('startet im Dashboard und bietet nur erlaubte Arbeitsbereiche im Profil an', async () => {
    render(<App apiClient={fakeClient({ 'GET /api/me': { data: me } }).client} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toHaveTextContent('Pultwerk');
    await userEvent.click(screen.getByRole('button', { name: 'Profil' }));
    expect(screen.getByRole('link', { name: 'Lehrkräfte' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Schulverwaltung' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Eltern' })).not.toBeInTheDocument();
  });
  it('wechselt vom Profil ins Verwaltungsdashboard und aktualisiert die Adresse', async () => {
    render(<App apiClient={fakeClient({ 'GET /api/me': { data: me } }).client} />);
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    await userEvent.click(screen.getByRole('button', { name: 'Profil' }));
    await userEvent.click(screen.getByRole('link', { name: 'Schulverwaltung' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Schulverwaltung' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/verwaltung');
    expect(screen.getByRole('button', { name: 'Profil' })).toHaveAttribute('aria-expanded', 'false');
  });
  it('öffnet Mehr als eigene Seite und erreicht Mein Konto', async () => {
    render(<App apiClient={fakeClient({ 'GET /api/me': { data: me } }).client} />);
    await userEvent.click(await portalLink('Mein Konto'));
    expect(screen.getByRole('heading', { level: 1, name: 'Mein Konto' })).toBeInTheDocument();
  });
});

describe('Menuepunkt Konten (Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });

  it('zeigt Konten mit dem Recht accounts.view und oeffnet die Seite', async () => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(['accounts.view', 'accounts.invite']) } });
    render(<App apiClient={client} />);

    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Konten'));

    expect(screen.getByRole('heading', { level: 1, name: 'Konten' })).toBeInTheDocument();
  });

  it('blendet Konten ohne das Recht accounts.view aus', async () => {
    const { client, calls } = fakeClient({ 'GET /api/me': { data: ME(['accounts.invite']) } });
    render(<App apiClient={client} />);

    await waitFor(() => expect(calls.some((c) => c.url === '/api/me')).toBe(true));
    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Konten' })).not.toBeInTheDocument();
  });

  it('blendet Konten aus, solange die Rechte nicht geladen sind oder das Laden scheitert', async () => {
    const { client, calls } = fakeClient({ 'GET /api/me': { status: 500 } });
    render(<App apiClient={client} />);

    expect(screen.queryByRole('link', { name: 'Konten' })).not.toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.url === '/api/me')).toBe(true));
    expect(screen.queryByRole('link', { name: 'Konten' })).not.toBeInTheDocument();
  });

  it('wertet keine Wildcard aus: ein Stern in der Liste schaltet nichts frei', async () => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(['*']) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Konten' })).not.toBeInTheDocument();
  });
});

describe('Seite Konten in der App-Schale', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });
  const ACCOUNTS = { accounts: [{ id: '2', email: 'neu@schule.test', login_name: 'neu', status: 'invited', invited_at: '2026-11-12T12:00:00+00:00' }] };

  async function openAccounts(permissions: string[]) {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) }, 'GET /api/accounts': { data: ACCOUNTS } });
    render(<App apiClient={client} />);
    await userEvent.click(await portalLink('Konten'));
    await screen.findByText('neu@schule.test', { selector: 'td' });
  }

  it('zeigt mit accounts.invite das Einladen-Formular und Erneut einladen', async () => {
    await openAccounts(['accounts.view', 'accounts.invite']);

    expect(screen.getByRole('button', { name: 'Einladen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Erneut einladen/ })).toBeInTheDocument();
  });

  it('zeigt nur mit accounts.view die Liste ohne Einladen-Schaltflaechen', async () => {
    await openAccounts(['accounts.view']);

    expect(screen.queryByRole('button', { name: 'Einladen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Erneut einladen/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rollen und Rechte/ })).not.toBeInTheDocument();
  });

  it.each(['roles.manage', 'roles.assign', 'permissions.assign', 'accounts.deactivate', 'accounts.revoke_sessions', 'accounts.reset_mfa', 'accounts.link_person'])('bietet mit %s die Detailansicht eines Kontos an', async (permission) => {
    await openAccounts(['accounts.view', permission]);

    expect(screen.getByRole('button', { name: 'Rollen und Rechte: neu@schule.test' })).toBeInTheDocument();
  });
});

describe('Menuepunkt Rollen (eines der drei Verwaltungsrechte)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });

  it.each(['roles.manage', 'roles.assign', 'permissions.assign'])('zeigt Rollen mit %s und oeffnet die Seite', async (permission) => {
    const { client } = fakeClient({
      'GET /api/me': { data: ME([permission]) },
      'GET /api/roles': { data: { roles: [] } },
      'GET /api/permissions': { data: { permissions: [] } }
    });
    render(<App apiClient={client} />);

    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Rollen'));

    expect(screen.getByRole('heading', { level: 1, name: 'Rollen' })).toBeInTheDocument();
  });

  it.each([
    ['roles.manage', true],
    ['roles.assign', false]
  ])('Rolle anlegen folgt der Auskunft der API (mit %s erlaubt: %s)', async (permission, enabled) => {
    const { client } = fakeClient({
      'GET /api/me': { data: ME([permission]) },
      'GET /api/roles': { data: { roles: [], create: createBlock({ catalogKeys: [], forbidden: !enabled }) } },
      'GET /api/permissions': { data: { permissions: [] } }
    });
    render(<App apiClient={client} />);

    await userEvent.click(await portalLink('Rollen'));

    const button = screen.getByRole('button', { name: 'Rolle anlegen' });
    if (enabled) {
      expect(button).toBeEnabled();
    } else {
      expect(button).toBeDisabled();
    }
  });

  it('blendet Rollen ohne eines der drei Rechte aus, auch mit accounts.view', async () => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(['accounts.view', 'accounts.invite']) } });
    render(<App apiClient={client} />);

    await portalLink('Konten');
    expect(screen.queryByRole('link', { name: 'Rollen' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Schuljahre (Ticket #54, Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });
  const open = async (permissions: string[]) => {
    const { client, calls } = fakeClient({
      'GET /api/me': { data: ME(permissions) },
      'GET /api/school-years': { data: { school_years: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Schuljahre'));
    return calls;
  };

  it('zeigt Schuljahre mit school_years.view und oeffnet die Seite ohne Anlegen-Formular', async () => {
    const calls = await open(['school_years.view']);

    expect(screen.getByRole('heading', { level: 1, name: 'Schuljahre' })).toBeInTheDocument();
    expect(await screen.findByText('Es gibt noch kein Schuljahr.')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/school-years')).toBe(true);
    expect(screen.queryByRole('form', { name: 'Schuljahr anlegen' })).not.toBeInTheDocument();
  });

  it('zeigt das Anlegen-Formular zusaetzlich mit school_years.manage', async () => {
    await open(['school_years.view', 'school_years.manage']);

    expect(screen.getByRole('form', { name: 'Schuljahr anlegen' })).toBeInTheDocument();
  });

  it.each([[[]], [['school_years.manage']], [['accounts.view', 'roles.manage']]])('blendet Schuljahre ohne school_years.view aus (Rechte: %j)', async (permissions) => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Schuljahre' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Klassen (Ticket #55, Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });
  const open = async (permissions: string[]) => {
    const { client, calls } = fakeClient({
      'GET /api/me': { data: ME(permissions) },
      'GET /api/classes/school-years': { data: { school_years: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Klassen'));
    return calls;
  };

  it('zeigt Klassen mit nur classes.view (ohne school_years.view) und oeffnet die Seite ohne Anlegen-Formular', async () => {
    const calls = await open(['classes.view']);

    expect(screen.getByRole('heading', { level: 1, name: 'Klassen' })).toBeInTheDocument();
    expect(await screen.findByText(/Es gibt noch kein Schuljahr/)).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/classes/school-years')).toBe(true);
    expect(calls.some((c) => c.url === '/api/school-years')).toBe(false);
    expect(screen.queryByRole('link', { name: 'Schuljahre' })).not.toBeInTheDocument();
  });

  it.each([[[]], [['classes.manage']], [['school_years.view', 'school_years.manage']]])('blendet Klassen ohne classes.view aus (Rechte: %j)', async (permissions) => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Klassen' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Faecher (Ticket #62, Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });
  const open = async (permissions: string[]) => {
    const { client, calls } = fakeClient({
      'GET /api/me': { data: ME(permissions) },
      'GET /api/subjects': { data: { subjects: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Fächer'));
    return calls;
  };

  it('zeigt Faecher mit nur subjects.view und oeffnet die Seite ohne Anlegen-Formular', async () => {
    const calls = await open(['subjects.view']);

    expect(screen.getByRole('heading', { level: 1, name: 'Fächer' })).toBeInTheDocument();
    expect(await screen.findByText('Es gibt noch kein Fach.')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/subjects')).toBe(true);
    expect(screen.queryByRole('form', { name: 'Fach anlegen' })).not.toBeInTheDocument();
  });

  it('zeigt das Anlegen-Formular mit subjects.manage', async () => {
    await open(['subjects.view', 'subjects.manage']);

    expect(await screen.findByRole('form', { name: 'Fach anlegen' })).toBeInTheDocument();
  });

  it.each([[[]], [['subjects.manage']], [['classes.view', 'school_years.view']]])('blendet Faecher ohne subjects.view aus (Rechte: %j)', async (permissions) => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Fächer' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Schuleinstellungen (Ticket #66, Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });

  it('zeigt Schuleinstellungen mit school_settings.manage und oeffnet die Seite', async () => {
    const { client, calls } = fakeClient({
      'GET /api/me': { data: ME(['school_settings.manage']) },
      'GET /api/school-settings': { data: { school_settings: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Schuleinstellungen'));

    expect(screen.getByRole('heading', { level: 1, name: 'Schuleinstellungen' })).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/school-settings')).toBe(true);
  });

  it.each([[[]], [['school_years.manage', 'classes.manage']], [['accounts.view', 'roles.manage']]])('blendet Schuleinstellungen ohne school_settings.manage aus (Rechte: %j)', async (permissions) => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Schuleinstellungen' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Fachgruppen (Ticket #64, Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });
  const open = async (permissions: string[]) => {
    const { client, calls } = fakeClient({
      'GET /api/me': { data: ME(permissions) },
      'GET /api/teaching-groups/school-years': { data: { school_years: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Fachgruppen'));
    return calls;
  };

  it('zeigt Fachgruppen mit nur teaching_groups.view und oeffnet die Seite', async () => {
    const calls = await open(['teaching_groups.view']);

    expect(screen.getByRole('heading', { level: 1, name: 'Fachgruppen' })).toBeInTheDocument();
    expect(await screen.findByText(/Es gibt noch kein Schuljahr/)).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/teaching-groups/school-years')).toBe(true);
  });

  it.each([[[]], [['teaching_groups.manage']], [['classes.view', 'subjects.view', 'school_years.view']]])('blendet Fachgruppen ohne teaching_groups.view aus (Rechte: %j)', async (permissions) => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Fachgruppen' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Schueler/innen (Ticket #72, Rechte aus GET /api/me)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });
  const open = async (permissions: string[]) => {
    const { client, calls } = fakeClient({
      'GET /api/me': { data: ME(permissions) },
      'GET /api/students': { data: { students: [], page: 1, per_page: 25, total: 0 } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Schüler/innen'));
    return calls;
  };

  it('zeigt Schueler/innen mit nur students.view und oeffnet die Seite ohne Anlegen-Formular', async () => {
    const calls = await open(['students.view']);

    expect(screen.getByRole('heading', { level: 1, name: 'Schüler/innen' })).toBeInTheDocument();
    expect(await screen.findByText('Es gibt keine aktiven Schüler/innen.')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/students')).toBe(true);
    expect(screen.queryByRole('form', { name: 'Schüler/in anlegen' })).not.toBeInTheDocument();
  });

  it('zeigt das Anlegen-Formular mit students.manage', async () => {
    await open(['students.view', 'students.manage']);

    expect(await screen.findByRole('form', { name: 'Schüler/in anlegen' })).toBeInTheDocument();
  });

  it.each([[[]], [['students.manage']], [['classes.view', 'subjects.view']]])('blendet Schueler/innen ohne students.view aus (Rechte: %j)', async (permissions) => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(permissions) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Schüler/innen' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Mein Unterricht (Ticket #20, Recht teaching.view)', () => {
  const ME = (permissions: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules: ['core'],
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });

  it('zeigt Mein Unterricht mit teaching.view und oeffnet die Seite', async () => {
    const { client } = fakeClient({
      'GET /api/me': { data: ME(['teaching.view']) },
      'GET /api/teaching': { data: { on: '2026-11-21', class_leaderships: [], teaching_groups: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Mein Unterricht'));

    expect(screen.getByRole('heading', { level: 1, name: 'Mein Unterricht' })).toBeInTheDocument();
    expect(await screen.findByText('Sie leiten heute keine Klasse.')).toBeInTheDocument();
  });

  it('blendet Mein Unterricht ohne teaching.view aus, auch mit den Stammdatenrechten', async () => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(['classes.view', 'teaching_groups.view', 'students.view']) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Mein Unterricht' })).not.toBeInTheDocument();
  });
});

describe('Menuepunkt Inventar (Ticket #86, Recht inventory.view oder inventory.manage, Modul inventory)', () => {
  const ME = (permissions: string[], modules: string[]) => ({
    account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
    permissions,
    modules,
    session: { used_mfa: false, expires_at: '2026-11-17T12:00:00+00:00' }
  });

  it('zeigt Inventar mit Recht und Modul und oeffnet das Portal', async () => {
    const { client } = fakeClient({
      'GET /api/me': { data: ME(['inventory.view'], ['core', 'inventory']) },
      'GET /api/inventory/areas': { data: { areas: [] } }
    });
    render(<App apiClient={client} />);
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    await userEvent.click(await portalLink('Inventar und Einkauf'));

    expect(screen.getByRole('heading', { level: 1, name: 'Inventar und Einkauf' })).toBeInTheDocument();
    expect(await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' })).toBeInTheDocument();
  });

  it('blendet Inventar ohne aktives Modul aus, auch mit Recht', async () => {
    const { client } = fakeClient({ 'GET /api/me': { data: ME(['inventory.view', 'inventory.manage'], ['core']) } });
    render(<App apiClient={client} />);

    await portalLink('Mein Konto');
    expect(screen.queryByRole('link', { name: 'Inventar und Einkauf' })).not.toBeInTheDocument();
  });
});
