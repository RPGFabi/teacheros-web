import { useEffect, useState } from 'react';
import { Button, ConfirmDialog } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { errorCode } from '../api/errors';
import { appEnv } from '../config/env';
import InvitationCardPanel from './InvitationCardPanel';
import type { InvitationCardData } from '../invitation/InvitationCards';

/** Ob der Betrachter den Reset starten darf (`password_reset_action` der API), sonst Code und Begründung. */
export interface PasswordResetOutcome {
  allowed: boolean;
  code: string | null;
  reason: string | null;
}

/** Antwort von `POST /api/accounts/{id}/password-reset` (Ticket #30); `reset_code` gibt es nur in dieser einen Antwort. */
interface PasswordResetResponse {
  account: { id: string; login_name: string };
  reset_code: string;
  reset_expires_at: string;
}

interface Props {
  apiClient: AxiosInstance;
  accountId: string;
  /** Wie das Konto im Dialog heißt (Name oder Anmeldename). */
  accountName: string;
  action: PasswordResetOutcome;
  /** „Reset unvollständig“: gestartet, vom Anmeldedienst nicht bestätigt; der Zugang bleibt gesperrt. */
  pending: boolean;
  /** Nach jedem Versuch (Erfolg oder Fehler), z. B. um die Ansicht neu zu laden; sie darf diese Komponente dabei nicht abbauen (sonst ist die Karte weg). */
  onChanged?: () => void;
  schoolName?: string;
  origin?: string;
}

const PENDING_TEXT =
  'Reset unvollständig: Der Anmeldedienst hat den Passwort-Reset noch nicht bestätigt. Der Zugang des Kontos bleibt gesperrt, bis Sie den Reset fortsetzen.';

const FAILURE_TEXT: Record<string, string> = {
  password_reset_incomplete: PENDING_TEXT,
  self_password_reset: 'Ihr eigenes Passwort ändern Sie unter „Mein Konto“.',
  not_own_student: 'Sie setzen nur Passwörter der Schüler/innen Ihrer heutigen Klassen zurück.',
  account_has_email: 'Konten mit E-Mail-Adresse setzen ihr Passwort selbst über „Passwort vergessen“ zurück.',
  account_not_active: 'Nur aktive Konten lassen sich zurücksetzen.',
  permission_not_held: 'Sie besitzen nicht alle Rechte dieses Kontos und dürfen deshalb sein Passwort nicht zurücksetzen.',
  schuladmin_protected: 'Das Schuladmin-Konto setzt nur der Betreiber auf dem Server zurück.',
  schuladmin_required: 'Konten mit der Rolle Admin setzt nur der Schuladmin zurück.',
  forbidden: 'Dafür fehlt Ihnen das Recht, Passwörter zurückzusetzen.'
};

/**
 * Passwort-Reset per Einmal-Code (Ticket #30) für ein Konto ohne E-Mail: Schaltfläche mit Bestätigung, danach die Reset-Karte (die
 * Einladungskarte mit anderem Weg im QR-Code). Der Code lebt nur im Speicher dieser Komponente. Ist ein Reset unvollständig, heißt die
 * Schaltfläche „Reset fortsetzen …“; jeder Aufruf stellt einen neuen Code aus und macht frühere ungültig (auch bei verlorener Karte).
 * Ob der Betrachter darf, entscheidet die API (`password_reset_action`); gesperrt bleibt die Schaltfläche sichtbar mit Begründung.
 */
export default function PasswordReset({ apiClient, accountId, accountName, action, pending, onChanged, schoolName = appEnv.appName, origin = window.location.origin }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<InvitationCardData | null>(null);
  // Der Stand nach dem letzten eigenen Versuch, bis die Ansicht einen neuen liefert (ohne Neuladen bleibt die Karte stehen).
  const [isPending, setPending] = useState(pending);
  useEffect(() => setPending(pending), [pending]);
  const hintId = `password-reset-hint-${accountId}`;
  const blocked = action.allowed ? null : (action.reason ?? 'Diese Aktion ist nicht erlaubt.');

  async function reset() {
    setBusy(true);
    setError(null);
    setCard(null);
    try {
      const { data } = await apiClient.post<PasswordResetResponse>(`/api/accounts/${accountId}/password-reset`);
      setCard({ loginName: data.account.login_name, code: data.reset_code, validUntil: data.reset_expires_at, kind: 'password_reset' });
      setPending(false);
    } catch (err) {
      const code = errorCode(err);
      if (code === 'password_reset_incomplete') {
        setPending(true);
      }
      setError((code !== undefined && FAILURE_TEXT[code]) || 'Der Passwort-Reset ist fehlgeschlagen. Bitte versuchen Sie es erneut.');
    } finally {
      setBusy(false);
      onChanged?.();
    }
  }

  return (
    <>
      {isPending && !error && <p role="status">{PENDING_TEXT}</p>}
      <Button variant="secondary" disabled={busy || blocked !== null} aria-describedby={blocked ? hintId : undefined} onClick={() => setConfirming(true)}>
        {isPending ? 'Reset fortsetzen …' : 'Passwort zurücksetzen …'}
      </Button>
      {blocked && (
        <small id={hintId} style={{ display: 'block' }}>
          {blocked}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={confirming}
        title={`Passwort von ${accountName} zurücksetzen?`}
        description="Alle Sitzungen enden sofort auf allen Geräten, das bisherige Passwort gilt nicht mehr. Sie erhalten eine Reset-Karte mit einem Code, der 72 Stunden gilt; ein früherer Code wird ungültig. TOTP bleibt unverändert."
        confirmText={isPending ? 'Fortsetzen' : 'Zurücksetzen'}
        variant="danger"
        onConfirm={() => {
          setConfirming(false);
          void reset();
        }}
        onCancel={() => setConfirming(false)}
      />
      {card && <InvitationCardPanel card={card} schoolName={schoolName} origin={origin} onClose={() => setCard(null)} />}
    </>
  );
}
