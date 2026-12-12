import { useState, type FormEvent } from 'react';
import { Button, Card, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';

interface Props {
  /** Client der Auth-Instanz der eigenen Schule; das neue Passwort geht direkt dorthin, nicht über die API. */
  authClient: AxiosInstance;
  /** `?code=` aus dem QR-Code der Reset-Karte; ohne ihn tippt die Person den Code ab. */
  code?: string;
  /** Nach erfolgreichem Setzen; der Aufrufer leitet zur Anmeldung. */
  onDone: () => void;
}

const CODE_INVALID =
  'Der Reset-Code ist ungültig, abgelaufen oder wurde schon benutzt. Bitte lassen Sie sich von der Schulverwaltung oder Ihrer Klassenleitung eine neue Reset-Karte geben.';

/**
 * Passwort mit dem Code der Reset-Karte neu festlegen (Ticket #30, Konten ohne E-Mail): öffentlich unter `/passwort-zuruecksetzen`,
 * `POST /resetPasswordWithCode` beim Anmeldedienst. Danach meldet sich die Person regulär an.
 */
export default function PasswordResetPage({ authClient, code, onDone }: Props) {
  const [typedCode, setTypedCode] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== repeat) {
      setError('Die beiden Passwörter stimmen nicht überein.');
      return;
    }
    const resetCode = (code ?? typedCode).trim();
    if (!resetCode) {
      setError('Bitte geben Sie den Code von Ihrer Reset-Karte ein.');
      return;
    }
    setBusy(true);
    try {
      await authClient.post('/resetPasswordWithCode', { code: resetCode, password });
      onDone();
    } catch (err) {
      setError(describeFailure(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="content login">
      <h1>Neues Passwort festlegen</h1>
      <Card>
        <form onSubmit={submit}>
          <p>Legen Sie mit dem Code Ihrer Reset-Karte ein neues Passwort fest. Danach melden Sie sich an.</p>
          {!code && (
            <FormField label="Reset-Code" htmlFor="reset-code">
              <TextInput id="reset-code" autoComplete="off" autoCapitalize="characters" value={typedCode} onChange={(e) => setTypedCode(e.target.value)} />
            </FormField>
          )}
          <FormField label="Neues Passwort" htmlFor="reset-password">
            <TextInput id="reset-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <FormField label="Passwort wiederholen" htmlFor="reset-password-repeat">
            <TextInput id="reset-password-repeat" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </FormField>
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={busy}>Passwort setzen</Button>
        </form>
      </Card>
    </main>
  );
}

/** 400 `weak_password`: Passwortregel zeigen; jede andere 400 (`invalid_reset_code`): Code unbrauchbar. */
function describeFailure(err: unknown): string {
  const response = (err as { response?: { status?: number; data?: { error?: unknown; code?: unknown } } })?.response;
  if (response?.status === 400) {
    const message = response.data?.error;
    return response.data?.code === 'weak_password' && typeof message === 'string' ? message : CODE_INVALID;
  }
  if (response?.status === 429) {
    return 'Zu viele Versuche. Bitte warten Sie einen Moment und versuchen Sie es erneut.';
  }
  return 'Der Anmeldedienst ist nicht erreichbar. Bitte versuchen Sie es später erneut.';
}
