import { describeFailure, type FailureTexts } from '../api/errors';
import type { AssignmentStatus } from '../shared/assignments/assignments';

/**
 * Klassenmitgliedschaften und Klassenwechsel (Ticket #73; Glossar: Klassenmitgliedschaft, Klassenwechsel, Gueltigkeitszeitraum).
 * Anzeige von Zeitraum und Status teilen sie mit den Zuordnungen (`validityText`, `statusLabel`, `canEnd`, `canDelete` aus
 * `shared/assignments`); was zulaessig ist, entscheidet allein die API.
 */

export const MEMBERSHIPS_ENDPOINT = '/api/class-memberships';

/** Eine Klassenmitgliedschaft laut `GET /api/class-memberships`. `ends_on` ist der letzte Tag (einschliesslich), `null` = offen bis Schuljahresende (`last_day`). */
export interface ClassMembership {
  id: string;
  class_id: string;
  class: { id: string; grade_level: number; name: string; archived: boolean; school_year: { id: string; name: string } };
  student: { id: string; first_name: string; last_name: string };
  starts_on: string;
  ends_on: string | null;
  last_day: string;
  status: AssignmentStatus | string;
}

/** Antwort von `GET /api/class-memberships?class_id=…&on=…`: die Mitglieder an dem Tag und die erst danach beginnenden. */
export interface MembersOn {
  on: string;
  class_memberships: ClassMembership[];
  /** Mitgliedschaften, die erst nach `on` beginnen, nach Beginn (Review #73); sonst wären sie in der Liste zum Tag unsichtbar. */
  upcoming: ClassMembership[];
}

/** Antwort von `POST /api/class-memberships/:id/change`: die beendete und die neue Mitgliedschaft. */
export interface ClassChangeResult {
  ended: ClassMembership;
  class_membership: ClassMembership;
}

export type MembershipAction = 'create' | 'end' | 'delete' | 'change';

/** Vor- und Nachname fuer die Anzeige. */
export function studentName(student: { first_name: string; last_name: string }): string {
  return `${student.first_name} ${student.last_name}`;
}

/** Höchstzahl der Treffer der Namenssuche beim Hinzufügen von Mitgliedern (`per_page` von `GET /api/students`). */
export const CANDIDATE_LIMIT = 50;

/** Hinweis, wenn die Namenssuche die Höchstzahl erreicht hat und es also mehr Treffer geben kann, sonst `undefined`. */
export function candidateLimitHint(count: number): string | undefined {
  return count >= CANDIDATE_LIMIT ? `Es werden nur die ersten ${CANDIDATE_LIMIT} Treffer angezeigt. Bitte die Suche eingrenzen.` : undefined;
}

/** Hinweis zum Formular „Mitglied hinzufügen“ oder `undefined`: eine Schüler/in ist Pflicht, das Ende liegt nicht vor dem Beginn. */
export function memberFormProblem(studentId: string, startsOn: string, endsOn: string): string | undefined {
  if (studentId === '') {
    return 'Bitte wählen Sie eine Schüler/in.';
  }
  if (startsOn !== '' && endsOn !== '' && endsOn < startsOn) {
    return 'Das Ende darf nicht vor dem Beginn liegen.';
  }
  return undefined;
}

/** Hinweis zum Formular „Klasse wechseln“ oder `undefined`: neue Klasse und Stichtag sind Pflicht, der Stichtag liegt frühestens heute. */
export function changeFormProblem(classId: string, changesOn: string, today: string): string | undefined {
  if (classId === '') {
    return 'Bitte wählen Sie die neue Klasse.';
  }
  if (changesOn === '') {
    return 'Bitte geben Sie den Stichtag an (erster Tag in der neuen Klasse).';
  }
  if (changesOn < today) {
    return 'Der Stichtag kann frühestens heute sein.';
  }
  return undefined;
}

const FAILURE_TEXTS: FailureTexts<MembershipAction> = {
  codes: {
    forbidden: 'Dafür fehlt Ihnen das Recht „Schüler/innen verwalten“.',
    class_membership_has_teaching_group_memberships: 'Die Schüler/in ist ab einem späteren Tag Mitglied einer Fachgruppe, die an dieser Klassenmitgliedschaft hängt (am ersten Tag muss sie einer Klasse der Fachgruppe angehören). Bitte zuerst die Fachgruppenmitgliedschaft löschen oder einen anderen Tag wählen.',
    class_membership_overlap: 'Die Schüler/in gehört an mindestens einem dieser Tage schon einer Klasse an. Für einen Wechsel nutzen Sie bitte „Klasse wechseln“ im Detail der Schüler/in.',
    class_archived: 'Die Klasse ist archiviert. Ihr lässt sich niemand neu zuordnen.',
    class_not_found: 'Die Klasse gibt es nicht mehr.',
    student_not_found: 'Die Schüler/in gibt es nicht mehr.',
    class_membership_not_found: 'Die Mitgliedschaft gibt es nicht mehr. Die Liste wurde neu geladen.',
    validity_outside_school_year: 'Der Zeitraum muss im Schuljahr der Klasse liegen.',
    invalid_validity: 'Der Zeitraum passt nicht: Das Ende darf nicht vor dem Beginn liegen, beim Beenden muss es vor dem bisherigen Ende liegen, und der Stichtag eines Wechsels muss nach dem Beginn und im Zeitraum der bisherigen Mitgliedschaft liegen.',
    assignment_applied: 'Die Mitgliedschaft hat schon gegolten: Sie lässt sich nicht löschen und nicht rückwirkend beenden. Das Ende kann frühestens heute sein.',
    assignment_ended: 'Die Mitgliedschaft ist bereits beendet.',
    change_date_in_past: 'Der Stichtag liegt in der Vergangenheit. Er ist der erste Tag in der neuen Klasse und kann frühestens heute sein.',
    class_change_same_class: 'Die Schüler/in gehört dieser Klasse schon an. Bitte wählen Sie eine andere Klasse.',
    class_change_other_school_year: 'Ein Klassenwechsel ist nur innerhalb des Schuljahres möglich.',
    student_inactive: 'An mindestens einem dieser Tage ist die Schüler/in ausgetreten. Mitgliedschaften sind nur an Tagen möglich, an denen sie an der Schule ist.',
    membership_after_leave: 'Für die Schüler/in ist ein Austritt geplant. Die Mitgliedschaft darf nicht über den Stichtag hinausreichen; bitte geben Sie ein Ende bis spätestens zum Stichtag an.',
    invalid_request: 'Bitte füllen Sie die Pflichtfelder aus und geben Sie Tage als Kalendertag an.'
  },
  fallback: {
    create: 'Die Schüler/in konnte nicht hinzugefügt werden. Bitte versuchen Sie es erneut.',
    end: 'Die Mitgliedschaft konnte nicht beendet werden. Bitte versuchen Sie es erneut.',
    delete: 'Die Mitgliedschaft konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.',
    change: 'Die Klasse konnte nicht gewechselt werden. Bitte versuchen Sie es erneut.'
  }
};

/** Text zu einer abgelehnten Anfrage auf Klassenmitgliedschaften. */
export function describeMembershipFailure(err: unknown, action: MembershipAction = 'create'): string {
  return describeFailure(err, action, FAILURE_TEXTS);
}
