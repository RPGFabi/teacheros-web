import type { AccountAccess, AccountActionName, PermissionOverrideAction, RoleAssignmentAction } from './access';

const SYNC_PENDING_NOTICE = 'Der Abgleich mit dem Anmeldedienst ist noch offen; wiederholen Sie ihn im Abschnitt „Konto“.';
const REVOCATION_PENDING_NOTICE = 'Sitzungen beendet. Der Anmeldedienst hat das noch nicht bestätigt; bis dahin lehnt die Anwendung jede Anfrage des Kontos ab. Wiederholen Sie den Abgleich im Abschnitt „Konto“.';
const TOTP_RESET_DONE_NOTICE = 'TOTP zurückgesetzt. Alle Sitzungen des Kontos sind beendet; die Person muss TOTP neu einrichten.';
const TOTP_RESET_PENDING_NOTICE = 'TOTP zurückgesetzt. Der Anmeldedienst hat das noch nicht bestätigt; bis dahin lehnt die Anwendung jede Anfrage des Kontos ab. Wiederholen Sie den Abgleich im Abschnitt „Konto“.';

const hasOpenCall = (data: AccountAccess, operation: string) => data.account.open_calls?.some((call) => call.operation === operation) ?? false;

/** Bestaetigungsdialog einer Aktion; Titel mit dem Namen des Kontos. */
export interface ConfirmText {
  title: (accountName: string) => string;
  description: string;
  confirmText: string;
}

/**
 * Was die Kontodetailansicht zu einer Aktion am Konto zeigt und aufruft (Ticket #37: eine neue Kontoaktion wird hier beschrieben).
 * Ob die Aktion erlaubt ist, sagt die API in `account_actions`; gesperrt bleibt sie mit Begruendung sichtbar.
 */
export interface AccountActionSpec {
  /** Letzter Teil der Route `POST /api/accounts/{id}/<path>`. */
  path: string;
  /** Ueberschrift des Abschnitts; ohne steht die Aktion direkt unter „Konto“. */
  title?: string;
  /** Erklaerung ueber der Schaltflaeche. */
  text?: string;
  label: string;
  hintId: string;
  /** Mit Bestaetigungsdialog vor dem Ausfuehren. */
  confirm?: ConfirmText;
  /** Meldung nach Erfolg; die Antwort ist die neue Lesesicht. */
  done: (data: AccountAccess) => string;
  /** Die Aktion steht immer da, auch wenn die API sie nicht nennt (dann gesperrt); sonst nur, wenn die API sie anbietet. */
  alwaysShown?: boolean;
  /** Der Abschnitt nennt die offenen Aufrufe an den Anmeldedienst und erscheint nur, solange einer offen ist. */
  showsOpenCalls?: boolean;
}

export const ACCOUNT_ACTION_SPECS: Record<AccountActionName, AccountActionSpec> = {
  deactivate: {
    path: 'deactivate',
    text: 'Eine Deaktivierung beendet laufende Sitzungen sofort, die Person kann sich nicht mehr anmelden. Rollen und Rechte bleiben erhalten.',
    label: 'Deaktivieren …',
    hintId: 'deactivate-hint',
    alwaysShown: true,
    confirm: {
      title: (name) => `Konto „${name}“ deaktivieren?`,
      description: 'Die Person kann sich nicht mehr anmelden, laufende Sitzungen enden sofort. Konto, Rollen und Daten bleiben erhalten; die Verwaltung kann das Konto später reaktivieren.',
      confirmText: 'Deaktivieren'
    },
    done: (data) => (data.account.open_calls?.length ? `Konto deaktiviert. ${SYNC_PENDING_NOTICE}` : 'Konto deaktiviert.')
  },
  revoke_sessions: {
    path: 'revoke-sessions',
    title: 'Sitzungen beenden',
    text: 'Beendet alle Sitzungen des Kontos auf allen Geräten, etwa nach einem Geräteverlust. Das Konto bleibt aktiv; die Person meldet sich danach neu an.',
    label: 'Sitzungen beenden …',
    hintId: 'revoke-hint',
    confirm: {
      title: (name) => `Sitzungen von „${name}“ beenden?`,
      description: 'Alle Sitzungen des Kontos enden sofort, auch auf anderen Geräten. Das Konto bleibt aktiv, Rollen und Daten bleiben erhalten; die Person muss sich neu anmelden.',
      confirmText: 'Sitzungen beenden'
    },
    done: (data) => (hasOpenCall(data, 'revoke_sessions') ? REVOCATION_PENDING_NOTICE : 'Alle Sitzungen beendet.')
  },
  reset_totp: {
    path: 'reset-totp',
    title: 'TOTP zurücksetzen',
    text: 'Setzt den zweiten Faktor (TOTP) des Kontos zurück, etwa wenn Gerät und Recovery-Codes verloren sind. Alle Sitzungen enden; die Person muss TOTP danach neu einrichten.',
    label: 'TOTP zurücksetzen …',
    hintId: 'reset-totp-hint',
    confirm: {
      title: (name) => `TOTP von „${name}“ zurücksetzen?`,
      description: 'Die Person muss TOTP neu einrichten.',
      confirmText: 'TOTP zurücksetzen'
    },
    done: (data) => (hasOpenCall(data, 'reset_totp') ? TOTP_RESET_PENDING_NOTICE : TOTP_RESET_DONE_NOTICE)
  },
  reactivate: {
    path: 'reactivate',
    title: 'Konto reaktivieren',
    text: 'Die Person kann sich danach wieder anmelden. Frühere Sitzungen bleiben beendet: Die Person muss sich danach neu anmelden.',
    label: 'Reaktivieren',
    hintId: 'reactivate-hint',
    done: () => 'Konto reaktiviert.'
  },
  resync_login: {
    path: 'resync-login',
    title: 'Abgleich mit dem Anmeldedienst offen',
    label: 'Abgleich wiederholen',
    hintId: 'resync-hint',
    showsOpenCalls: true,
    done: () => 'Abgleich mit dem Anmeldedienst nachgeholt.'
  }
};

/** Reihenfolge der Abschnitte unter „Konto“. */
export const ACCOUNT_ACTION_DISPLAY_ORDER: readonly AccountActionName[] = ['deactivate', 'revoke_sessions', 'reset_totp', 'reactivate', 'resync_login'];

/** Rollen vergeben und entziehen (Ticket #34): Beschriftung, Route und Meldung je Aktion. */
export const ROLE_ASSIGNMENT_SPECS: Record<
  RoleAssignmentAction,
  { button: string; label: string; held: boolean; request: (roleId: string) => { path: string; body?: unknown }; done: (roleName: string) => string }
> = {
  assign: {
    button: 'Hinzufügen',
    label: 'Rolle hinzufügen',
    held: false,
    request: (roleId) => ({ path: 'roles', body: { role_id: roleId } }),
    done: (roleName) => `Rolle ${roleName} vergeben.`
  },
  revoke: {
    button: 'Entziehen',
    label: 'Rolle entziehen',
    held: true,
    request: (roleId) => ({ path: `roles/${roleId}/revoke` }),
    done: (roleName) => `Rolle ${roleName} entzogen.`
  }
};

/** Einzelrechte (Ticket #36): Beschriftung und Meldung je Aktion; die Route ist `permissions/<aktion>`. */
export const PERMISSION_OVERRIDE_SPECS: Record<PermissionOverrideAction, { button: string; label: string; done: string }> = {
  grant: { button: 'Gewähren', label: 'Einzelrecht gewähren', done: 'gewährt' },
  withdraw: { button: 'Entziehen', label: 'Einzelrecht entziehen', done: 'entzogen' },
  clear: { button: 'Zurücksetzen', label: 'Einzelrecht zurücksetzen', done: 'zurückgesetzt' }
};
