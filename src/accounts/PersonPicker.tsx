import { useState } from 'react';
import { Button, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { formatDay } from '../shared/format';
import { type PersonCandidate, type PersonChoice, personName, searchPersons } from './persons';

interface Props {
  apiClient: AxiosInstance;
  /** Präfix der Feld-IDs, damit zwei Auswahlen auf einer Seite sich nicht stören. */
  idPrefix: string;
  value: PersonChoice | null;
  onChange: (choice: PersonChoice | null) => void;
  busy: boolean;
  /** Personen mit Konto wählbar (Erziehungsberechtigte, Ticket 100)? Beim Konto nicht: eine Person hat höchstens ein Konto. */
  allowWithAccount?: boolean;
  /** Einleitender Satz über der Auswahl. */
  intro?: string;
}

/** Geburtsdatum, Klasse und Konto ja/nein einer Person, so weit die API sie liefert. */
export function personFacts(person: PersonCandidate): string {
  const facts: string[] = [];
  if (person.details_visible) {
    if (person.birth_date) {
      facts.push(`geboren ${formatDay(person.birth_date)}`);
    }
    if (person.class_name) {
      facts.push(`Klasse ${person.class_name}`);
    } else if (person.is_student) {
      facts.push('Schüler/in ohne Klasse');
    }
  }
  if (person.children && person.children.length > 0) {
    facts.push(`Kinder: ${person.children.map((c) => `${c.first_name} ${c.last_name}`).join(', ')}`);
  }
  facts.push(person.has_account ? 'hat ein Konto' : 'kein Konto');
  return facts.join(' · ');
}

/**
 * Personenauswahl (Ticket #99): eine vorhandene Person suchen und wählen oder eine neue mit Vor- und Nachnamen anlegen. Personen mit
 * Konto erscheinen, lassen sich aber nicht wählen (eine Person hat höchstens ein Konto). Ob es eine neue Person schon gibt, prüft die
 * API beim Absenden (Dublettenhinweis).
 */
export default function PersonPicker({
  apiClient,
  idPrefix,
  value,
  onChange,
  busy,
  allowWithAccount = false,
  intro = 'Jedes Konto gehört zu einer Person. Wählen Sie eine vorhandene Person oder legen Sie eine neue an.'
}: Props) {
  const [mode, setMode] = useState<'search' | 'new'>(value?.kind === 'new' ? 'new' : 'search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PersonCandidate[] | null>(null);
  const [searchError, setSearchError] = useState(false);
  const [searching, setSearching] = useState(false);

  const search = async () => {
    setSearching(true);
    setSearchError(false);
    try {
      setResults(await searchPersons(apiClient, query.trim()));
    } catch {
      setSearchError(true);
      setResults(null);
    } finally {
      setSearching(false);
    }
  };

  const newChoice = value?.kind === 'new' ? value : { kind: 'new' as const, firstName: '', lastName: '' };

  return (
    <fieldset>
      <legend>Person</legend>
      <p>{intro}</p>
      <p>
        <Button
          variant={mode === 'search' ? 'primary' : 'secondary'}
          type="button"
          aria-pressed={mode === 'search'}
          onClick={() => {
            setMode('search');
            onChange(null);
          }}
        >
          Vorhandene Person
        </Button>{' '}
        <Button
          variant={mode === 'new' ? 'primary' : 'secondary'}
          type="button"
          aria-pressed={mode === 'new'}
          onClick={() => {
            setMode('new');
            onChange({ kind: 'new', firstName: '', lastName: '' });
          }}
        >
          Neue Person
        </Button>
      </p>
      {mode === 'search' && (
        <>
          {value?.kind === 'existing' && <p role="status">Gewählt: {personName(value.person)}</p>}
          <FormField label="Name suchen" htmlFor={`${idPrefix}-person-search`}>
            <TextInput
              id={`${idPrefix}-person-search`}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void search();
                }
              }}
            />
          </FormField>
          <Button variant="secondary" type="button" disabled={busy || searching} onClick={() => void search()}>
            Suchen
          </Button>
          {searchError && <p role="alert">Die Personen konnten nicht geladen werden.</p>}
          {results !== null && results.length === 0 && <p>Keine Person gefunden. Legen Sie eine neue an.</p>}
          {results !== null && results.length > 0 && (
            <ul aria-label="Gefundene Personen">
              {results.map((person) => (
                <li key={person.id}>
                  <strong>{personName(person)}</strong> <small>{personFacts(person)}</small>{' '}
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={busy || (!allowWithAccount && person.has_account) || (value?.kind === 'existing' && value.person.id === person.id)}
                    aria-label={`Person wählen: ${personName(person)}`}
                    onClick={() => onChange({ kind: 'existing', person })}
                  >
                    Wählen
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {mode === 'new' && (
        <>
          <FormField label="Vorname" htmlFor={`${idPrefix}-person-first`}>
            <TextInput
              id={`${idPrefix}-person-first`}
              autoComplete="off"
              value={newChoice.firstName}
              onChange={(e) => onChange({ ...newChoice, firstName: e.target.value, allowDuplicate: false })}
            />
          </FormField>
          <FormField label="Nachname" htmlFor={`${idPrefix}-person-last`}>
            <TextInput
              id={`${idPrefix}-person-last`}
              autoComplete="off"
              value={newChoice.lastName}
              onChange={(e) => onChange({ ...newChoice, lastName: e.target.value, allowDuplicate: false })}
            />
          </FormField>
        </>
      )}
    </fieldset>
  );
}
