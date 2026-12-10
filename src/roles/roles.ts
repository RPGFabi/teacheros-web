import { errorCode } from '../api/errors';

/** Ob der Betrachter eine Aktion ausfuehren darf; gesperrt mit Code und deutscher Begruendung der API. */
export interface Outcome {
  allowed: boolean;
  code: string | null;
  reason: string | null;
}

/** Aktionen auf einer Rolle (Review #11): bearbeiten, loeschen oder das MFA-Merkmal aendern. */
export const ROLE_MANAGEMENT_ACTIONS = ['edit', 'delete', 'set_mfa'] as const;
export type RoleManagementAction = (typeof ROLE_MANAGEMENT_ACTIONS)[number];

/** Schutzstufen der Rollen (ADR 0002 B4, Nachtrag #11); die Regeln dazu liegen in der API. */
export const ROLE_PROTECTIONS = ['wildcard', 'protected', 'standard', 'custom'] as const;
export type RoleProtection = (typeof ROLE_PROTECTIONS)[number];

export interface RoleAction extends Outcome {
  action: RoleManagementAction;
}

/** Ob ein noch fehlendes Recht der Rolle (bzw. einer neuen Rolle) hinzugefuegt werden darf. */
export interface PermissionGrant extends Outcome {
  permission: string;
}

/** Block `create` von `GET /api/roles`: darf der Betrachter Rollen anlegen, und welche Rechte darf er ihnen geben? */
export interface CreateAction extends Outcome {
  permission_actions: PermissionGrant[];
}

export interface RolesResponse {
  roles: RoleRow[];
  create: CreateAction;
}

/** Rolle laut `GET /api/roles` (Ticket #32). Wildcard-Rollen kommen als `all_permissions`; `*` gibt es hier nie. */
export interface RoleRow {
  id: string;
  /** Technischer Schluessel; bei Standardrollen fest (`lehrkraft`), bei eigenen Rollen zufaellig. */
  key: string;
  name: string;
  description: string | null;
  /** Rechte-Schluessel; bei `all_permissions` der aufgeloeste Katalog. */
  permissions: string[];
  all_permissions: boolean;
  requires_mfa: boolean;
  protection: RoleProtection;
  account_count: number;
  /** Was der Betrachter an dieser Rolle tun darf, mit Begruendung bei einem Nein (die Regeln liegen in der API). */
  actions: RoleAction[];
  /** Je Recht, das die Rolle noch nicht hat: darf der Betrachter es hinzufuegen? */
  permission_actions: PermissionGrant[];
}

/** Recht laut `GET /api/permissions`: deutscher Name und Gruppe. */
export interface CatalogEntry {
  key: string;
  name: string;
  group: string;
}

/** Anzeigetexte der Schutzstufen; unbekannte Werte erscheinen unveraendert. */
const PROTECTION_LABEL: Record<RoleProtection, string> = {
  wildcard: 'Alle Rechte fest',
  protected: 'Rechte fest',
  standard: 'Standardrolle',
  custom: 'Eigene Rolle'
};

export function protectionLabel(protection: RoleProtection): string {
  return PROTECTION_LABEL[protection] ?? protection;
}

/** Die Auskunft der API zu einer Aktion auf der Rolle; fehlt sie, gilt die Aktion als gesperrt ({@link blockedReason}). */
export function roleAction(role: RoleRow, action: RoleManagementAction): RoleAction | undefined {
  return role.actions.find((entry) => entry.action === action);
}

/** Deutscher Name eines Rechts aus dem Katalog; ohne Eintrag der Schluessel. */
export function permissionName(catalog: CatalogEntry[], key: string): string {
  return catalog.find((entry) => entry.key === key)?.name ?? key;
}

/** Rechte nach Katalog-Gruppe, in Katalogreihenfolge (Gruppen in der Reihenfolge ihres ersten Rechts). */
export function groupCatalog(catalog: CatalogEntry[]): { group: string; entries: CatalogEntry[] }[] {
  const groups: { group: string; entries: CatalogEntry[] }[] = [];
  for (const entry of catalog) {
    const existing = groups.find((g) => g.group === entry.group);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groups.push({ group: entry.group, entries: [entry] });
    }
  }
  return groups;
}

/** Verstaendliche Texte fuer die Fehlercodes der Rollen-Schreibwege (`{error, code}`, Ticket #33). */
const ERROR_TEXT: Record<string, string> = {
  forbidden: 'Dafür fehlt Ihnen das Recht „Rollen verwalten“.',
  permission_not_held: 'Sie können nur Rechte vergeben, die Sie selbst besitzen.',
  self_escalation: 'Eine Rolle, die Sie selbst innehaben, können Sie nicht erweitern.',
  role_protected: 'Diese Rolle ist geschützt: Standardrollen lassen sich nicht löschen, Schuladmin und Schüler/in nicht bearbeiten, und das MFA-Merkmal einer Standardrolle ist fest.',
  role_in_use: 'Die Rolle ist noch Konten zugewiesen und lässt sich nicht löschen.',
  role_not_found: 'Diese Rolle gibt es nicht mehr. Die Liste wurde neu geladen.',
  invalid_request: 'Die Angaben wurden abgelehnt. Bitte prüfen Sie Name, Beschreibung und Rechte.'
};

export function describeRoleFailure(err: unknown, fallback: string): string {
  const code = errorCode(err);
  return (code !== undefined && ERROR_TEXT[code]) || fallback;
}

const UNAVAILABLE = 'Diese Aktion ist nicht möglich.';

/** Begruendung, warum eine Aktion gesperrt ist (aus der API); `null` = erlaubt. Fehlt die Auskunft, gilt die Aktion als gesperrt. */
export function blockedReason(outcome: Outcome | undefined): string | null {
  if (outcome === undefined) {
    return UNAVAILABLE;
  }
  return outcome.allowed ? null : (outcome.reason ?? UNAVAILABLE);
}
