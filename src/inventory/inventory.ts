import { describeFailure, errorCode, errorData, type FailureTexts } from '../api/errors';

/** Wer einen Inventarbereich sieht oder aus ihm entnimmt (Source of Truth 17.17 Nr. 3): alle Lehrkräfte, ausgewählte Konten oder nur Verantwortliche. */
export type Scope = 'teachers' | 'selected' | 'managers';
export type AreaKind = 'general' | 'books';

export const SCOPES: Scope[] = ['teachers', 'selected', 'managers'];
export const SCOPE_LABEL: Record<Scope, string> = {
  teachers: 'Alle Lehrkräfte',
  selected: 'Ausgewählte Konten',
  managers: 'Nur Verantwortliche'
};
export const KIND_LABEL: Record<AreaKind, string> = { general: 'Inventarbereich', books: 'Bücherverwaltung' };

export interface AccountRef {
  id: string;
  login_name: string;
}

/** Was das Konto im Bereich darf (Policy der API): sehen, entnehmen, den Inhalt pflegen (= Verantwortliche/r). */
export interface AreaAccess {
  view: boolean;
  withdraw: boolean;
  manage_content: boolean;
}

/** Die Antwort von `GET /api/inventory/areas`: die sichtbaren Bereiche und, ob das Konto den Abschnitt „Offene Bücher“ erreicht (auch ohne Sicht auf die Bücherverwaltung, Klassenleitung). */
export interface AreasResponse {
  areas: Area[];
  has_open_books: boolean;
}

/** Inventarbereich laut `GET /api/inventory/areas` (Ticket #86). `selected_accounts` kommt nur mit `inventory.manage`. */
export interface Area {
  id: string;
  name: string;
  kind: AreaKind;
  visibility: Scope;
  withdrawal: Scope;
  responsibles: AccountRef[];
  selected_accounts?: AccountRef[];
  access: AreaAccess;
}

export interface AreaRef {
  id: string;
  name: string;
  kind: AreaKind;
}

export interface StorageLocation {
  id: string;
  area_id: string;
  name: string;
}

export interface LocationRef {
  id: string;
  name: string;
}

export interface ItemEvent {
  kind: 'created' | 'discarded' | 'restored';
  day: string;
  reason: string | null;
  recorded_at: string;
}

/** Einzelstück (Glossar: Einzelstück); ausgetragen heißt `status: 'discarded'` (Glossar: Austragen). */
export interface Item {
  id: string;
  number: string;
  name: string;
  description: string | null;
  area: AreaRef | null;
  location: LocationRef | null;
  status: 'present' | 'discarded';
  discarded_on: string | null;
  discard_reason: string | null;
  history?: ItemEvent[];
}

/** Bestand (Glossar: Bestand); Mengen sind Zeichenketten mit höchstens 3 Nachkommastellen (z. B. „38“, „1.5“). */
export interface Stock {
  id: string;
  name: string;
  unit: string;
  quantity: string;
  minimum: string | null;
  below_minimum: boolean;
  description: string | null;
  area: AreaRef | null;
  location: LocationRef | null;
}

export interface StockEntry {
  id: number;
  kind: 'receipt' | 'withdrawal' | 'correction' | 'discard';
  quantity: string;
  resulting_quantity: string;
  day: string;
  reason: string | null;
  /** Wer gebucht hat; die API nennt das Konto nur den Verantwortlichen des Bereichs und `inventory.manage`, sonst ist es `null`. */
  account: AccountRef | null;
  recorded_at: string;
}

export interface Paged {
  page: number;
  per_page: number;
  total: number;
}

export const PER_PAGE = 25;
export const MAX_AREA_NAME_LENGTH = 60;
export const MAX_ITEM_NAME_LENGTH = 120;
export const MAX_UNIT_LENGTH = 20;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_REASON_LENGTH = 200;

const length = (text: string): number => [...text.trim()].length;

/** Hinweis zu einem Pflichttext von 1 bis `max` Zeichen oder `undefined`. */
export function requiredTextProblem(text: string, what: string, max: number): string | undefined {
  const n = length(text);
  if (n === 0) return `Bitte geben Sie ${what} an.`;
  if (n > max) return `${what[0].toUpperCase()}${what.slice(1)} darf höchstens ${max} Zeichen haben.`;
  return undefined;
}

/** Hinweis zu einem freien Text, der leer sein darf, oder `undefined`. */
export function optionalTextProblem(text: string, what: string, max: number): string | undefined {
  return length(text) > max ? `${what} darf höchstens ${max} Zeichen haben.` : undefined;
}

/** Ist das Entnahmerecht höchstens so weit wie die Sichtbarkeit? Wer entnehmen darf, muss den Bereich auch sehen (Feinschnitt zu #85). */
export function withdrawalProblem(visibility: Scope, withdrawal: Scope): string | undefined {
  return SCOPES.indexOf(withdrawal) < SCOPES.indexOf(visibility)
    ? 'Wer entnehmen darf, muss den Bereich auch sehen dürfen: Das Entnahmerecht darf nicht weiter gefasst sein als die Sichtbarkeit.'
    : undefined;
}

/** Hinweis zum Formular „Bereich“ (Anlegen und Bearbeiten) oder `undefined`. */
export function areaFormProblem(name: string, visibility: Scope, withdrawal: Scope): string | undefined {
  return requiredTextProblem(name, 'einen Namen', MAX_AREA_NAME_LENGTH) ?? withdrawalProblem(visibility, withdrawal);
}

const QUANTITY_PATTERN = /^\d{1,11}([.,]\d{1,3})?$/;

/** Hinweis zu einer Mengeneingabe (höchstens 3 Nachkommastellen, nicht negativ; mit `allowZero: false` auch nicht 0) oder `undefined`. */
export function quantityProblem(text: string, { allowZero = true }: { allowZero?: boolean } = {}): string | undefined {
  const trimmed = text.trim();
  if (!QUANTITY_PATTERN.test(trimmed)) return 'Bitte geben Sie die Menge als Zahl mit höchstens 3 Nachkommastellen an, z. B. 2,5.';
  if (!allowZero && Number(trimmed.replace(',', '.')) === 0) return 'Die Menge muss größer als 0 sein.';
  return undefined;
}

/** Die Menge in der Schreibweise der Schule („1.5“ → „1,5“). */
export function formatQuantity(quantity: string): string {
  return quantity.replace('.', ',');
}

/** Die Menge für die API (Komma wird Punkt). */
export function apiQuantity(text: string): string {
  return text.trim().replace(',', '.');
}

/** Aktionen des Inventars; bestimmt den allgemeinen Fehlertext, wenn kein Code passt. */
export type InventoryAction =
  | 'area_create'
  | 'area_update'
  | 'area_accounts'
  | 'area_delete'
  | 'location_create'
  | 'location_update'
  | 'location_delete'
  | 'create'
  | 'update'
  | 'discard'
  | 'restore'
  | 'delete'
  | 'receipt'
  | 'correction';

/** Der eine Text für ein Einzelstück, das es nicht gibt oder das das Konto nicht sehen darf (unbekannt und versteckt sehen gleich aus). */
export const ITEM_NOT_FOUND = 'Das Einzelstück gibt es nicht oder Sie dürfen es nicht sehen.';

const FAILURE_TEXTS: FailureTexts<InventoryAction> = {
  codes: {
    forbidden: 'Dafür fehlt Ihnen das Recht oder Sie sind nicht Verantwortliche/r dieses Inventarbereichs.',
    invalid_request: 'Bitte prüfen Sie Ihre Eingaben.',
    area_not_found: 'Den Inventarbereich gibt es nicht oder Sie dürfen ihn nicht sehen. Die Liste wurde neu geladen.',
    area_name_taken: 'Es gibt bereits einen Inventarbereich mit diesem Namen. Groß- und Kleinschreibung zählt nicht.',
    books_area_exists: 'Es gibt bereits eine Bücherverwaltung. Es ist höchstens eine je Schule möglich.',
    area_linked: 'Im Inventarbereich liegen Lagerorte, Einzelstücke oder Bestände. Er lässt sich erst löschen, wenn er leer ist.',
    account_not_selectable: 'Ein Konto gibt es nicht mehr oder es ist deaktiviert. Die Liste wurde neu geladen.',
    storage_location_not_found: 'Den Lagerort gibt es nicht mehr. Die Liste wurde neu geladen.',
    storage_location_name_taken: 'Es gibt in diesem Bereich bereits einen Lagerort mit diesem Namen.',
    storage_location_linked: 'Am Lagerort liegen Einzelstücke oder Bestände. Er lässt sich erst löschen, wenn nichts mehr dort liegt.',
    item_not_found: ITEM_NOT_FOUND,
    item_on_loan: 'Das Exemplar ist ausgeliehen. Bitte nehmen Sie es zuerst zurück oder melden Sie es als verloren.',
    item_discarded: 'Das Einzelstück ist ausgetragen und lässt sich nicht ändern. Holen Sie es zuerst zurück.',
    item_already_discarded: 'Das Einzelstück ist bereits ausgetragen.',
    item_not_discarded: 'Das Einzelstück ist nicht ausgetragen.',
    item_linked: 'Das Einzelstück wurde schon benutzt und lässt sich nicht löschen. Tragen Sie es stattdessen aus, dann bleibt es auffindbar.',
    books_area_items_are_copies: 'In der Bücherverwaltung entstehen Einzelstücke als Exemplare eines Buchtitels. Bitte legen Sie sie im Abschnitt „Bücher“ an.',
    copy_name_fixed: 'Der Name eines Exemplars ist der Titel des Buchtitels. Bitte ändern Sie ihn im Abschnitt „Bücher“.',
    stock_not_found: 'Den Bestand gibt es nicht oder Sie dürfen ihn nicht sehen. Die Liste wurde neu geladen.',
    stock_linked: 'Der Bestand wurde schon bebucht und lässt sich nicht löschen. Tragen Sie stattdessen die Menge aus.',
    unit_locked: 'Die Einheit lässt sich nach der ersten Buchung nicht mehr ändern.',
    number_series_exhausted: 'Die Nummernreihe ist aufgebraucht.'
  },
  fallback: {
    area_create: 'Der Inventarbereich konnte nicht angelegt werden. Bitte versuchen Sie es erneut.',
    area_update: 'Der Inventarbereich konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    area_accounts: 'Die Konten konnten nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    area_delete: 'Der Inventarbereich konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.',
    location_create: 'Der Lagerort konnte nicht angelegt werden. Bitte versuchen Sie es erneut.',
    location_update: 'Der Lagerort konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    location_delete: 'Der Lagerort konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.',
    create: 'Der Eintrag konnte nicht angelegt werden. Bitte versuchen Sie es erneut.',
    update: 'Der Eintrag konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
    discard: 'Das Austragen ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
    restore: 'Das Zurückholen ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
    delete: 'Der Eintrag konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.',
    receipt: 'Der Zugang konnte nicht gebucht werden. Bitte versuchen Sie es erneut.',
    correction: 'Die Korrektur konnte nicht gebucht werden. Bitte versuchen Sie es erneut.'
  }
};

/**
 * Text zu einer abgelehnten Anfrage im Inventar. Eine zu große Abbuchung nennt die aktuelle Menge aus der Antwort
 * (`stock_insufficient`), damit die Eingabe gleich korrigiert werden kann.
 */
export function describeInventoryFailure(err: unknown, action: InventoryAction = 'create'): string {
  if (errorCode(err) === 'stock_insufficient') {
    const data = errorData<{ current_quantity?: unknown; unit?: unknown }>(err);
    const current = typeof data?.current_quantity === 'string' ? formatQuantity(data.current_quantity) : null;
    const unit = typeof data?.unit === 'string' ? ` ${data.unit}` : '';
    return current === null ? 'Vom Bestand ist nicht so viel vorhanden.' : `Vom Bestand ist nicht so viel vorhanden: Aktuell sind ${current}${unit} da. Bitte geben Sie eine kleinere Menge an.`;
  }
  return describeFailure(err, action, FAILURE_TEXTS);
}

/** Die Bereiche, in denen das Konto den Inhalt pflegt (Verantwortliche/r). */
export function managedAreas(areas: Area[]): Area[] {
  return areas.filter((a) => a.access.manage_content);
}
