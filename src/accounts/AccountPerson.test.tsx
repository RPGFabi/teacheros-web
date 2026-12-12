import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import AccountDetail from './AccountDetail';
import AccountsPage from './AccountsPage';
import type { AccountAccess } from './access';
import type { PersonCandidate } from './persons';
import { teacherLabel, teacherName } from '../shared/assignments/assignments';
import { fakeClient } from '../test/fakeHttp';
import { NO_ACCOUNT_RIGHTS } from './viewerRights';

/** Konto ↔ Person (Ticket #99): Personenauswahl beim Einladen, Dublettenhinweis, Namen in Liste und Detail, Umhängen. */

const ADMIN = { id: '11111111-1111-4111-8111-111111111111', email: 'admin@schule.test', login_name: 'admin', status: 'active', invited_at: null, person: null };
const ANNA: PersonCandidate = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  first_name: 'Anna',
  last_name: 'Alt',
  has_account: false,
  details_visible: true,
  is_student: true,
  birth_date: '2012-03-04',
  class_name: '7a'
};
const BERTA: PersonCandidate = { ...ANNA, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', first_name: 'Berta', last_name: 'Bunt', has_account: true, class_name: null };
const INVITED = { id: '22222222-2222-4222-8222-222222222222', email: 'anna@schule.test', login_name: 'anna.alt', status: 'invited', invited_at: null };

const renderPage = (routes: Parameters<typeof fakeClient>[0]) => {
  const fake = fakeClient({ 'GET /api/accounts': { data: { accounts: [ADMIN] } }, ...routes });
  render(<AccountsPage apiClient={fake.client} rights={{ ...NO_ACCOUNT_RIGHTS, invite: true, viewAccess: true }} />);
  return fake;
};

describe('Konten: Person beim Einladen', () => {
  it('zeigt den Namen der Person in der Kontenliste, beim Schuladmin einen Strich', async () => {
    renderPage({ 'GET /api/accounts': { data: { accounts: [ADMIN, { ...INVITED, person: { id: ANNA.id, first_name: 'Anna', last_name: 'Alt' } }] } } });

    const row = (await screen.findByText('anna@schule.test', { selector: 'td' })).closest('tr')!;
    expect(within(row).getByText('Alt, Anna')).toBeInTheDocument();
    const admin = screen.getByText('admin@schule.test', { selector: 'td' }).closest('tr')!;
    expect(within(admin).getAllByRole('cell')[0]).toHaveTextContent('–');
  });

  it('sucht eine vorhandene Person, zeigt ihre Daten, sperrt Personen mit Konto und laedt mit person_id ein', async () => {
    const { calls } = renderPage({
      'GET /api/persons': { data: { persons: [ANNA, BERTA] } },
      'POST /api/accounts/invitations': { status: 201, data: { account: { ...INVITED, person: ANNA }, invite_code: null } }
    });
    await screen.findByText('admin@schule.test', { selector: 'td' });

    await userEvent.type(screen.getByLabelText('Name suchen'), 'an');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    const found = await screen.findByRole('list', { name: 'Gefundene Personen' });
    expect(within(found).getByText(/geboren 04\.03\.2012 · Klasse 7a · kein Konto/)).toBeInTheDocument();
    expect(within(found).getByRole('button', { name: 'Person wählen: Bunt, Berta' })).toBeDisabled();
    expect(calls.find((c) => c.url === '/api/persons')?.params).toEqual({ q: 'an' });

    await userEvent.click(within(found).getByRole('button', { name: 'Person wählen: Alt, Anna' }));
    expect(screen.getByText('Gewählt: Alt, Anna')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('E-Mail (optional)'), 'anna@schule.test');
    await userEvent.click(screen.getByRole('button', { name: 'Einladen' }));

    expect(await screen.findByText(/Einladung an anna@schule\.test \(Alt, Anna\) gesendet/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.data).toEqual({ email: 'anna@schule.test', person_id: ANNA.id });
  });

  it('zeigt den Dublettenhinweis und nimmt auf Wunsch die vorhandene Person', async () => {
    const posted: unknown[] = [];
    const { calls } = renderPage({
      'POST /api/accounts/invitations': (call) => {
        posted.push(call.data);
        return posted.length === 1
          ? { status: 409, data: { error: 'x', code: 'person_duplicate', candidates: [ANNA] } }
          : { status: 201, data: { account: { ...INVITED, person: ANNA }, invite_code: null } };
      }
    });
    await screen.findByText('admin@schule.test', { selector: 'td' });
    await userEvent.type(screen.getByLabelText('E-Mail (optional)'), 'anna@schule.test');
    await userEvent.click(screen.getByRole('button', { name: 'Neue Person' }));
    await userEvent.type(screen.getByLabelText('Vorname'), 'Anna');
    await userEvent.type(screen.getByLabelText('Nachname'), 'Alt');
    await userEvent.click(screen.getByRole('button', { name: 'Einladen' }));

    const hint = await screen.findByRole('region', { name: 'Mögliche Dublette' });
    expect(within(hint).getByText(/geboren 04\.03\.2012 · Klasse 7a/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(within(hint).getByRole('button', { name: 'Vorhandene Person nehmen: Alt, Anna' }));

    expect(await screen.findByText(/Einladung an anna@schule\.test/)).toBeInTheDocument();
    expect(posted).toEqual([
      { email: 'anna@schule.test', person: { first_name: 'Anna', last_name: 'Alt' } },
      { email: 'anna@schule.test', person_id: ANNA.id }
    ]);
    expect(screen.queryByRole('region', { name: 'Mögliche Dublette' })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  it('legt nach dem Dublettenhinweis ausdruecklich eine neue Person an', async () => {
    const posted: unknown[] = [];
    renderPage({
      'POST /api/accounts/invitations': (call) => {
        posted.push(call.data);
        return posted.length === 1
          ? { status: 409, data: { error: 'x', code: 'person_duplicate', candidates: [{ ...ANNA, details_visible: false, birth_date: null, class_name: null, is_student: null }] } }
          : { status: 201, data: { account: INVITED, invite_code: null } };
      }
    });
    await screen.findByText('admin@schule.test', { selector: 'td' });
    await userEvent.type(screen.getByLabelText('E-Mail (optional)'), 'anna@schule.test');
    await userEvent.click(screen.getByRole('button', { name: 'Neue Person' }));
    await userEvent.type(screen.getByLabelText('Vorname'), 'Anna');
    await userEvent.type(screen.getByLabelText('Nachname'), 'Alt');
    await userEvent.click(screen.getByRole('button', { name: 'Einladen' }));

    const hint = await screen.findByRole('region', { name: 'Mögliche Dublette' });
    expect(hint).not.toHaveTextContent('geboren');
    await userEvent.click(within(hint).getByRole('button', { name: 'Trotzdem neu anlegen' }));

    expect(await screen.findByText(/Einladung an anna@schule\.test gesendet/)).toBeInTheDocument();
    expect(posted[1]).toEqual({ email: 'anna@schule.test', person: { first_name: 'Anna', last_name: 'Alt' }, allow_duplicate: true });
  });

  it('erklaert person_has_account', async () => {
    renderPage({
      'GET /api/persons': { data: { persons: [ANNA] } },
      'POST /api/accounts/invitations': { status: 409, data: { error: 'x', code: 'person_has_account' } }
    });
    await screen.findByText('admin@schule.test', { selector: 'td' });
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Person wählen: Alt, Anna' }));
    await userEvent.type(screen.getByLabelText('E-Mail (optional)'), 'anna@schule.test');
    await userEvent.click(screen.getByRole('button', { name: 'Einladen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Diese Person hat schon ein Konto');
  });
});

const ID = INVITED.id;
const ACCESS: AccountAccess = {
  account: {
    id: ID,
    email: 'anna@schule.test',
    login_name: 'anna@schule.test',
    status: 'active',
    inactive_since: null,
    inactive_reason: null,
    mfa_required: false,
    open_calls: [],
    person: { id: ANNA.id, first_name: 'Anna', last_name: 'Alt' }
  },
  account_actions: [],
  person_action: { allowed: true, code: null, reason: null }
};

const mountDetail = (routes: Parameters<typeof fakeClient>[0], access: AccountAccess = ACCESS) => {
  const fake = fakeClient({ [`GET /api/accounts/${ID}/access`]: { data: access }, ...routes });
  render(<AccountDetail apiClient={fake.client} accountId={ID} rights={{ assignRoles: false, assignPermissions: false }} onBack={() => {}} />);
  return fake;
};

describe('Kontodetail: Person', () => {
  it('zeigt die Person im Titel und im Abschnitt Person', async () => {
    mountDetail({});

    expect(await screen.findByRole('heading', { level: 1, name: 'Alt, Anna (anna@schule.test)' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Person' })).getByText('Alt, Anna')).toBeInTheDocument();
  });

  it('zeigt das Umhaengen gesperrt mit der Begruendung der API', async () => {
    mountDetail({}, { ...ACCESS, person_action: { allowed: false, code: 'self_person_change', reason: 'Ihr eigenes Konto können Sie nicht umhängen.' } });

    expect(await screen.findByRole('button', { name: 'Auf andere Person umhängen …' })).toBeDisabled();
    expect(screen.getByText('Ihr eigenes Konto können Sie nicht umhängen.')).toBeInTheDocument();
  });

  it('haengt nach Bestaetigung auf eine neue Person um und meldet das Ende aller Sitzungen', async () => {
    const changed = { ...ACCESS, account: { ...ACCESS.account, person: { id: 'neu', first_name: 'Nora', last_name: 'Neu' } } };
    const { calls } = mountDetail({ [`POST /api/accounts/${ID}/person`]: { data: changed } });

    await userEvent.click(await screen.findByRole('button', { name: 'Auf andere Person umhängen …' }));
    await userEvent.click(screen.getByRole('button', { name: 'Neue Person' }));
    await userEvent.type(screen.getByLabelText('Vorname'), 'Nora');
    await userEvent.type(screen.getByLabelText('Nachname'), 'Neu');
    await userEvent.click(screen.getByRole('button', { name: 'Umhängen …' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Konto auf Neu, Nora umhängen?');
    expect(dialog).toHaveTextContent('Alle Sitzungen des Kontos enden sofort');
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Umhängen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Das Konto gehört jetzt zu Neu, Nora. Alle Sitzungen des Kontos sind beendet.');
    expect(calls.find((c) => c.method === 'POST')?.data).toEqual({ person: { first_name: 'Nora', last_name: 'Neu' } });
  });

  it('zeigt beim Umhaengen den Dublettenhinweis und nimmt die vorhandene Person', async () => {
    const posted: unknown[] = [];
    mountDetail({
      [`POST /api/accounts/${ID}/person`]: (call) => {
        posted.push(call.data);
        return posted.length === 1
          ? { status: 409, data: { error: 'x', code: 'person_duplicate', candidates: [{ ...ANNA, id: 'zweite', has_account: false }] } }
          : { data: ACCESS };
      }
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Auf andere Person umhängen …' }));
    await userEvent.click(screen.getByRole('button', { name: 'Neue Person' }));
    await userEvent.type(screen.getByLabelText('Vorname'), 'Anna');
    await userEvent.type(screen.getByLabelText('Nachname'), 'Alt');
    await userEvent.click(screen.getByRole('button', { name: 'Umhängen …' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Umhängen' }));

    const hint = await screen.findByRole('region', { name: 'Mögliche Dublette' });
    await userEvent.click(within(hint).getByRole('button', { name: 'Vorhandene Person nehmen: Alt, Anna' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Das Konto gehört jetzt zu Alt, Anna');
    expect(posted[1]).toEqual({ person_id: 'zweite' });
  });

  it('erklaert eine Ablehnung beim Umhaengen', async () => {
    mountDetail({
      'GET /api/persons': { data: { persons: [{ ...BERTA, has_account: false }] } },
      [`POST /api/accounts/${ID}/person`]: { status: 409, data: { error: 'x', code: 'person_has_account' } }
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Auf andere Person umhängen …' }));
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Person wählen: Bunt, Berta' }));
    await userEvent.click(screen.getByRole('button', { name: 'Umhängen …' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Umhängen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Diese Person hat schon ein Konto');
  });
});

describe('Lehrkraft-Auswahl: Namen (Ticket #99)', () => {
  it('nennt Name, Anmeldename und E-Mail; ohne Person bleibt es beim Anmeldenamen', () => {
    const teacher = { id: 't', login_name: 'lehrer', email: 'l@schule.test', status: 'active', first_name: 'Lea', last_name: 'Lehr' };
    expect(teacherLabel(teacher)).toBe('Lehr, Lea (lehrer, l@schule.test)');
    expect(teacherLabel({ ...teacher, first_name: null, last_name: null })).toBe('lehrer (l@schule.test)');
    expect(teacherName({ id: 't', login_name: 'lehrer', first_name: 'Lea', last_name: 'Lehr' })).toBe('Lehr, Lea (lehrer)');
    expect(teacherName({ id: 't', login_name: 'lehrer' })).toBe('lehrer');
  });
});
