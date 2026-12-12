import { describeFailure, type FailureTexts } from '../api/errors';
import { requiredTextProblem, type AreaRef, type ItemEvent } from './inventory';

/** Buchtitel (Glossar: Buchtitel) laut `GET /api/inventory/books/titles` mit der Zahl seiner Exemplare (Ticket #88). */
export interface BookTitle {
  id: string;
  title: string;
  /** ISBN-13 ohne Trennzeichen. */
  isbn: string | null;
  area: AreaRef | null;
  copies: { total: number; present: number; discarded: number };
}

export type CopyOrigin = 'generated' | 'imported' | 'scanned';

/** Exemplar (Glossar: Exemplar): ein Einzelstück eines Buchtitels; Austragen und Zurückholen laufen über die Einzelstücke. */
export interface Copy {
  id: string;
  /** Die Nummer, die als Strichcode auf dem Buch steht (eigene Nummer oder vorhandener Strichcode). */
  number: string;
  title: { id: string; title: string; isbn: string | null };
  description: string | null;
  area: AreaRef | null;
  location: { id: string; name: string } | null;
  status: 'present' | 'discarded';
  discarded_on: string | null;
  discard_reason: string | null;
  origin: CopyOrigin;
  history?: ItemEvent[];
}

/** Eine Zeile der CSV-Vorschau oder -Übernahme. */
export interface ImportLine {
  line: number;
  title: string;
  isbn: string | null;
  barcode: string;
  status: 'ok' | 'error';
  code: string | null;
  message: string | null;
  new_title: boolean;
}

export interface ImportResult {
  committed: boolean;
  encoding: string;
  delimiter: string;
  summary: { lines: number; ok: number; errors: number; copies: number; new_titles: number };
  lines: ImportLine[];
}

/** Obergrenzen wie in der API. */
export const MAX_COPIES_AT_ONCE = 200;
export const MAX_BOOK_TITLE_LENGTH = 120;
/** Größte Datei der CSV-Übernahme (die API lehnt größere ab). */
export const MAX_IMPORT_BYTES = 1_000_000;

/** Die ISBN als ISBN-13 ohne Trennzeichen oder `null`, wenn der Text keine gültige ISBN-13 (978/979) und keine gültige ISBN-10 ist. */
export function normalizeIsbn(text: string): string | null {
  const compact = text.replace(/[\s-]+/g, '').toUpperCase();
  const check13 = (body: string): number => {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
    return (10 - (sum % 10)) % 10;
  };
  if (/^97[89]\d{10}$/.test(compact)) return check13(compact.slice(0, 12)) === Number(compact[12]) ? compact : null;
  if (/^\d{9}[\dX]$/.test(compact)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (compact[i] === 'X' ? 10 : Number(compact[i])) * (10 - i);
    if (sum % 11 !== 0) return null;
    const body = `978${compact.slice(0, 9)}`;
    return `${body}${check13(body)}`;
  }
  return null;
}

/** Ist der Text eine gültige ISBN? Eine ISBN ist keine Nummer eines Exemplars (Source of Truth 17.17 Nr. 6). */
export function isIsbn(text: string): boolean {
  return normalizeIsbn(text) !== null;
}

/** Ist ein gescannter Strichcode eine ISBN? Wie die API: zehn reine Ziffern sind ein gewöhnlicher Strichcode (die ISBN steht auf Büchern als EAN-13). */
export function isIsbnBarcode(code: string): boolean {
  return !/^\d{10}$/.test(code.trim()) && isIsbn(code);
}

/** Hinweis zur Anzahl der Exemplare, die auf einmal entstehen (ganze Zahl von 1 bis 200), oder `undefined`. */
export function copiesQuantityProblem(text: string): string | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed) || Number(trimmed) < 1 || Number(trimmed) > MAX_COPIES_AT_ONCE) {
    return `Bitte geben Sie die Anzahl als ganze Zahl von 1 bis ${MAX_COPIES_AT_ONCE} an.`;
  }
  return undefined;
}

/** Hinweis zum Formular eines Buchtitels (Titel, ISBN optional) oder `undefined`. */
export function titleFormProblem(title: string, isbn: string): string | undefined {
  const problem = requiredTextProblem(title, 'einen Titel', MAX_BOOK_TITLE_LENGTH);
  if (problem !== undefined) return problem;
  return isbn.trim() !== '' && !isIsbn(isbn) ? 'Bitte geben Sie eine gültige ISBN-13 oder ISBN-10 an oder lassen Sie das Feld leer.' : undefined;
}

/** Bytes als base64 (in Blöcken, damit große Dateien nicht an der Argumentgrenze scheitern). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Eine zufällige Kennung für eine Anfrage, die sich nicht doppelt auswirken darf (Erzeugen auf einmal). */
export function newRequestId(): string {
  return globalThis.crypto.randomUUID();
}

/** Der Hinweis zu einer ISBN, die als Nummer eines Exemplars eingegeben wurde (auch vor dem Senden, beim Scan). */
export const ISBN_NOT_COPY_NUMBER_TEXT = 'Das ist eine ISBN und keine Nummer eines Exemplars. Bitte verwenden Sie den Strichcode des einzelnen Buchs.';

/** Aktionen der Bücherverwaltung; bestimmt den allgemeinen Fehlertext, wenn kein Code passt. */
export type BooksAction =
  | 'title_create'
  | 'title_update'
  | 'title_delete'
  | 'copies_create'
  | 'adopt'
  | 'import_preview'
  | 'import_commit'
  | 'discard'
  | 'restore'
  | 'delete';

const FAILURE_TEXTS: FailureTexts<BooksAction> = {
  codes: {
    forbidden: 'Dafür sind Sie nicht Verantwortliche/r der Bücherverwaltung.',
    invalid_request: 'Bitte prüfen Sie Ihre Eingaben.',
    books_area_not_found: 'Es gibt keine Bücherverwaltung oder Sie dürfen sie nicht sehen. Die Liste wurde neu geladen.',
    book_title_not_found: 'Den Buchtitel gibt es nicht mehr. Die Liste wurde neu geladen.',
    copy_not_found: 'Das Exemplar gibt es nicht mehr. Die Liste wurde neu geladen.',
    book_title_taken: 'Es gibt bereits einen Buchtitel mit diesem Namen. Groß- und Kleinschreibung zählt nicht.',
    isbn_taken: 'Zu dieser ISBN gibt es bereits einen Buchtitel.',
    book_title_linked: 'Zum Buchtitel gibt es Exemplare. Er lässt sich erst löschen, wenn es keine mehr gibt.',
    request_id_reused: 'Diese Anfrage gehörte zu einem anderen Vorgang. Bitte öffnen Sie das Formular neu.',
    number_series_exhausted: 'Die Nummernreihe ist aufgebraucht.',
    number_taken: 'Diese Nummer ist bereits vergeben.',
    isbn_not_copy_number: ISBN_NOT_COPY_NUMBER_TEXT,
    import_header_invalid: 'Die erste Zeile der Datei muss die Spalten „Titel“ und „Strichcode“ nennen, optional auch „ISBN“.',
    import_file_too_large: 'Die Datei ist zu groß. Bitte teilen Sie sie auf.',
    import_has_errors: 'In der Datei gibt es Fehler. Es wurde nichts übernommen.',
    item_not_found: 'Das Exemplar gibt es nicht mehr. Die Liste wurde neu geladen.',
    item_already_discarded: 'Das Exemplar ist bereits ausgetragen.',
    item_not_discarded: 'Das Exemplar ist nicht ausgetragen.',
    item_on_loan: 'Das Exemplar ist ausgeliehen. Bitte nehmen Sie es zuerst zurück oder melden Sie es als verloren.',
    item_linked: 'Das Exemplar wurde schon benutzt und lässt sich nicht löschen. Tragen Sie es stattdessen aus, dann bleibt es auffindbar.',
    copy_name_fixed: 'Der Name eines Exemplars ist der Titel des Buchtitels. Bitte ändern Sie ihn dort.'
  },
  fallback: {
    title_create: 'Der Buchtitel konnte nicht angelegt werden. Bitte versuchen Sie es erneut.',
    title_update: 'Der Buchtitel konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    title_delete: 'Der Buchtitel konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.',
    copies_create: 'Die Exemplare konnten nicht erzeugt werden. Bitte prüfen Sie die Liste, bevor Sie es erneut versuchen.',
    adopt: 'Das Exemplar konnte nicht übernommen werden. Bitte versuchen Sie es erneut.',
    import_preview: 'Die Datei konnte nicht geprüft werden. Bitte versuchen Sie es erneut.',
    import_commit: 'Die Datei konnte nicht übernommen werden. Es wurde nichts übernommen. Bitte versuchen Sie es erneut.',
    discard: 'Das Austragen ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
    restore: 'Das Zurückholen ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
    delete: 'Das Exemplar konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.'
  }
};

/** Text zu einer abgelehnten Anfrage der Bücherverwaltung. */
export function describeBooksFailure(err: unknown, action: BooksAction = 'title_create'): string {
  return describeFailure(err, action, FAILURE_TEXTS);
}
