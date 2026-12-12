import { Fragment, useCallback, useEffect, useState } from 'react';
import { Button, Card, ConfirmDialog } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { SYNC_PENDING_LABEL, statusLabel } from '../account/status';
import type { AccountAccess, PermissionAction, RoleAction } from './access';
import { errorCode } from '../api/errors';
import DuplicateHint from './DuplicateHint';
import PersonPicker from './PersonPicker';
import PasswordReset from './PasswordReset';
import {
  choiceName,
  duplicateCandidates,
  isCompleteChoice,
  PERSON_ERROR_TEXT,
  personBody,
  personName,
  type PersonCandidate,
  type PersonChoice
} from './persons';
import { ACCOUNT_ACTION_NAMES, ACCOUNT_ACTION_SPECS, type AccountActionName, PERMISSION_OVERRIDE_SPECS, ROLE_ASSIGNMENT_SPECS } from './accountActions';
import EffectivePermissions, { PermissionSources } from './EffectivePermissions';
import { describeFailure, loadFailureText, openCallText, syncRejectionText, type Flow } from './errorText';
import type { AccountViewerRights } from './viewerRights';
import { Hint, LoadError, Page } from '../shared/page/Page';

interface Props {
  apiClient: AxiosInstance;
  accountId: string;
  /** Die Rechte des Betrachters; ohne `assignRoles` bzw. `assignPermissions` sind Rollen bzw. Einzelrechte gesperrt (sichtbar, mit Begruendung). */
  rights: Pick<AccountViewerRights, 'assignRoles' | 'assignPermissions'>;
  onBack: () => void;
}

const NO_OPEN_CALLS: never[] = [];
const NOT_ALLOWED = 'Diese Aktion ist nicht erlaubt.';
const NO_RIGHT_REASON = 'Dafür fehlt Ihnen das Recht „Rollen vergeben und entziehen“.';
const NO_PERMISSION_RIGHT_REASON = 'Dafür fehlt Ihnen das Recht „Einzelrechte vergeben und entziehen“.';

/** Warum eine Aktion gesperrt ist (Begruendung der API); null, wenn sie erlaubt ist. */
const blockedReason = (action: { allowed: boolean; reason: string | null } | undefined) => (action?.allowed ? null : (action?.reason ?? NOT_ALLOWED));

/** Eine Aktion als Schaltflaeche; gesperrt bleibt sie sichtbar, mit ihrer Begruendung als Beschreibung darunter. */
function ActionButton({ hintId, label, ariaLabel, blocked, busy, onClick }: {
  hintId: string;
  label: string;
  ariaLabel?: string;
  blocked: string | null;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <>
      <Button variant="secondary" disabled={busy || blocked !== null} aria-label={ariaLabel} aria-describedby={blocked ? hintId : undefined} onClick={onClick}>
        {label}
      </Button>
      {blocked && (
        <small id={hintId} style={{ display: 'block' }}>
          {blocked}
        </small>
      )}
    </>
  );
}

/**
 * Detailansicht eines Kontos (Ticket #34): Rollen einzeln hinzufuegen und entziehen, effektive Rechte mit Herkunft.
 * Welche Aktion erlaubt ist, entscheidet die API (`role_actions`); nicht erlaubte Aktionen bleiben sichtbar und
 * deaktiviert, mit Begruendung. Jede Antwort der API ist die neue Sicht; nach einem Fehler wird sie neu geladen.
 * Einzelrechte (Ticket #36) folgen demselben Muster ueber `permission_actions`: ein Abschnitt mit allen Katalogrechten,
 * je Recht die eine moegliche Aktion (gewaehren, entziehen, zuruecksetzen). Die Sonderregel zu Schuladmin und Admin (Ticket #98,
 * `schuladmin_protected`, `schuladmin_required`) kommt als gesperrte Aktion mit Begruendung in `role_actions` und `account_actions`.
 * Konto deaktivieren (Ticket #41): „Deaktivieren …“ mit Bestaetigungsdialog; ob die Aktion erlaubt ist, sagt die API in
 * `account_actions` (auch das Recht `accounts.deactivate` und die Regeln), sonst bleibt sie gesperrt sichtbar.
 * Reaktivierung (Ticket #43): bei einem deaktivierten Konto steht im Abschnitt „Konto“ „Reaktivieren“ (Aktion `reactivate`,
 * gesperrt sichtbar mit Begruendung); die API ruft zuerst den Anmeldedienst, bei Fehlschlag bleibt das Konto deaktiviert.
 * Sitzungen beenden (Ticket #48): „Sitzungen beenden …“ mit Bestaetigungsdialog im Abschnitt „Konto“ (Aktion `revoke_sessions`, gesperrt
 * sichtbar mit Begruendung); das Konto bleibt aktiv, nur alle Sitzungen enden. Ist der Anmeldedienst nicht erreichbar, bleibt der
 * Widerruf als offener Aufruf bestehen (`open_calls`) und die Ansicht nennt das.
 * TOTP zuruecksetzen (Ticket #49): „TOTP zurücksetzen …“ mit Bestaetigungsdialog im Abschnitt „Konto“ (Aktion `reset_totp`, auch bei deaktivierten
 * Konten; gesperrt sichtbar mit Begruendung); der Dialog nennt, dass die Person TOTP neu einrichten muss. Ob TOTP eingerichtet ist, zeigt die Ansicht nicht.
 * Was die Ansicht je Aktion am Konto zeigt und aufruft, steht in `accountActions.ts` (Ticket #37); die Aktionen mit Bestaetigung teilen
 * sich einen Dialog (`confirming`); Schaltflaeche und Begruendung zeigt `ActionButton`.
 * Abgleich mit dem Anmeldedienst (Tickets #42, #47): ist ein Aufruf dort noch offen (`open_calls`, z. B. die Deaktivierung), steht im
 * Abschnitt „Konto“ je offenem Aufruf ein Satz mit dem Grund der Ablehnung und einmal „Abgleich wiederholen“ (Aktion
 * `resync_login`, holt alle nach; gesperrt sichtbar ohne Recht).
 * Person (Ticket #99): Die Ansicht nennt die Person des Kontos und bietet „Auf andere Person umhängen …“ an (`person_action`, gesperrt
 * sichtbar mit Begründung): eine vorhandene Person wählen oder eine neue anlegen, mit Dublettenhinweis und Bestätigung, weil dabei alle
 * Sitzungen des Kontos enden. Ein Lösen ohne neue Person gibt es nicht.
 */
export default function AccountDetail({ apiClient, accountId, rights, onBack }: Props) {
  const [access, setAccess] = useState<AccountAccess | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<AccountActionName | null>(null);
  const [relinking, setRelinking] = useState(false);
  const [newPerson, setNewPerson] = useState<PersonChoice | null>(null);
  const [confirmRelink, setConfirmRelink] = useState<PersonChoice | null>(null);
  const [duplicates, setDuplicates] = useState<PersonCandidate[] | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setAccess((await apiClient.get<AccountAccess>(`/api/accounts/${accountId}/access`)).data);
    } catch (err) {
      setLoadError(loadFailureText(err));
    }
  }, [apiClient, accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Der gemeinsame Ablauf jeder Aenderung: die Antwort der API ist die neue Sicht; bei einem Fehler erscheint der Text zur
   * Aktion und die Sicht wird neu geladen.
   */
  async function perform(flow: Flow, request: () => Promise<AccountAccess>, done: (data: AccountAccess) => string) {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const data = await request();
      setAccess(data);
      setNotice(done(data));
    } catch (err) {
      setError(describeFailure(err, flow));
      await load();
    } finally {
      setBusy(false);
    }
  }

  const post = async (suffix: string, body?: unknown) => (await apiClient.post<AccountAccess>(`/api/accounts/${accountId}/${suffix}`, body)).data;

  const change = (role: RoleAction) => {
    const spec = ROLE_ASSIGNMENT_SPECS[role.action];
    const { path, body } = spec.request(role.role_id);
    return perform('assign', () => post(path, body), () => spec.done(role.role_name));
  };

  const changePermission = (item: PermissionAction) =>
    perform('assign', () => post(`permissions/${item.action}`, { permission: item.permission }), () => `Einzelrecht „${item.name}“ ${PERMISSION_OVERRIDE_SPECS[item.action].done}.`);

  const runAccountAction = (name: AccountActionName) => {
    const spec = ACCOUNT_ACTION_SPECS[name];
    return perform(name, () => post(spec.path), spec.done);
  };

  /** Hängt das Konto auf die gewählte Person um; bei einem Dublettenhinweis wartet die Ansicht auf die Entscheidung. */
  const relink = async (choice: PersonChoice) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    setDuplicates(null);
    try {
      const data = await post('person', personBody(choice));
      setAccess(data);
      setRelinking(false);
      setNewPerson(null);
      setNotice(`Das Konto gehört jetzt zu ${personName(data.account.person)}. Alle Sitzungen des Kontos sind beendet.`);
    } catch (err) {
      const candidates = duplicateCandidates(err);
      if (candidates !== null) {
        setDuplicates(candidates);
      } else {
        const code = errorCode(err);
        setError((code !== undefined && PERSON_ERROR_TEXT[code]) || describeFailure(err, 'assign'));
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const back = <Button variant="secondary" onClick={onBack}>Zurück zur Kontenliste</Button>;

  if (loadError) {
    return (
      <main className="content pw-page">
        <p>{back}</p>
        <LoadError message={loadError} onRetry={() => void load()} />
      </main>
    );
  }
  if (access === null) {
    return (
      <main className="content pw-page">
        <Hint>Konto wird geladen …</Hint>
      </main>
    );
  }

  // Rollen und Rechte liefert die API nur mit einem der drei Verwaltungsrechte; sonst zeigt die Ansicht nur das Konto.
  const { permissions, role_actions: roleActions, permission_actions: permissionActions } = access;
  const showsAccess = permissions !== undefined && roleActions !== undefined && permissionActions !== undefined;
  // Eine Rollenaktion, die diese Ansicht nicht kennt, wird uebersprungen (wie vor Ticket #37), statt die Ansicht abzubrechen.
  const knownRoleActions = (roleActions ?? []).filter((a) => Object.prototype.hasOwnProperty.call(ROLE_ASSIGNMENT_SPECS, a.action));
  const held = knownRoleActions.filter((a) => ROLE_ASSIGNMENT_SPECS[a.action].held);
  const available = knownRoleActions.filter((a) => !ROLE_ASSIGNMENT_SPECS[a.action].held);

  const roleRow = (role: RoleAction) => {
    const blocked = !rights.assignRoles ? NO_RIGHT_REASON : blockedReason(role);
    const spec = ROLE_ASSIGNMENT_SPECS[role.action];
    return (
      <li key={role.role_id}>
        <strong>{role.role_name}</strong>{' '}
        <ActionButton
          hintId={`role-hint-${role.role_id}`}
          label={spec.button}
          ariaLabel={`${spec.label}: ${role.role_name}`}
          blocked={blocked}
          busy={busy}
          onClick={() => void change(role)}
        />
      </li>
    );
  };

  const action = (name: AccountActionName) => access.account_actions.find((a) => a.action === name);
  const openCalls = access.account.open_calls ?? NO_OPEN_CALLS;
  const accountName = access.account.email ?? access.account.login_name;
  const dialog = confirming ? ACCOUNT_ACTION_SPECS[confirming].confirm : undefined;
  const person = access.account.person;
  const personAction = access.person_action;
  const accessId = access.account.id;
  // Den Passwort-Reset (Ticket #30) zeigt die Ansicht nur, wenn er für dieses Konto in Frage kommt: nicht ohne Recht und nicht bei E-Mail-Konten.
  const resetCode = access.password_reset_action?.code;
  const showsPasswordReset = resetCode !== 'forbidden' && resetCode !== 'account_has_email';

  const personSection = (
    <section aria-label="Person">
      <h2>Person</h2>
      <p>{person ? personName(person) : 'Ohne Person (technisches Schuladmin-Konto)'}</p>
      {personAction && !relinking && (
        <ActionButton
          hintId="person-hint"
          label="Auf andere Person umhängen …"
          blocked={blockedReason(personAction)}
          busy={busy}
          onClick={() => setRelinking(true)}
        />
      )}
      {relinking && (
        <>
          <p>Wählen Sie die richtige Person für dieses Konto. Rollen und Rechte bleiben, alle Sitzungen des Kontos enden sofort.</p>
          <PersonPicker apiClient={apiClient} idPrefix="relink" value={newPerson} onChange={setNewPerson} busy={busy} />
          <p>
            <Button variant="secondary" disabled={busy || !isCompleteChoice(newPerson)} onClick={() => isCompleteChoice(newPerson) && setConfirmRelink(newPerson)}>
              Umhängen …
            </Button>{' '}
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRelinking(false);
                setNewPerson(null);
                setDuplicates(null);
              }}
            >
              Abbrechen
            </Button>
          </p>
        </>
      )}
      {duplicates && newPerson?.kind === 'new' && (
        <DuplicateHint
          candidates={duplicates}
          busy={busy}
          onTakeExisting={(existing) => void relink({ kind: 'existing', person: existing })}
          onCreateAnyway={() => void relink({ ...newPerson, allowDuplicate: true })}
          onCancel={() => setDuplicates(null)}
        />
      )}
    </section>
  );

  /** Ein Abschnitt unter „Konto“ je Aktion ({@link ACCOUNT_ACTION_SPECS}): nur, wenn die API die Aktion anbietet, ausser bei `alwaysShown`. */
  const accountActionSection = (name: AccountActionName) => {
    const spec = ACCOUNT_ACTION_SPECS[name];
    const entry = action(name);
    if ((entry === undefined && !spec.alwaysShown) || (spec.showsOpenCalls && openCalls.length === 0)) {
      return null;
    }
    return (
      <Fragment key={name}>
        {spec.title && <h3>{spec.title}</h3>}
        {spec.text && <p>{spec.text}</p>}
        {spec.showsOpenCalls && (
          <ul aria-label="Offene Aufrufe">
            {openCalls.map((call) => (
              <li key={call.operation}>
                {openCallText(call.operation)}
                {call.rejection_code && <> {syncRejectionText(call.rejection_code)}</>}
              </li>
            ))}
          </ul>
        )}
        <ActionButton
          hintId={spec.hintId}
          label={spec.label}
          blocked={blockedReason(entry)}
          busy={busy}
          onClick={() => (spec.confirm ? setConfirming(name) : void runAccountAction(name))}
        />
      </Fragment>
    );
  };

  const permissionRow = (item: PermissionAction) => {
    const row = permissions?.find((p) => p.key === item.permission);
    const blocked = !rights.assignPermissions ? NO_PERMISSION_RIGHT_REASON : blockedReason(item);
    const verb = PERMISSION_OVERRIDE_SPECS[item.action];
    return (
      <tr key={item.permission}>
        <th scope="row">{item.name}</th>
        <td>
          <PermissionSources sources={row?.sources ?? []} />
        </td>
        <td>
          <ActionButton
            hintId={`permission-hint-${item.permission}`}
            label={verb.button}
            ariaLabel={`${verb.label}: ${item.name}`}
            blocked={blocked}
            busy={busy}
            onClick={() => void changePermission(item)}
          />
        </td>
      </tr>
    );
  };

  return (
    <Page title={person ? `${personName(person)} (${accountName})` : accountName} before={<p>{back}</p>}>
      <p>
        Anmeldename {access.account.login_name} · {statusLabel(access.account.status, access.account.inactive_since)}
        {openCalls.some((c) => c.operation !== 'reset_password') ? ` (${SYNC_PENDING_LABEL})` : ''}
        {access.account.password_reset_pending ? ' (Reset unvollständig)' : ''} · Erfordert MFA:{' '}
        {access.account.mfa_required ? 'Ja' : 'Nein'}
      </p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <Card className="pw-card">{personSection}</Card>
      <ConfirmDialog
        open={confirmRelink !== null}
        title={confirmRelink ? `Konto auf ${choiceName(confirmRelink)} umhängen?` : ''}
        description="Alle Sitzungen des Kontos enden sofort; danach meldet sich die Person neu an. Rollen und Rechte bleiben unverändert."
        confirmText="Umhängen"
        variant="danger"
        onConfirm={() => {
          const choice = confirmRelink;
          setConfirmRelink(null);
          if (choice) {
            void relink(choice);
          }
        }}
        onCancel={() => setConfirmRelink(null)}
      />
      <Card className="pw-card">
        <section aria-label="Konto">
          <h2>Konto</h2>
          {ACCOUNT_ACTION_NAMES.map(accountActionSection)}
          {showsPasswordReset && access.password_reset_action && (
            <>
              <h3>Passwort zurücksetzen</h3>
              <p>Für Konten ohne E-Mail-Adresse: Sie erhalten eine Reset-Karte mit einem Code, mit dem die Person ein neues Passwort festlegt.</p>
              <PasswordReset
                apiClient={apiClient}
                accountId={accessId}
                accountName={accountName}
                action={access.password_reset_action}
                pending={access.account.password_reset_pending ?? false}
                onChanged={() => void load()}
              />
            </>
          )}
        </section>
      </Card>
      <ConfirmDialog
        open={dialog !== undefined}
        title={dialog?.title(accountName) ?? ''}
        description={dialog?.description ?? ''}
        confirmText={dialog?.confirmText ?? ''}
        variant="danger"
        onConfirm={() => {
          const name = confirming;
          setConfirming(null);
          if (name) {
            void runAccountAction(name);
          }
        }}
        onCancel={() => setConfirming(null)}
      />
      {showsAccess && (
        <>
        <Card className="pw-card">
          <section aria-label="Rollen">
            <h2>Rollen</h2>
            {held.length === 0 ? <p>Dieses Konto hat keine Rolle.</p> : <ul>{held.map(roleRow)}</ul>}
            {available.length > 0 && (
              <>
                <h3>Weitere Rollen</h3>
                <ul>{available.map(roleRow)}</ul>
              </>
            )}
          </section>
        </Card>
        <Card className="pw-card">
          <section aria-label="Effektive Rechte">
            <h2>Effektive Rechte</h2>
            <EffectivePermissions permissions={permissions ?? []} />
          </section>
        </Card>
        <Card className="pw-card">
          <section aria-label="Einzelrechte">
            <h2>Einzelrechte</h2>
            <p>Einzelrechte gelten zusätzlich zu den Rollen oder entziehen ein Recht trotz Rolle. Konten mit der Rolle Schuladmin, Admin oder Schüler/in haben keine.</p>
            <table className="pw-plain-table">
              <thead>
                <tr>
                  <th scope="col">Recht</th>
                  <th scope="col">Herkunft</th>
                  <th scope="col">Aktion</th>
                </tr>
              </thead>
              <tbody>{(permissionActions ?? []).map(permissionRow)}</tbody>
            </table>
          </section>
        </Card>
        </>
      )}
    </Page>
  );
}
