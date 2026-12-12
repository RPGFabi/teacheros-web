import type { AxiosInstance } from 'axios';

/** Die Person eines Kontos (Ticket #99): Kennung und Name. Der Schuladmin hat keine (`null`). */
export interface PersonRef {
  id: string;
  first_name: string;
  last_name: string;
}

/**
 * Eine Person laut Personensuche (`GET /api/persons`) oder Dublettenhinweis (`candidates`). Geburtsdatum, Schülerschaft und Klasse
 * liefert die API nur, wenn der Betrachter Schüler/innen sehen darf (`details_visible`); sonst sind sie `null`.
 */
export interface PersonCandidate extends PersonRef {
  has_account: boolean;
  details_visible: boolean;
  is_student: boolean | null;
  birth_date: string | null;
  class_name: string | null;
  /** Kinder der Person (Ticket 100); nur mit `guardians.view` oder `guardians.manage`, sonst `null` (ältere Antworten: fehlt). */
  children?: PersonRef[] | null;
}

/** Was eine Einladung oder das Umhängen als Person mitschickt: eine vorhandene oder eine neue (mit oder ohne Dublettenfreigabe). */
export type PersonChoice =
  | { kind: 'existing'; person: PersonRef }
  | { kind: 'new'; firstName: string; lastName: string; allowDuplicate?: boolean };

/** Die Felder des Anfragekörpers zu einer {@link PersonChoice}. */
export function personBody(choice: PersonChoice): Record<string, unknown> {
  return choice.kind === 'existing'
    ? { person_id: choice.person.id }
    : { person: { first_name: choice.firstName.trim(), last_name: choice.lastName.trim() }, ...(choice.allowDuplicate && { allow_duplicate: true }) };
}

/** „Nachname, Vorname“; ohne Person ein Gedankenstrich. */
export function personName(person: Pick<PersonRef, 'first_name' | 'last_name'> | null | undefined): string {
  return person ? `${person.last_name}, ${person.first_name}` : '–';
}

/** Name der gewählten Person für Rückmeldungen. */
export function choiceName(choice: PersonChoice): string {
  return choice.kind === 'existing' ? personName(choice.person) : personName({ first_name: choice.firstName.trim(), last_name: choice.lastName.trim() });
}

/** Ist die Auswahl vollständig (vorhandene Person oder beide Namen der neuen)? */
export function isCompleteChoice(choice: PersonChoice | null): choice is PersonChoice {
  return choice !== null && (choice.kind === 'existing' || (choice.firstName.trim() !== '' && choice.lastName.trim() !== ''));
}

/** Personensuche für Einladen und Umhängen (höchstens 20 Treffer). */
export async function searchPersons(apiClient: AxiosInstance, query: string): Promise<PersonCandidate[]> {
  const { data } = await apiClient.get<{ persons: PersonCandidate[] }>('/api/persons', { params: { q: query } });
  return data.persons;
}

/** Die Kandidaten aus einer abgelehnten Anfrage mit Code `person_duplicate`, sonst `null`. */
export function duplicateCandidates(err: unknown): PersonCandidate[] | null {
  const data = (err as { response?: { data?: { code?: unknown; candidates?: unknown } } })?.response?.data;
  return data?.code === 'person_duplicate' && Array.isArray(data.candidates) ? (data.candidates as PersonCandidate[]) : null;
}

/** Fehlertexte zur Person (Ticket #99), für Einladen und Umhängen gleich. */
export const PERSON_ERROR_TEXT: Record<string, string> = {
  person_required: 'Bitte wählen Sie eine Person oder legen Sie eine neue an. Jedes Konto gehört zu einer Person.',
  person_not_found: 'Diese Person gibt es nicht mehr.',
  person_has_account: 'Diese Person hat schon ein Konto. Eine Person hat höchstens ein Konto.',
  account_has_other_person: 'Dieses Konto gehört schon zu einer anderen Person. Ein Konto hängen Sie im Kontodetail um.',
  same_person: 'Das Konto gehört schon zu dieser Person.',
  self_person_change: 'Ihr eigenes Konto können Sie nicht auf eine andere Person umhängen.'
};
