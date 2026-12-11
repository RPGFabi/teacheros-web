import { describeFailure, errorCode, type FailureTexts } from '../api/errors';

/** Eine Schüler/in, wie die Ausleihen sie nennen (Name; die Kennung ist die der Person). */
export interface LoanStudent {
  id: string;
  first_name: string;
  last_name: string;
}

export interface ClassRef {
  id: string;
  name: string;
}

export type LoanStatus = 'open' | 'returned' | 'lost';

export interface LoanDamage {
  id: string;
  description: string;
  reported_on: string;
  status: 'open' | 'repaired';
}

/** Eine Ausleihe (Ticket #89, Glossar: Buchausleihe) laut `/api/inventory/books/...`. */
export interface Loan {
  id: string;
  status: LoanStatus;
  issued_on: string;
  issued_by: { id: string; login_name: string };
  ended_on: string | null;
  ended_by: { id: string; login_name: string } | null;
  copy: { id: string; number: string; title: { id: string | null; title: string } };
  student: LoanStudent;
  /** Die Klasse der Schüler/in heute; `null`, wenn sie heute in keiner Klasse ist. */
  class: ClassRef | null;
  damages: LoanDamage[];
}

export interface LoanClass extends ClassRef {
  open_loans: number;
}

export interface ClassOverview {
  classes: LoanClass[];
  /** Offene Ausleihen von Schüler/innen ohne Klasse heute; nur die Verantwortlichen erfahren die Zahl (sonst `null`). */
  without_class: number | null;
}

export interface ClassStudent extends LoanStudent {
  open_loans: Loan[];
}

export interface ClassLoans {
  class: ClassRef;
  on: string;
  students: ClassStudent[];
}

export type LoanAction = 'issue' | 'return' | 'lost' | 'classes' | 'class' | 'student' | 'loans';

/** Der Name einer Schüler/in für die Anzeige: „Vorname Nachname“. */
export const studentName = (s: Pick<LoanStudent, 'first_name' | 'last_name'>): string => `${s.first_name} ${s.last_name}`;

/** „1 Buch“ / „3 Bücher“. */
export const booksCount = (n: number): string => (n === 1 ? '1 Buch' : `${n} Bücher`);

const FAILURE_TEXTS: FailureTexts<LoanAction> = {
  codes: {
    forbidden: 'Ausgeben und Zurücknehmen dürfen nur die Verantwortlichen der Bücherverwaltung.',
    invalid_request: 'Bitte prüfen Sie Ihre Eingaben.',
    copy_not_found: 'Zu diesem Code gibt es kein Exemplar, oder Sie dürfen es nicht sehen.',
    student_not_found: 'Die Schüler/in gibt es nicht, oder Sie dürfen ihre Ausleihen nicht sehen.',
    class_not_found: 'Die Klasse gibt es nicht, oder Sie dürfen ihre Ausleihen nicht sehen.',
    loan_not_found: 'Die Ausleihe gibt es nicht mehr.',
    loan_not_open: 'Die Ausleihe ist bereits beendet.',
    copy_not_lent: 'Das Exemplar ist nicht ausgeliehen.',
    copy_discarded: 'Das Exemplar ist ausgetragen und kann nicht ausgeliehen werden.',
    student_left: 'Die Schüler/in ist ausgetreten. Bücher werden nur an Schüler/innen ausgegeben, die an der Schule sind.',
    copy_on_loan: 'Das Exemplar ist noch ausgeliehen.'
  },
  fallback: {
    issue: 'Die Ausgabe ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
    return: 'Die Rückgabe ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
    lost: 'Der Verlust konnte nicht gemeldet werden. Bitte versuchen Sie es erneut.',
    classes: 'Die Klassen konnten nicht geladen werden.',
    class: 'Die Klasse konnte nicht geladen werden.',
    student: 'Die Ausleihen der Schüler/in konnten nicht geladen werden.',
    loans: 'Die Ausleihen konnten nicht geladen werden.'
  }
};

/** Text zu einer abgelehnten Anfrage der Buchausleihe. Bei `copy_on_loan` nennt die API selbst, bei wem das Buch ist. */
export function describeLoanFailure(err: unknown, action: LoanAction = 'issue'): string {
  if (errorCode(err) === 'copy_on_loan') {
    const message = (err as { response?: { data?: { error?: unknown } } }).response?.data?.error;
    if (typeof message === 'string' && message !== '') return message;
  }
  return describeFailure(err, action, FAILURE_TEXTS);
}
