import { describeFailure, type FailureTexts } from '../api/errors';

/** Schüler/in laut `GET /api/students` (Ticket #72; Glossar: Schüler/in). Die Kennung ist die der Person und ändert sich nie. */
export interface Student {
  id: string;
  first_name: string;
  last_name: string;
  /** Kalendertag `JJJJ-MM-TT` oder `null`, wenn keiner bekannt ist. */
  birth_date: string | null;
}

/** Antwort von `GET /api/students`: eine Seite, nach Nachname, dann Vorname. */
export interface StudentPage {
  students: Student[];
  page: number;
  per_page: number;
  total: number;
}

/** Antwort von `GET /api/students/:id`, `POST /api/students` und `POST /api/students/:id/update`. */
export interface StudentResult {
  student: Student;
  /** Kennungen anderer Schüler/innen mit gleichem Namen und Geburtsdatum: nur ein Hinweis, nie eine Ablehnung. */
  possible_duplicates: string[];
}

/** Einträge je Seite der Liste (die API erlaubt bis 200, Standard 50). */
export const PER_PAGE = 25;
export const MAX_NAME_LENGTH = 60;
export const EARLIEST_BIRTH_DATE = '1900-01-01';

/** Hinweis auf eine mögliche Dublette (gleicher Name, gleiches Geburtsdatum), oder `undefined` ohne. */
export function duplicateHint(duplicates: string[]): string | undefined {
  if (duplicates.length === 0) {
    return undefined;
  }
  const others = duplicates.length === 1 ? 'eine weitere Schüler/in' : `${duplicates.length} weitere Schüler/innen`;
  return `Hinweis: Es gibt bereits ${others} mit gleichem Namen und Geburtsdatum. Falls es dieselbe Person ist, legen Sie sie nicht doppelt an.`;
}

/** Der heutige Kalendertag des Geräts als `JJJJ-MM-TT`. */
export function today(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Hinweis zu Vor- und Nachname oder `undefined`, wenn sie passen. Wie in der API: je 1 bis 60 Zeichen nach dem Trimmen.
 * Die API bleibt maßgeblich.
 */
export function studentNameProblem(firstName: string, lastName: string): string | undefined {
  const parts: [string, string][] = [
    ['Vorname', firstName],
    ['Nachname', lastName]
  ];
  for (const [label, value] of parts) {
    const length = [...value.trim()].length;
    if (length === 0) {
      return `Bitte geben Sie einen ${label}n an.`;
    }
    if (length > MAX_NAME_LENGTH) {
      return `Der ${label} darf höchstens ${MAX_NAME_LENGTH} Zeichen haben.`;
    }
  }
  return undefined;
}

/**
 * Hinweis zum Geburtsdatum oder `undefined`. Leer ist erlaubt (das Geburtsdatum ist optional), sonst ein echter Kalendertag
 * `JJJJ-MM-TT`, nicht vor 1900 und nicht nach `todayValue`.
 */
export function birthDateProblem(value: string, todayValue: string = today()): string | undefined {
  if (value === '') {
    return undefined;
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (date === null || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return 'Bitte geben Sie das Geburtsdatum als gültiges Datum an oder lassen Sie es leer.';
  }
  if (value < EARLIEST_BIRTH_DATE) {
    return 'Das Geburtsdatum darf nicht vor 1900 liegen.';
  }
  if (value > todayValue) {
    return 'Das Geburtsdatum darf nicht in der Zukunft liegen.';
  }
  return undefined;
}

/** Hinweis zu den Eingaben des Anlegen-Formulars oder `undefined`: zuerst die Namen, dann das Geburtsdatum. */
export function studentFormProblem(firstName: string, lastName: string, birthDate: string, todayValue: string = today()): string | undefined {
  return studentNameProblem(firstName, lastName) ?? birthDateProblem(birthDate, todayValue);
}

/** Aktionen auf Schüler/innen; bestimmt den allgemeinen Fehlertext, wenn kein Code passt. */
export type StudentAction = 'create' | 'update' | 'delete';

/** Texte für die Fehler der Schüler/innen-Aktionen (`{error, code}`). */
const FAILURE_TEXTS: FailureTexts<StudentAction> = {
  codes: {
    forbidden: 'Dafür fehlt Ihnen das Recht „Schüler/innen verwalten“.',
    invalid_request: `Bitte geben Sie einen Vornamen und einen Nachnamen mit je 1 bis ${MAX_NAME_LENGTH} Zeichen an. Ein Geburtsdatum darf nicht in der Zukunft liegen.`,
    student_not_found: 'Die Schüler/in gibt es nicht mehr. Die Liste wurde neu geladen.',
    student_linked: 'Die Schüler/in hatte schon eine Mitgliedschaft (Klasse oder Fachgruppe) und wird deshalb nicht gelöscht.'
  },
  fallback: {
    create: 'Die Schüler/in konnte nicht angelegt werden. Bitte versuchen Sie es erneut.',
    update: 'Der Name konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    delete: 'Die Schüler/in konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.'
  }
};

/** Text zu einer abgelehnten Anfrage auf Schüler/innen. */
export function describeStudentFailure(err: unknown, action: StudentAction = 'create'): string {
  return describeFailure(err, action, FAILURE_TEXTS);
}
