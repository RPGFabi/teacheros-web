import { describeFailure, errorCode, type FailureTexts } from '../api/errors';
import { describeInventoryFailure, type AccountRef, type AreaRef } from './inventory';
import type { LoanStudent } from './loans';

/**
 * Entnahme, Mindestbestand und Schäden (Ticket #87). Eigene Datei, damit die Typen und Fehlertexte der Grundlage (#86) und der
 * Bücher (#88) unverändert bleiben.
 */

/** Schaden an einem Einzelstück (später auch an einem Exemplar) laut `GET /api/inventory/damages`. */
export interface Damage {
  id: string;
  description: string;
  status: 'open' | 'repaired';
  reported_on: string;
  reported_by: AccountRef;
  repaired_on: string | null;
  repaired_by: AccountRef | null;
  area: AreaRef | null;
  subject: { id: string; kind: string; number: string | null; name: string | null };
  /** Die Ausleihe, in der der Schaden entstand (Ticket #89); bei Einzelstücken immer leer. */
  loan_id: string | null;
  /** Die Schüler/in der Ausleihe; die API nennt sie (wie `loan_id`) nur den Verantwortlichen der Bücherverwaltung, sonst fehlt sie. */
  student?: LoanStudent | null;
}

export type Stage2Action = 'withdraw' | 'damage_report' | 'damage_repair' | 'lookup';

export const MAX_DAMAGE_LENGTH = 500;

/** Der eine Text für alles, was es nicht gibt oder was das Konto nicht sehen darf: unbekannt und versteckt sehen gleich aus. */
export const NOT_FOUND = 'Dazu gibt es nichts, oder Sie dürfen es nicht sehen.';

const FAILURE_TEXTS: FailureTexts<Stage2Action> = {
  codes: {
    forbidden: 'Dafür fehlt Ihnen das Recht in diesem Inventarbereich. Entnehmen dürfen nur, die der Bereich dafür vorsieht; als repariert markieren nur die Verantwortlichen.',
    invalid_request: 'Bitte prüfen Sie Ihre Eingaben.',
    stock_not_found: 'Den Bestand gibt es nicht oder Sie dürfen ihn nicht sehen.',
    item_not_found: 'Das Einzelstück gibt es nicht oder Sie dürfen es nicht sehen.',
    number_not_found: NOT_FOUND,
    damage_not_found: 'Den Schaden gibt es nicht oder Sie dürfen ihn nicht sehen. Die Liste wurde neu geladen.',
    damage_already_repaired: 'Der Schaden ist bereits als repariert markiert.',
    item_discarded: 'Das Einzelstück ist ausgetragen. Schäden lassen sich nur an vorhandenen Einzelstücken melden.',
    area_not_found: 'Den Inventarbereich gibt es nicht oder Sie dürfen ihn nicht sehen.'
  },
  fallback: {
    withdraw: 'Die Entnahme konnte nicht gebucht werden. Bitte versuchen Sie es erneut.',
    damage_report: 'Der Schaden konnte nicht gemeldet werden. Bitte versuchen Sie es erneut.',
    damage_repair: 'Der Schaden konnte nicht als repariert markiert werden. Bitte versuchen Sie es erneut.',
    lookup: 'Die Suche ist fehlgeschlagen. Bitte versuchen Sie es erneut.'
  }
};

/** Text zu einer abgelehnten Anfrage; eine zu große Entnahme nennt die aktuelle Menge (wie bei den Buchungen der Bestände). */
export function describeStage2Failure(err: unknown, action: Stage2Action): string {
  return errorCode(err) === 'stock_insufficient' ? describeInventoryFailure(err) : describeFailure(err, action, FAILURE_TEXTS);
}
