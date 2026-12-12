import { AuthProvider } from '@hoelzle/react-auth';
import type { ReactNode } from 'react';
import { DesignProvider } from '../design/DesignProvider';
import { act, render as baseRender, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import Root from '../Root';
import { fakeClient } from '../test/fakeHttp';
import type { OutboxStatus } from './useOutbox';

const testAuth = fakeClient({ 'POST /refresh': { status: 401 } }).client;
const render = (ui: ReactNode) => baseRender(<AuthProvider authClient={testAuth} apiClients={[]}>{ui}</AuthProvider>, { wrapper: DesignProvider });

const pending: OutboxStatus = {
  warning: true,
  events: [{
    account_id: '33333333-3333-4333-8333-333333333333', account_name: 'Fiktiv.Muster',
    operation: 'revoke_sessions', attempts: 8, paused: true, rejection_code: 'user_not_found',
    first_failed_at: '2026-12-11T08:00:00Z', last_attempt_at: '2026-12-11T09:00:00Z',
    next_attempt_at: null, retry_allowed: true
  }],
  worker: { last_started_at: '2026-12-11T09:00:00Z', last_finished_at: '2026-12-11T09:00:01Z' },
  worker_failed: false, mail_delivery_failed: false
};
const empty: OutboxStatus = { ...pending, warning: false, events: [] };
const me = (permissions: string[]) => ({
  account: { id: '11111111-1111-4111-8111-111111111111', status: 'active', mfa_required: false },
  permissions, modules: ['core'], session: { used_mfa: true, expires_at: '2026-12-11T12:00:00Z' }
});

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
  localStorage.clear();
});

describe('Betriebshinweise (#39)', () => {
  it('oeffnet den Link aus der Warnmail nach Anmeldung mit erneuter Rechtepruefung', async () => {
    window.history.replaceState(null, '', '/#/betrieb');
    const auth = fakeClient({
      'POST /refresh': { status: 401 },
      'POST /login': { data: { token: 'jwt-outbox', email: 'admin@fiktiv.test' } }
    });
    const api = fakeClient({
      'GET /api/me': { data: me(['operations.view']) },
      'GET /api/operations/outbox': { data: { outbox: pending } }
    });
    render(<Root apiClient={api.client} authClient={auth.client} />);
    await userEvent.type(await screen.findByLabelText('E-Mail oder Anmeldename'), 'admin@fiktiv.test');
    await userEvent.type(screen.getByLabelText('Passwort'), 'fiktives-passwort');
    await userEvent.click(screen.getByRole('button', { name: 'Anmelden' }));
    expect(await screen.findByRole('heading', { name: 'Betriebshinweise', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Fiktiv.Muster')).toBeInTheDocument();
  });

  it('fragt ohne Recht keine Betriebsdaten ab und zeigt weder Navigation noch Warnung', async () => {
    const { client, calls } = fakeClient({ 'GET /api/me': { data: me([]) } });
    render(<App apiClient={client} />);
    await waitFor(() => expect(calls.some((call) => call.url === '/api/me')).toBe(true));
    expect(screen.queryByRole('link', { name: 'Betriebshinweise' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Betriebshinweis' })).not.toBeInTheDocument();
    expect(calls.some((call) => call.url === '/api/operations/outbox')).toBe(false);
  });

  it('zeigt Warnung, pausierte Ereignisse und erlaubt nur die von der API freigegebene Wiederholung', async () => {
    let data = pending;
    const { client, calls } = fakeClient({
      'GET /api/me': { data: me(['operations.view']) },
      'GET /api/operations/outbox': () => ({ data: { outbox: data } }),
      ['POST /api/operations/outbox/' + pending.events[0].account_id + '/revoke_sessions/retry']: () => {
        data = empty;
        return { data: { outbox: empty } };
      }
    });
    render(<App apiClient={client} />);
    expect(await screen.findByRole('status', { name: 'Betriebshinweis' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Betriebshinweise öffnen' }));
    expect(screen.getByRole('heading', { name: 'Betriebshinweise', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Fiktiv.Muster')).toBeInTheDocument();
    expect(screen.getByText(/automatische Versuche pausiert/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abgleich erneut versuchen' }));
    expect(await screen.findByText('Alle Abgleiche sind erledigt.')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Betriebshinweis' })).not.toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('zeigt ohne Schreibbefugnis keine Wiederholungsaktion und erhaelt den Hinweis bei einem Ladefehler', async () => {
    let fail = false;
    const { client } = fakeClient({
      'GET /api/me': { data: me(['operations.view']) },
      'GET /api/operations/outbox': () => fail ? { status: 503 } : {
        data: { outbox: { ...pending, events: [{ ...pending.events[0], account_name: null, retry_allowed: false }] } }
      }
    });
    render(<App apiClient={client} initialPortal="operations" />);
    expect(await screen.findByText('Betroffenes Konto')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abgleich erneut versuchen' })).not.toBeInTheDocument();
    fail = true;
    await userEvent.click(screen.getByRole('button', { name: 'Aktualisieren' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('konnten nicht geladen');
    expect(screen.getByRole('status', { name: 'Betriebshinweis' })).toBeInTheDocument();
  });

  it('aktualisiert die Warnung minuetlich und raeumt den Zeitplan beim Verlassen auf', async () => {
    let data = pending;
    const { client, calls } = fakeClient({
      'GET /api/me': { data: me(['operations.view']) },
      'GET /api/operations/outbox': () => ({ data: { outbox: data } })
    });
    vi.useFakeTimers();
    const rendered = render(<App apiClient={client} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole('status', { name: 'Betriebshinweis' })).toBeInTheDocument();
    data = empty;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.queryByRole('status', { name: 'Betriebshinweis' })).not.toBeInTheDocument();
    const count = calls.length;
    rendered.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(calls).toHaveLength(count);
  });

  it('zeigt Probleme des automatischen Laufs und des Mailversands gesondert an', async () => {
    const { client } = fakeClient({
      'GET /api/me': { data: me(['operations.view']) },
      'GET /api/operations/outbox': { data: { outbox: { ...pending, worker_failed: true, mail_delivery_failed: true } } }
    });
    render(<App apiClient={client} initialPortal="operations" />);
    await screen.findByText(/Sammelwarnung konnte nicht per E-Mail/);
    expect(screen.getByText(/automatische Abgleich wurde nicht erfolgreich beendet/)).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('link', { name: 'Mehr' })).toHaveAttribute('aria-current', 'page');
  });
});
