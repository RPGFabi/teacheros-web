import { useCallback, useEffect, useState } from 'react';
import { Button, Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { errorCode } from '../api/errors';
import type { InvitationCardData } from '../invitation/InvitationCards';
import AccountDetail from './AccountDetail';
import AccountList, { type AccountRow } from './AccountList';
import DuplicateHint from './DuplicateHint';
import InvitationCardPanel from './InvitationCardPanel';
import InvitationForm from './InvitationForm';
import { choiceName, duplicateCandidates, PERSON_ERROR_TEXT, personBody, type PersonCandidate, type PersonChoice } from './persons';
import type { AccountViewerRights } from './viewerRights';
import { appEnv } from '../config/env';

interface Props {
  apiClient: AxiosInstance;
  /** Die Rechte des Betrachters aus GET /api/me ({@link accountViewerRights}). */
  rights: AccountViewerRights;
  /** Schulname auf der Einladungskarte; Standard `VITE_APP_NAME`. */
  schoolName?: string;
  /** Web-Origin fuer den QR-Link der Einladungskarte; Standard `window.location.origin`. */
  origin?: string;
}

interface InvitationResponse {
  account: AccountRow;
  /** Nur bei Einladung ohne E-Mail und nur in dieser Antwort. */
  invite_code: string | null;
  /** ISO 8601, bis wann die Einladung gilt; null, wenn der Anmeldedienst es nicht nennt. */
  invite_expires_at?: string | null;
}

/** Verstaendliche Texte fuer die Fehlercodes der API (`{error, code}`). */
const ERROR_TEXT: Record<string, string> = {
  username_taken: 'Dieser Anmeldename ist schon vergeben. Bitte wählen Sie einen anderen.',
  email_taken: 'Diese E-Mail-Adresse gehört schon zu einem anderen Konto.',
  already_active: 'Dieses Konto ist schon aktiv und kann nicht erneut eingeladen werden.',
  account_inactive: 'Dieses Konto ist deaktiviert und kann nicht eingeladen werden.',
  account_not_found: 'Dieses Konto gibt es nicht mehr.',
  identifier_required: 'Bitte geben Sie eine E-Mail-Adresse oder einen Anmeldenamen an.',
  invalid_email: 'Die E-Mail-Adresse ist ungültig.',
  invalid_username: 'Der Anmeldename ist ungültig. Erlaubt sind 3 bis 64 Zeichen: Kleinbuchstaben, Ziffern, Punkt, Unterstrich und Bindestrich.',
  username_login_disabled: 'Konten ohne E-Mail-Adresse sind an dieser Schulinstanz nicht eingerichtet. Bitte geben Sie eine E-Mail-Adresse an.',
  account_disabled: 'Dieses Konto ist deaktiviert und kann nicht eingeladen werden.',
  invalid_request: 'Die Anfrage wurde abgelehnt. Bitte prüfen Sie Ihre Angaben.',
  forbidden: 'Dafür fehlt Ihnen das erforderliche Recht.',
  schuladmin_protected: 'Das Schuladmin-Konto lädt nur der Betreiber auf dem Server neu ein.',
  schuladmin_required: 'Konten mit der Rolle Admin lädt nur der Schuladmin neu ein.',
  auth_unavailable: 'Der Anmeldedienst ist gerade nicht erreichbar. Es wurde nichts angelegt; bitte versuchen Sie es gleich noch einmal.',
  ...PERSON_ERROR_TEXT
};

/** Eine Einladung, die auf die Entscheidung zum Dublettenhinweis wartet (Ticket #99). */
interface PendingInvitation {
  email: string;
  loginName: string;
  person: Extract<PersonChoice, { kind: 'new' }>;
  clearForm: () => void;
  candidates: PersonCandidate[];
}

function describeFailure(err: unknown): string {
  const code = errorCode(err);
  return (code !== undefined && ERROR_TEXT[code]) || 'Die Einladung konnte nicht gesendet werden. Bitte versuchen Sie es erneut.';
}

/** Daten der Einladungskarte zu einem Einladungscode der Antwort. */
function cardFor(data: InvitationResponse, code: string): InvitationCardData {
  return { loginName: data.account.login_name, code, validUntil: data.invite_expires_at };
}

/**
 * Seite „Konten“: laedt die Liste und fuehrt Einladen und erneut Einladen aus; Formular ({@link InvitationForm}), Karte
 * ({@link InvitationCardPanel}) und Liste ({@link AccountList}) sind eigene Bausteine, die Detailansicht ({@link AccountDetail})
 * ersetzt die Seite, solange ein Konto geoeffnet ist.
 */
export default function AccountsPage({ apiClient, rights, schoolName = appEnv.appName, origin = window.location.origin }: Props) {
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Der Einladungscode lebt nur hier im Speicher: nach Schliessen oder der naechsten Aktion ist er weg.
  const [card, setCard] = useState<InvitationCardData | null>(null);
  const [pending, setPending] = useState<PendingInvitation | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const response = await apiClient.get<{ accounts: AccountRow[] }>('/api/accounts');
      setAccounts(response.data.accounts);
    } catch {
      setLoadError(true);
    }
  }, [apiClient]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<string>, onDuplicate?: (candidates: PersonCandidate[]) => void) {
    setBusy(true);
    setNotice(null);
    setError(null);
    setCard(null);
    setPending(null);
    try {
      setNotice(await action());
      await load();
    } catch (err) {
      const candidates = duplicateCandidates(err);
      if (candidates !== null && onDuplicate) {
        onDuplicate(candidates);
      } else {
        setError(describeFailure(err));
      }
    } finally {
      setBusy(false);
    }
  }

  const invite = (address: string, name: string, person: PersonChoice, clearForm: () => void) =>
    void run(
      async () => {
        const body = { ...(address && { email: address }), ...(name && { login_name: name }), ...personBody(person) };
        const { data } = await apiClient.post<InvitationResponse>('/api/accounts/invitations', body);
        clearForm();
        const who = data.account.person ? ` (${choiceName({ kind: 'existing', person: data.account.person })})` : '';
        if (data.invite_code) {
          setCard(cardFor(data, data.invite_code));
          return `Einladung für ${data.account.login_name}${who} erstellt.`;
        }
        return `Einladung an ${data.account.email ?? data.account.login_name}${who} gesendet.`;
      },
      person.kind === 'new' ? (candidates) => setPending({ email: address, loginName: name, person, clearForm, candidates }) : undefined,
    );

  const reinvite = (account: AccountRow) =>
    void run(async () => {
      const { data } = await apiClient.post<InvitationResponse>(`/api/accounts/${account.id}/reinvite`);
      if (data.invite_code) {
        setCard(cardFor(data, data.invite_code));
      }
      return `Erneut eingeladen: ${account.email ?? account.login_name}. Die vorige Einladung ist ungültig.`;
    });

  if (detailId !== null) {
    return <AccountDetail apiClient={apiClient} accountId={detailId} rights={rights} onBack={() => setDetailId(null)} />;
  }

  return (
    <main className="content">
      <h1>Konten</h1>
      {rights.invite && <InvitationForm apiClient={apiClient} busy={busy} onInvite={invite} />}
      {pending && (
        <DuplicateHint
          candidates={pending.candidates}
          busy={busy}
          onTakeExisting={(person) => invite(pending.email, pending.loginName, { kind: 'existing', person }, pending.clearForm)}
          onCreateAnyway={() => invite(pending.email, pending.loginName, { ...pending.person, allowDuplicate: true }, pending.clearForm)}
          onCancel={() => setPending(null)}
        />
      )}
      {notice && <p role="status">{notice}</p>}
      {card && <InvitationCardPanel card={card} schoolName={schoolName} origin={origin} onClose={() => setCard(null)} />}
      {error && <p role="alert">{error}</p>}
      <Card>
        {loadError && (
          <>
            <p role="alert">Die Konten konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void load()}>Erneut laden</Button>
          </>
        )}
        {!loadError && accounts === null && <p>Konten werden geladen …</p>}
        {accounts !== null && accounts.length === 0 && !loadError && <p>Es gibt noch keine Konten.</p>}
        {accounts !== null && accounts.length > 0 && (
          <AccountList accounts={accounts} rights={rights} busy={busy} onOpen={(account) => setDetailId(account.id)} onReinvite={reinvite} />
        )}
      </Card>
    </main>
  );
}
