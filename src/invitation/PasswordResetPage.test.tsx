import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PasswordResetPage from './PasswordResetPage';
import { fakeClient } from '../test/fakeHttp';

const PASSWORD = 'Neues!Passwort22';

async function fill(password = PASSWORD, repeat = password) {
  await userEvent.type(screen.getByLabelText('Neues Passwort'), password);
  await userEvent.type(screen.getByLabelText('Passwort wiederholen'), repeat);
  await userEvent.click(screen.getByRole('button', { name: 'Passwort setzen' }));
}

describe('Neues Passwort mit Reset-Code (Ticket #30)', () => {
  it('setzt das Passwort mit dem Code aus dem QR-Code direkt beim Anmeldedienst', async () => {
    const { client, calls } = fakeClient({ 'POST /resetPasswordWithCode': { data: { ok: 'ok' } } });
    const onDone = vi.fn();
    render(<PasswordResetPage authClient={client} code="7QK3-M9XD-04TH" onDone={onDone} />);

    expect(screen.queryByLabelText('Reset-Code')).not.toBeInTheDocument();
    await fill();

    await vi.waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/resetPasswordWithCode', data: { code: '7QK3-M9XD-04TH', password: PASSWORD } });
  });

  it('nimmt einen abgetippten Code an', async () => {
    const { client, calls } = fakeClient({ 'POST /resetPasswordWithCode': { data: { ok: 'ok' } } });
    render(<PasswordResetPage authClient={client} onDone={() => {}} />);

    await userEvent.type(screen.getByLabelText('Reset-Code'), ' 7qk3 m9xd 04th ');
    await fill();

    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].data).toMatchObject({ code: '7qk3 m9xd 04th' });
  });

  it('erklaert einen ungueltigen, abgelaufenen oder benutzten Code', async () => {
    const { client } = fakeClient({ 'POST /resetPasswordWithCode': { status: 400, data: { error: 'x', code: 'invalid_reset_code' } } });
    const onDone = vi.fn();
    render(<PasswordResetPage authClient={client} code="AAAA-BBBB-CCCC" onDone={onDone} />);

    await fill();

    expect(await screen.findByRole('alert')).toHaveTextContent('neue Reset-Karte');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('zeigt die Passwortregel bei zu schwachem Passwort', async () => {
    const rule = 'Das Passwort muss mindestens ein Sonderzeichen enthalten.';
    const { client } = fakeClient({ 'POST /resetPasswordWithCode': { status: 400, data: { error: rule, code: 'weak_password' } } });
    render(<PasswordResetPage authClient={client} code="AAAA-BBBB-CCCC" onDone={() => {}} />);

    await fill('Schwach1234');

    expect(await screen.findByRole('alert')).toHaveTextContent(rule);
  });
});
