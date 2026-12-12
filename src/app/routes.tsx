import type { Me } from '../account/AccountPage';
import { ADMINISTRATION_PERMISSIONS, hasPermission } from '../account/permissions';
import { isModuleActive, type ModuleId } from './modules';
import type { WorkspaceId } from './navigation';

export type PortalId = 'operations' | 'teacher' | 'teaching' | 'admin' | 'accounts' | 'roles' | 'school-years' | 'classes' | 'subjects' | 'school-settings' | 'teaching-groups' | 'students' | 'inventory' | 'account' | 'timetable' | 'planning' | 'classbook' | 'gradebook' | 'messages' | 'forms' | 'calendar' | 'ice' | 'office';

export interface Portal {
  id: PortalId;
  label: string;
  mobileLabel?: string;
  path: string;
  description: string;
  /** Recht aus GET /api/me, das fuer den Menuepunkt noetig ist; ohne Angabe sieht ihn jedes Konto. */
  requires?: string;
  /** Wie `requires`, aber ein beliebiges der Rechte genuegt (z. B. die drei Verwaltungsrechte der Rollen). */
  requiresAny?: string[];
  /** Modul, zu dem der Menuepunkt gehoert; ohne Angabe `core` (immer aktiv). Inaktive Module sind ausgeblendet. */
  module?: ModuleId;
  /** Vorbereitete Navigation ohne Fachfunktionen oder API-Aufrufe. */
  prepared?: boolean;
  workspaces?: WorkspaceId[];
}

/**
 * Menuepunkte, die das Konto sieht: Modul freigegeben und Recht vorhanden. Wie in der API zuerst das Modul, dann das
 * Recht; beides kommt fertig aus GET /api/me, hier wird nur nachgeschlagen.
 */
export function visiblePortals(me: Me | null, list: Portal[] = portals): Portal[] {
  return list.filter(
    (p) =>
      isModuleActive(me, p.module ?? 'core') &&
      (!p.requires || hasPermission(me, p.requires)) &&
      (!p.requiresAny || p.requiresAny.some((permission) => hasPermission(me, permission)))
  );
}

// Portale laut Source of Truth 17.11. Dazu kommt "Mein Konto" fuer jedes angemeldete Konto.
export const portals: Portal[] = [
  {
    id: 'operations', label: 'Betriebshinweise', path: '#/betrieb',
    description: 'Offene Abgleiche mit dem Anmeldedienst.', requires: 'operations.view'
  },
  {
    id: 'teacher',
    label: 'Lehrkräfteportal',
    path: '#/lehrkraefte',
    description: 'Unterricht, Bewertung und Planung für Lehrkräfte.',
    requires: 'teaching.view'
  },
  {
    id: 'teaching',
    label: 'Mein Unterricht',
    path: '#/unterricht',
    description: 'Ihre heute gültigen Klassenleitungen und Fachgruppen mit ihren Schüler/innen.',
    requires: 'teaching.view'
  },
  {
    id: 'admin',
    label: 'Verwaltungsportal',
    path: '#/verwaltung',
    description: 'Stammdaten, Schuljahre und Organisation für die Schulverwaltung.',
    requiresAny: ['operations.view', 'accounts.view', ...ADMINISTRATION_PERMISSIONS, 'school_years.view', 'classes.view', 'subjects.view', 'school_settings.manage', 'teaching_groups.view', 'students.view']
  },
  {
    id: 'accounts',
    label: 'Konten',
    path: '#/konten',
    description: 'Konten der Schulinstanz.',
    requires: 'accounts.view'
  },
  {
    id: 'roles',
    label: 'Rollen',
    path: '#/rollen',
    description: 'Rollen und Rechte der Schulinstanz.',
    requiresAny: ADMINISTRATION_PERMISSIONS
  },
  {
    id: 'school-years',
    label: 'Schuljahre',
    path: '#/schuljahre',
    description: 'Schuljahre der Schulinstanz.',
    requires: 'school_years.view'
  },
  {
    id: 'classes',
    label: 'Klassen',
    path: '#/klassen',
    description: 'Klassen je Schuljahr.',
    requires: 'classes.view'
  },
  {
    id: 'subjects',
    label: 'Fächer',
    path: '#/faecher',
    description: 'Fächer der Schulinstanz.',
    requires: 'subjects.view'
  },
  {
    id: 'school-settings',
    label: 'Schuleinstellungen',
    path: '#/schuleinstellungen',
    description: 'Obergrenzen der Schule für Lehrkräfte und Klassenleitungen.',
    requires: 'school_settings.manage'
  },
  {
    id: 'teaching-groups',
    label: 'Fachgruppen',
    path: '#/fachgruppen',
    description: 'Fachgruppen je Schuljahr.',
    requires: 'teaching_groups.view'
  },
  {
    id: 'students',
    label: 'Schüler/innen',
    path: '#/schueler',
    description: 'Schüler/innen der Schulinstanz.',
    requires: 'students.view'
  },
  {
    id: 'inventory',
    label: 'Inventar und Einkauf',
    mobileLabel: 'Inventar',
    path: '#/inventar',
    description: 'Inventar der Schule und Einkauf der Fachschaften (ein Modul).',
    requiresAny: ['inventory.view', 'inventory.manage'],
    module: 'inventory'
  },
  {
    id: 'account',
    label: 'Mein Konto',
    path: '#/konto',
    description: 'Ihre Kontodaten und Abmeldung.'
  }
];

/** Die Vorbereitung zeigt ausschließlich einen Hinweis, keine Beispieldaten oder fachlichen Aktionen.
 * Das vorhandene Recht öffnet nur diese Vorschau. Die Fachmodule ergänzen bei ihrer Umsetzung ihre eigenen Rechte.
 */
export const preparedPortals: Portal[] = [
  { id: 'timetable', label: 'Stundenplan', path: '#/stundenplan', description: 'Ihr persönlicher Stundenplan.', module: 'planner', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'planning', label: 'Stundenplanung', mobileLabel: 'Planung', path: '#/stundenplanung', description: 'Stunden- und Vertretungsplanung der Schule.', module: 'planner', requires: 'school_settings.manage', workspaces: ['admin'], prepared: true },
  { id: 'classbook', label: 'Klassenbuch', path: '#/klassenbuch', description: 'Unterricht dokumentieren und Anwesenheit erfassen.', module: 'class', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'gradebook', label: 'Notenbuch', path: '#/notenbuch', description: 'Leistungsbewertung und Rückmeldungen.', module: 'grade', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'ice', label: 'ICE', path: '#/ice', description: 'Private pädagogische Beobachtungen.', module: 'observe', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'messages', label: 'Nachrichten', path: '#/nachrichten', description: 'Schulische Kommunikation.', module: 'connect', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'forms', label: 'Formulare', path: '#/formulare', description: 'Formulare und Rückmeldungen.', module: 'forms', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'calendar', label: 'Kalender', path: '#/kalender', description: 'Unterrichtstermine und schulische Planung.', module: 'planner', requires: 'teaching.view', workspaces: ['teacher'], prepared: true },
  { id: 'office', label: 'Sekretariat', path: '#/sekretariat', description: 'Abwesenheiten und schulische Vorgänge.', module: 'attendance', requires: 'students.view', workspaces: ['admin'], prepared: true },
];

export const allPortals = [...portals, ...preparedPortals];

export function portalFromHash(hash: string): PortalId | 'more' | undefined {
  return hash === '#/mehr' ? 'more' : allPortals.find((p) => p.path === hash)?.id;
}
