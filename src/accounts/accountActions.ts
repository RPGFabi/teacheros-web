import type { AccountAccess, PermissionOverrideAction, RoleAssignmentAction } from './access';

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

/** Die Fehlertexte einer Aktion ({@link describeFailure} in `errorText.ts` ergaenzt sie um die Texte, die nicht von der Aktion abhaengen). */
export interface FailureText {
  /** Wenn die Aktion mit einem Code scheitert, den die Tabelle nicht kennt. */
  fallback: string;
  /** `permission_not_held` (P2) heisst je Aktion etwas anderes. */
  permissionNotHeld: string;
  /** `account_not_active` heisst je Aktion etwas anderes; fehlt der Text, gilt der allgemeine. */
  notActive?: string;
  /** Was nach einem Fehler des Anmeldedienstes unveraendert bleibt (Satzanfang ohne Punkt), falls die Aktion ihn aufruft. */
  unchanged?: string;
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
  /** Texte, wenn die Aktion scheitert. */
  failure: FailureText;
  /** Die Aktion steht immer da, auch wenn die API sie nicht nennt (dann gesperrt); sonst nur, wenn die API sie anbietet. */
  alwaysShown?: boolean;
  /** Der Abschnitt nennt die offenen Aufrufe an den Anmeldedienst und erscheint nur, solange einer offen ist. */
  showsOpenCalls?: boolean;
}

/**
 * Die Aktionen am Konto selbst (`account_actions[].action`) mit allem, was die Ansicht zu ihnen braucht. Die Schluessel sind die
 * Namen der Aktionen und ihre Reihenfolge ist die der Abschnitte unter „Konto“: Eine neue Aktion (bisher Tickets #41 `deactivate`,
 * #48 `revoke_sessions`, #49 `reset_totp`, #43 `reactivate`, #42 und #47 `resync_login`) wird nur hier eingetragen.
 */
const SPECS = {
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
    done: (data) => (data.account.open_calls?.length ? `Konto deaktiviert. ${SYNC_PENDING_NOTICE}` : 'Konto deaktiviert.'),
    failure: {
      fallback: 'Das Konto konnte nicht deaktiviert werden. Bitte versuchen Sie es erneut.',
      permissionNotHeld: 'Sie besitzen nicht alle Rechte dieses Kontos und dürfen es deshalb nicht deaktivieren.',
      notActive: 'Nur aktive Konten lassen sich deaktivieren.'
    }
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
    done: (data) => (hasOpenCall(data, 'revoke_sessions') ? REVOCATION_PENDING_NOTICE : 'Alle Sitzungen beendet.'),
    failure: {
      fallback: 'Die Sitzungen konnten nicht beendet werden. Bitte versuchen Sie es erneut.',
      permissionNotHeld: 'Sie besitzen nicht alle Rechte dieses Kontos und dürfen deshalb seine Sitzungen nicht beenden.',
      notActive: 'Nur bei aktiven Konten lassen sich die Sitzungen beenden.'
    }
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
    done: (data) => (hasOpenCall(data, 'reset_totp') ? TOTP_RESET_PENDING_NOTICE : TOTP_RESET_DONE_NOTICE),
    failure: {
      fallback: 'Das TOTP konnte nicht zurückgesetzt werden. Bitte versuchen Sie es erneut.',
      permissionNotHeld: 'Sie besitzen nicht alle Rechte dieses Kontos und dürfen deshalb sein TOTP nicht zurücksetzen.',
      notActive: 'Bei Konten, die noch nicht angenommen wurden, gibt es kein TOTP zurückzusetzen.'
    }
  },
  reactivate: {
    path: 'reactivate',
    title: 'Konto reaktivieren',
    text: 'Die Person kann sich danach wieder anmelden. Frühere Sitzungen bleiben beendet: Die Person muss sich danach neu anmelden.',
    label: 'Reaktivieren',
    hintId: 'reactivate-hint',
    done: () => 'Konto reaktiviert.',
    failure: {
      fallback: 'Das Konto konnte nicht reaktiviert werden. Bitte versuchen Sie es erneut.',
      permissionNotHeld: 'Sie besitzen nicht alle Rechte dieses Kontos und dürfen es deshalb nicht reaktivieren.',
      unchanged: 'Das Konto bleibt deaktiviert'
    }
  },
  resync_login: {
    path: 'resync-login',
    title: 'Abgleich mit dem Anmeldedienst offen',
    label: 'Abgleich wiederholen',
    hintId: 'resync-hint',
    showsOpenCalls: true,
    done: () => 'Abgleich mit dem Anmeldedienst nachgeholt.',
    failure: {
      fallback: 'Der Abgleich konnte nicht wiederholt werden. Bitte versuchen Sie es erneut.',
      permissionNotHeld: 'Sie besitzen nicht alle dafür nötigen Rechte.',
      unchanged: 'Der Abgleich bleibt offen'
    }
  }
} satisfies Record<string, AccountActionSpec>;

/** Name einer Aktion am Konto (`account_actions[].action`); ergibt sich aus den Schluesseln von {@link SPECS}. */
export type AccountActionName = keyof typeof SPECS;

export const ACCOUNT_ACTION_SPECS: Record<AccountActionName, AccountActionSpec> = SPECS;

/** Die Namen der Aktionen in der Reihenfolge der Abschnitte unter „Konto“. */
export const ACCOUNT_ACTION_NAMES = Object.keys(SPECS) as AccountActionName[];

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
