import type { Me } from './AccountPage';

/** Die drei Verwaltungsrechte (ADR 0002 B4): mit einem davon sind Rollen und Zuweisungen lesbar. */
export const ADMINISTRATION_PERMISSIONS = ['roles.manage', 'roles.assign', 'permissions.assign'];

/**
 * Zusaetzlich zu `accounts.view` oeffnet eines dieser Rechte das Kontodetail: die drei Verwaltungsrechte, `accounts.deactivate`,
 * `accounts.revoke_sessions`, `accounts.reset_mfa` oder `accounts.link_person` (Umhaengen auf eine andere Person, Ticket #99) oder `accounts.reset_password` (Passwort-Reset per Code, Ticket #30).
 */
export const ACCOUNT_DETAIL_PERMISSIONS = [...ADMINISTRATION_PERMISSIONS, 'accounts.deactivate', 'accounts.revoke_sessions', 'accounts.reset_mfa', 'accounts.link_person', 'accounts.reset_password'];

/** Hat das angemeldete Konto das Recht? Die API liefert die fertige Rechte-Liste; hier wird nur nachgeschlagen. */
export function hasPermission(me: Me | null, permission: string): boolean {
  return (me?.permissions ?? []).includes(permission);
}
