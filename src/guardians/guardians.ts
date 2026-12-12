import type { AxiosInstance } from 'axios';
import { describeFailure, type FailureTexts } from '../api/errors';
import { PERSON_ERROR_TEXT } from '../accounts/persons';

/** Beziehung einer erziehungsberechtigten Person zum Kind (Ticket 100). Ein Feld „sorgeberechtigt“ gibt es bewusst nicht. */
export type Relationship = 'mother' | 'father' | 'legal_guardian' | 'foster_parent' | 'other';

export const RELATIONSHIP_LABEL: Record<Relationship, string> = {
  mother: 'Mutter',
  father: 'Vater',
  legal_guardian: 'Vormund',
  foster_parent: 'Pflegeperson',
  other: 'Sonstige'
};

export const RELATIONSHIP_OPTIONS = (Object.keys(RELATIONSHIP_LABEL) as Relationship[]).map((value) => ({ value, label: RELATIONSHIP_LABEL[value] }));

export type PhoneLabel = 'mobile' | 'home' | 'work';

export const PHONE_LABEL: Record<PhoneLabel, string> = { mobile: 'mobil', home: 'privat', work: 'Arbeit' };

export interface Phone {
  label: PhoneLabel;
  number: string;
}

export interface Address {
  street: string;
  postal_code: string;
  city: string;
}

/** Status einer Zuordnung heute (Zeitzone der Schule). */
export type LinkStatus = 'upcoming' | 'active' | 'ended';

export const LINK_STATUS_LABEL: Record<LinkStatus, string> = { upcoming: 'kommend', active: 'gültig', ended: 'beendet' };

/** Eine Zuordnung laut `GET /api/students/:id/guardians`, mit der Person und ihren Kontaktdaten. */
export interface GuardianLink {
  id: string;
  student_id: string;
  guardian_id: string;
  relationship: Relationship;
  /** Einsicht: Die Person sieht Daten des Kindes. */
  can_view: boolean;
  /** Kontakt: Die Schule schreibt oder ruft die Person wegen des Kindes an. */
  can_contact: boolean;
  starts_on: string;
  /** Letzter Tag (einschließlich) oder `null` bei offenem Ende. */
  ends_on: string | null;
  status: LinkStatus;
  /** Löschen nur am Tag der Anlage (Tippfehler); danach beenden. */
  deletable: boolean;
  person: {
    id: string;
    first_name: string;
    last_name: string;
    has_account: boolean;
    /** Der Betrachter ist selbst diese Person: Er darf die Zuordnung nicht ändern. */
    is_self: boolean;
    phones: Phone[];
    address: Address | null;
  };
}

/** Weiterer Notfallkontakt eines Kindes: genau Name, Beziehung und Nummer. */
export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
}

export interface GuardianOverview {
  guardians: GuardianLink[];
  emergency_contacts: EmergencyContact[];
}

/** Tooltip-Texte: die Wirkung der beiden Schalter. */
export const VIEW_HINT =
  'Einsicht: Die Person darf Daten des Kindes sehen, sobald es eine Elternsicht gibt. Eine Änderung wirkt sofort, auch in laufenden Sitzungen. Nach dem Austritt des Kindes gibt es ab dem Folgetag keine Einsicht mehr.';
export const CONTACT_HINT =
  'Kontakt: Die Schule darf die Person wegen des Kindes anschreiben oder anrufen. Unabhängig von der Einsicht.';

export function fetchGuardians(apiClient: AxiosInstance, studentId: string): Promise<GuardianOverview> {
  return apiClient.get<GuardianOverview>(`/api/students/${studentId}/guardians`).then((r) => r.data);
}

/**
 * Eine Telefonnummer: 3 bis 30 Zeichen aus Ziffern, Leerzeichen und `+ ( ) / -`, mindestens drei Ziffern (wie die API). Liefert den
 * Fehlertext oder `undefined`.
 */
export function phoneProblem(number: string): string | undefined {
  const value = number.trim();
  if (value.length > 30 || !/^\+?[0-9 ()/-]+$/.test(value) || (value.match(/[0-9]/g) ?? []).length < 3) {
    return 'Bitte eine Telefonnummer mit 3 bis 30 Zeichen aus Ziffern, Leerzeichen und + ( ) / - angeben.';
  }
  return undefined;
}

/** Zeitraum für die Anzeige: „ab 01.09.2026“ oder „01.09.2026 bis 31.07.2027“. */
export function periodLabel(link: Pick<GuardianLink, 'starts_on' | 'ends_on'>, format: (day: string) => string): string {
  return link.ends_on === null ? `ab ${format(link.starts_on)}` : `${format(link.starts_on)} bis ${format(link.ends_on)}`;
}

export type GuardianAction = 'add' | 'update' | 'end' | 'delete' | 'contact' | 'emergency';

const TEXTS: FailureTexts<GuardianAction> = {
  codes: {
    ...PERSON_ERROR_TEXT,
    person_has_account: 'Diese Person hat schon ein Konto.',
    student_not_found: 'Die Schüler/in gibt es nicht mehr.',
    guardian_link_not_found: 'Die Zuordnung gibt es nicht mehr.',
    guardian_link_overlap: 'Diese Person ist dem Kind in diesem Zeitraum schon zugeordnet. Zeiträume derselben Person dürfen sich nicht überschneiden.',
    guardian_link_ended: 'Die Zuordnung ist beendet und lässt sich nicht mehr ändern.',
    guardian_link_applied: 'Das Ende kann frühestens heute sein; rückwirkend wird nichts beendet.',
    guardian_link_not_deletable: 'Löschen geht nur am Tag der Anlage. Bitte beenden Sie die Zuordnung stattdessen.',
    invalid_validity: 'Der Zeitraum passt nicht: Das Ende darf nicht vor dem Beginn und nicht in der Vergangenheit liegen.',
    self_guardian: 'Niemand ist sein eigenes Elternteil. Bitte wählen Sie eine andere Person.',
    own_guardian_link: 'Zuordnungen, in denen Sie selbst die erziehungsberechtigte Person sind, ändern Sie nicht selbst.',
    person_not_guardian: 'Kontaktdaten pflegen Sie hier nur für Erziehungsberechtigte.',
    emergency_contact_not_found: 'Den Notfallkontakt gibt es nicht mehr.',
    forbidden: 'Dafür fehlt Ihnen das Recht.'
  },
  fallback: {
    add: 'Die Person konnte nicht zugeordnet werden.',
    update: 'Die Zuordnung konnte nicht gespeichert werden.',
    end: 'Die Zuordnung konnte nicht beendet werden.',
    delete: 'Die Zuordnung konnte nicht gelöscht werden.',
    contact: 'Die Kontaktdaten konnten nicht gespeichert werden.',
    emergency: 'Der Notfallkontakt konnte nicht gespeichert werden.'
  },
  showApiMessageOnStatus: 400
};

export function describeGuardianFailure(err: unknown, action: GuardianAction): string {
  return describeFailure(err, action, TEXTS);
}
