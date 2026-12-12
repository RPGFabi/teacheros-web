import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PasswordReset from './PasswordReset';
import { fakeClient } from '../test/fakeHttp';

const URL = 'POST /api/accounts/a1/password-reset';
const ALLOWED = { allowed: true, code: null, reason: null };
const CARD = { account: { id: 'a1', login_name: 'anna.zander' }, reset_code: '7QK3-M9XD-04TH', reset_expires_at: '2026-12-15T10:00:00Z' };

function renderReset(routes: Parameters<typeof fakeClient>[0], props: Partial<Parameters<typeof PasswordReset>[0]> = {}) {
  const { client, calls } = fakeClient(routes);
  const onChanged = vi.fn();
  render(
    <PasswordReset apiClient={client} accountId="a1" accountName="Anna Zander" action={ALLOWED} pending={false} onChanged={onChanged} schoolName="Testschule" origin="https://schule.test" {...props} />
  );
  return { calls, onChanged };
}

async function confirm(button = 'Passwort zurücksetzen …', confirmText = 'Zurücksetzen') {
  await userEvent.click(screen.getByRole('button', { name: button }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: confirmText }));
}

describe('Passwort-Reset per Code (Ticket #30)', () => {
  it('fragt nach und zeigt danach die Reset-Karte mit Code und QR-Code zur Reset-Seite', async () => {
    const { calls, onChanged } = renderReset({ [URL]: { data: CARD } });

    await confirm();

    const card = await screen.findByRole('region', { name: 'Reset-Karte' });
    expect(card).toHaveTextContent('anna.zander');
    expect(card).toHaveTextContent('7QK3-M9XD-04TH');
    expect(card).toHaveTextContent('Passwort zurücksetzen');
    expect(within(card).getByTestId('invitation-qr')).toHaveAttribute('data-qr-value', 'https://schule.test/passwort-zuruecksetzen?code=7QK3-M9XD-04TH');
    expect(card).toHaveTextContent('schule.test/passwort-zuruecksetzen');
    expect(calls).toHaveLength(1);
    expect(onChanged).toHaveBeenCalled();
  });

  it('zeigt bei unvollstaendigem Reset den Zustand und bietet das Fortsetzen an', async () => {
    renderReset({ [URL]: { status: 502, data: { code: 'password_reset_incomplete', error: 'x' } } });

    await confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent('Reset unvollständig');
    expect(screen.getByRole('button', { name: 'Reset fortsetzen …' })).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Reset-Karte' })).not.toBeInTheDocument();
  });

  it('setzt einen offenen Reset fort und stellt einen neuen Code aus', async () => {
    const { calls } = renderReset({ [URL]: { data: CARD } }, { pending: true });
    expect(screen.getByRole('status')).toHaveTextContent('Reset unvollständig');

    await confirm('Reset fortsetzen …', 'Fortsetzen');

    expect(await screen.findByRole('region', { name: 'Reset-Karte' })).toHaveTextContent('7QK3-M9XD-04TH');
    expect(calls).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Passwort zurücksetzen …' })).toBeInTheDocument();
  });

  it('bleibt gesperrt sichtbar mit der Begruendung der API', () => {
    renderReset({}, { action: { allowed: false, code: 'not_own_student', reason: 'Nur Ihre heutigen Klassen.' } });

    expect(screen.getByRole('button', { name: 'Passwort zurücksetzen …' })).toBeDisabled();
    expect(screen.getByText('Nur Ihre heutigen Klassen.')).toBeInTheDocument();
  });
});
