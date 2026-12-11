import type { SchoolYear } from '../shared/schoolYear';
import { formatDay } from '../shared/format';
import { candidateLabel, type Student } from './students';

/** Felder, denen eine Spalte der Datei zugeordnet wird (Ticket #21). */
export type ImportField = 'first_name' | 'last_name' | 'birth_date' | 'class';

/** Je Feld der Index der Spalte (ab 0) oder `null` ohne Spalte. */
export type ColumnMapping = Record<ImportField, number | null>;

export const IMPORT_FIELDS: { field: ImportField; label: string; required: boolean }[] = [
  { field: 'first_name', label: 'Vorname', required: true },
  { field: 'last_name', label: 'Nachname', required: true },
  { field: 'birth_date', label: 'Geburtsdatum', required: false },
  { field: 'class', label: 'Klasse', required: false }
];

/** Antwort von `POST /api/students/imports/inspect`. */
export interface ImportColumns {
  columns: string[];
  row_count: number;
  suggested_mapping: ColumnMapping;
  school_years: SchoolYear[];
}

/** Was sich an einer vorhandenen Schüler/in ändert; `on` ohne Tag heißt Schuljahresbeginn. */
export type ImportChange =
  | { type: 'birth_date_added'; to: string }
  | { type: 'class_joined'; to: string; on: string | null }
  | { type: 'class_changed'; from: string; to: string; on: string };

export type ImportStatus = 'new' | 'changed' | 'unchanged' | 'duplicate' | 'error';

/** Eine Zeile des Probelaufs; `line` zählt wie im Tabellenprogramm (Überschrift = 1). */
export interface ImportRow {
  line: number;
  status: ImportStatus;
  first_name: string;
  last_name: string;
  /** Kalendertag `JJJJ-MM-TT`; bei einem unlesbaren Datum der Text aus der Datei. */
  birth_date: string | null;
  class_name: string | null;
  message: string | null;
  student_id: string | null;
  changes: ImportChange[];
  candidates: (Student & { changes: ImportChange[] })[];
}

/** Antwort von `POST /api/students/imports/preview`. */
export interface ImportPreview {
  import: { id: string; already_imported: boolean };
  rows: ImportRow[];
}

/** Antwort von `POST /api/students/imports/:id/commit`. */
export interface ImportResult {
  import: { id: string; created: number; changed: number; unchanged: number; skipped: number };
}

/** Entscheidung je Zeilennummer: `skip`, `create` oder die Kennung einer vorhandenen Schüler/in. */
export type ImportDecisions = Record<number, string>;

export const IMPORT_STATUS: Record<ImportStatus, { label: string; variant: 'success' | 'primary' | 'neutral' | 'warning' | 'danger' }> = {
  new: { label: 'neu', variant: 'success' },
  changed: { label: 'geändert', variant: 'primary' },
  unchanged: { label: 'unverändert', variant: 'neutral' },
  duplicate: { label: 'Dublettenverdacht', variant: 'warning' },
  error: { label: 'Fehler', variant: 'danger' }
};

/** Probelauf und Übernahme großer Dateien dauern länger als eine gewöhnliche Anfrage. */
export const IMPORT_TIMEOUT_MS = 120_000;

/**
 * Text der Datei. Excel speichert „CSV“ auf deutschen Rechnern als Windows-1252, „CSV UTF-8“ als UTF-8; was kein gültiges UTF-8
 * ist, wird deshalb als Windows-1252 gelesen.
 */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Hinweis zur Spaltenzuordnung oder `undefined`, wenn sie passt. Die API bleibt maßgeblich. */
export function mappingProblem(mapping: ColumnMapping): string | undefined {
  if (mapping.first_name === null || mapping.last_name === null) {
    return 'Bitte ordnen Sie Vorname und Nachname je einer Spalte zu.';
  }
  const used = Object.values(mapping).filter((index) => index !== null);
  return new Set(used).size === used.length ? undefined : 'Jede Spalte lässt sich nur einem Feld zuordnen.';
}

/** Braucht die Zeile eine Entscheidung (Dublettenverdacht oder Fehler)? */
export function needsDecision(row: ImportRow): boolean {
  return row.status === 'duplicate' || row.status === 'error';
}

/** Auswahl je Zeile; `''` ist der Standard (übernehmen) oder, wenn eine Entscheidung nötig ist, noch offen. */
export function decisionOptions(row: ImportRow): { value: string; label: string }[] {
  const skip = { value: 'skip', label: 'Überspringen' };
  switch (row.status) {
    case 'unchanged':
      return [];
    case 'new':
      return [{ value: '', label: 'Anlegen' }, skip];
    case 'changed':
      return [{ value: '', label: 'Übernehmen' }, skip];
    case 'duplicate':
      return [
        { value: '', label: 'Bitte wählen' },
        ...row.candidates.map((c) => ({ value: c.id, label: `Ist ${candidateLabel(c)} (${c.birth_date ? formatDay(c.birth_date) : 'ohne Geburtsdatum'})` })),
        { value: 'create', label: 'Neu anlegen' },
        skip
      ];
    case 'error':
      return [{ value: '', label: 'Bitte wählen' }, skip];
  }
}

export function changeText(change: ImportChange): string {
  switch (change.type) {
    case 'birth_date_added':
      return `Geburtsdatum ${formatDay(change.to)} nachtragen`;
    case 'class_joined':
      return `Klasse ${change.to} ab ${change.on === null ? 'Schuljahresbeginn' : formatDay(change.on)}`;
    case 'class_changed':
      return `Klassenwechsel ${change.from} → ${change.to} ab ${formatDay(change.on)}`;
  }
}

/** Was in der Zeile passiert: Meldung der API und die Änderungen, auch die der gewählten Schüler/in. */
export function rowHint(row: ImportRow, decision: string | undefined): string {
  const changes = row.status === 'error' ? [] : (row.candidates.find((c) => c.id === decision)?.changes ?? row.changes);
  return [row.message, changes.map(changeText).join(', ')].filter(Boolean).join(' Änderung: ');
}

/** Geburtsdatum zur Anzeige: ein Kalendertag deutsch, Unlesbares wie in der Datei. */
export function birthDateText(value: string | null): string {
  if (value === null) {
    return '–';
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDay(value) : value;
}

/** Text zu einer abgelehnten Anfrage des Imports; die API nennt den Grund (Zeile, Angabe) selbst auf Deutsch. */
export function describeImportFailure(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { code?: unknown; error?: unknown } } } | null | undefined)?.response?.data;
  if (data?.code === 'forbidden') {
    return 'Dafür fehlt Ihnen das Recht „Schüler/innen verwalten“.';
  }
  return typeof data?.code === 'string' && typeof data.error === 'string' && data.error !== '' ? data.error : fallback;
}
