import type { Me } from '../account/AccountPage';
import { ACCOUNT_DETAIL_PERMISSIONS, hasPermission } from '../account/permissions';

/**
 * Was der Betrachter in der Kontenverwaltung darf, aus GET /api/me (Ticket #37: ein Objekt statt einzelner Schalter durch App,
 * Konten-Seite und Kontodetail). Die API prueft dieselben Rechte; hier entscheidet es nur, was die Oberflaeche anbietet.
 */
export interface AccountViewerRights {
  /** `accounts.invite`: Einladen und erneut Einladen. */
  invite: boolean;
  /** `accounts.view` und eines der Rechte aus {@link ACCOUNT_DETAIL_PERMISSIONS}: ohne beides gibt es keine Detailansicht (die API verweigert sie). */
  viewAccess: boolean;
  /** `roles.assign`: ohne es sind Vergeben und Entziehen in der Detailansicht gesperrt (sichtbar, mit Begruendung). */
  assignRoles: boolean;
  /** `permissions.assign`: ohne es sind Einzelrechte in der Detailansicht gesperrt (sichtbar, mit Begruendung). */
  assignPermissions: boolean;
}

export const NO_ACCOUNT_RIGHTS: AccountViewerRights = { invite: false, viewAccess: false, assignRoles: false, assignPermissions: false };

export function accountViewerRights(me: Me | null): AccountViewerRights {
  return {
    invite: hasPermission(me, 'accounts.invite'),
    viewAccess: hasPermission(me, 'accounts.view') && ACCOUNT_DETAIL_PERMISSIONS.some((permission) => hasPermission(me, permission)),
    assignRoles: hasPermission(me, 'roles.assign'),
    assignPermissions: hasPermission(me, 'permissions.assign')
  };
}
