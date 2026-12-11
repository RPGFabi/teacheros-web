import { describeFailure, type FailureTexts } from '../api/errors';
import type { AssignmentStatus } from '../shared/assignments/assignments';

/**
 * Fachgruppenmitgliedschaften und Sammelhinzufügen (Ticket #74; Glossar: Fachgruppenmitgliedschaft, Gueltigkeitszeitraum).
 * Anzeige von Zeitraum und Status teilen sie mit den Zuordnungen (`validityText`, `statusLabel`, `canEnd`, `canDelete` aus
 * `shared/assignments`); was zulaessig ist, entscheidet allein die API.
 */

export const GROUP_MEMBERSHIPS_ENDPOINT = '/api/teaching-group-memberships';

/** Eine Fachgruppenmitgliedschaft laut `GET /api/teaching-group-memberships`. `ends_on` ist der letzte Tag (einschliesslich), `null` = offen bis Schuljahresende (`last_day`). */
export interface TeachingGroupMembership {
  id: string;
  teaching_group_id: string;
  teaching_group: { id: string; name: string; archived: boolean; subject: { id: string; code: string; name: string }; school_year: { id: string; name: string } };
  student: { id: string; first_name: string; last_name: string };
  starts_on: string;
  ends_on: string | null;
  last_day: string;
  status: AssignmentStatus | string;
}

/** Antwort von `GET /api/teaching-group-memberships?teaching_group_id=…&on=…`: die Mitglieder an dem Tag und, getrennt, die erst danach beginnenden. */
export interface GroupMembersOn {
  on: string;
  teaching_group_memberships: TeachingGroupMembership[];
  upcoming: TeachingGroupMembership[];
}

/** Antwort von `POST /api/teaching-group-memberships/from-class`: neu aufgenommen und übersprungen (schon Mitglied). */
export interface ClassAdditionResult {
  on: string;
  added: TeachingGroupMembership[];
  skipped: { student: { id: string; first_name: string; last_name: string }; reason: string }[];
}

export type GroupMembershipAction = 'create' | 'from-class' | 'end' | 'delete';

/** Gründe, aus denen das Sammelhinzufügen jemanden überspringt (`skipped[].reason`). */
const SKIP_REASONS: Record<string, string> = {
  already_member: 'schon Mitglied',
  student_inactive: 'ausgetreten',
  membership_after_leave: 'Austritt geplant'
};

/**
 * Rückmeldung nach dem Sammelhinzufügen: wie viele neu, wer aus welchem Grund übersprungen wurde (Namen wie in der Liste:
 * „Nachname, Vorname“; die API sortiert nach Nachname).
 */
export function classAdditionText(className: string, result: ClassAdditionResult): string {
  const added = result.added.length === 1 ? '1 Schüler/in' : `${result.added.length} Schüler/innen`;
  const parts = [`Aus der Klasse ${className}: ${added} aufgenommen.`];
  const reasons = [...new Set(result.skipped.map((s) => s.reason))];
  for (const reason of reasons) {
    const names = result.skipped.filter((s) => s.reason === reason).map((s) => `${s.student.last_name}, ${s.student.first_name}`);
    parts.push(`Übersprungen (${SKIP_REASONS[reason] ?? 'nicht möglich'}): ${names.join('; ')}.`);
  }
  return parts.join(' ');
}

/** Hinweis zum Formular „Alle aus Klasse hinzufügen“ oder `undefined`: eine Klasse ist Pflicht. */
export function classAdditionProblem(classId: string): string | undefined {
  return classId === '' ? 'Bitte wählen Sie eine Klasse der Fachgruppe.' : undefined;
}

const FAILURE_TEXTS: FailureTexts<GroupMembershipAction> = {
  codes: {
    forbidden: 'Dafür fehlt Ihnen das Recht „Schüler/innen verwalten“.',
    student_not_in_teaching_group_class: 'Die Schüler/in gehört am ersten Tag keiner Klasse der Fachgruppe an. Bitte zuerst die Klassenmitgliedschaft anlegen oder einen anderen Beginn wählen.',
    student_inactive: 'An mindestens einem dieser Tage ist die Schüler/in ausgetreten. Mitgliedschaften sind nur an Tagen möglich, an denen sie an der Schule ist.',
    membership_after_leave: 'Für die Schüler/in ist ein Austritt geplant. Die Mitgliedschaft darf nicht über den Stichtag hinausreichen; bitte geben Sie ein Ende bis spätestens zum Stichtag an.',
    teaching_group_membership_overlap: 'Die Schüler/in gehört der Fachgruppe an mindestens einem dieser Tage schon an.',
    teaching_group_archived: 'Die Fachgruppe ist archiviert. Ihr lässt sich niemand neu zuordnen.',
    teaching_group_not_found: 'Die Fachgruppe gibt es nicht mehr.',
    class_not_in_teaching_group: 'Die Klasse gehört nicht (mehr) zur Fachgruppe.',
    student_not_found: 'Die Schüler/in gibt es nicht mehr.',
    teaching_group_membership_not_found: 'Die Mitgliedschaft gibt es nicht mehr. Die Liste wurde neu geladen.',
    validity_outside_school_year: 'Der Zeitraum (oder Stichtag) muss im Schuljahr der Fachgruppe liegen.',
    invalid_validity: 'Der Zeitraum passt nicht: Das Ende darf nicht vor dem Beginn liegen, und beim Beenden muss es vor dem bisherigen Ende liegen.',
    assignment_applied: 'Die Mitgliedschaft hat schon gegolten: Sie lässt sich nicht löschen und nicht rückwirkend beenden. Das Ende kann frühestens heute sein.',
    assignment_ended: 'Die Mitgliedschaft ist bereits beendet.',
    invalid_request: 'Bitte füllen Sie die Pflichtfelder aus und geben Sie Tage als Kalendertag an.'
  },
  fallback: {
    create: 'Die Schüler/in konnte nicht hinzugefügt werden. Bitte versuchen Sie es erneut.',
    'from-class': 'Die Schüler/innen der Klasse konnten nicht hinzugefügt werden. Bitte versuchen Sie es erneut.',
    end: 'Die Mitgliedschaft konnte nicht beendet werden. Bitte versuchen Sie es erneut.',
    delete: 'Die Mitgliedschaft konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.'
  }
};

/** Text zu einer abgelehnten Anfrage auf Fachgruppenmitgliedschaften. */
export function describeGroupMembershipFailure(err: unknown, action: GroupMembershipAction = 'create'): string {
  return describeFailure(err, action, FAILURE_TEXTS);
}
