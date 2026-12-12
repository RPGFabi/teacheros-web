import { useState, type FormEvent } from 'react';
import { Button, Checkbox, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import DuplicateHint from '../accounts/DuplicateHint';
import PersonPicker from '../accounts/PersonPicker';
import { isCompleteChoice, type PersonCandidate, type PersonChoice } from '../accounts/persons';
import InfoHint from './InfoHint';
import { CONTACT_HINT, RELATIONSHIP_OPTIONS, VIEW_HINT, type Relationship } from './guardians';

export interface GuardianDraft {
  person: PersonChoice;
  relationship: Relationship;
  canView: boolean;
  canContact: boolean;
  startsOn: string;
  endsOn: string;
}

interface Props {
  apiClient: AxiosInstance;
  busy: boolean;
  today: string;
  /** Kandidaten des Dublettenhinweises nach einem abgelehnten Absenden, sonst `null`. */
  duplicates: PersonCandidate[] | null;
  onSubmit: (draft: GuardianDraft) => void;
  onDismissDuplicates: () => void;
}

/**
 * „Erziehungsberechtigte/n zuordnen“ (Ticket 100): vorhandene Person suchen oder neu anlegen (auch eine Person mit Konto, etwa eine
 * Lehrkraft), Beziehung, Einsicht und Kontakt (anfangs ja, je mit Tooltip) und der Zeitraum (Ende optional). Gibt es eine neue Person
 * mit dem Namen schon, erscheint der Dublettenhinweis mit „vorhandene Person nehmen“ und „trotzdem neu anlegen“.
 */
export default function GuardianAddForm({ apiClient, busy, today, duplicates, onSubmit, onDismissDuplicates }: Props) {
  const [person, setPerson] = useState<PersonChoice | null>(null);
  const [relationship, setRelationship] = useState<Relationship>('mother');
  const [canView, setCanView] = useState(true);
  const [canContact, setCanContact] = useState(true);
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState('');
  const [pickerKey, setPickerKey] = useState(0);

  const problem = endsOn !== '' && endsOn < startsOn ? 'Das Ende darf nicht vor dem Beginn liegen.' : startsOn === '' ? 'Bitte den Beginn angeben.' : undefined;

  const draft = (choice: PersonChoice): GuardianDraft => ({ person: choice, relationship, canView, canContact, startsOn, endsOn });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isCompleteChoice(person) && problem === undefined) {
      onSubmit(draft(person));
    }
  };

  return (
    <>
      <form aria-label="Erziehungsberechtigte/n zuordnen" onSubmit={submit}>
        <h3>Erziehungsberechtigte/n zuordnen</h3>
        <PersonPicker
          key={pickerKey}
          apiClient={apiClient}
          idPrefix="guardian"
          value={person}
          onChange={setPerson}
          busy={busy}
          allowWithAccount
          intro="Wählen Sie eine vorhandene Person, auch eine mit Konto, oder legen Sie eine neue an. Telefon und Adresse pflegen Sie danach an der Person."
        />
        <FormField label="Beziehung" htmlFor="guardian-relationship">
          <Select id="guardian-relationship" value={relationship} options={RELATIONSHIP_OPTIONS} onChange={(e) => setRelationship(e.target.value as Relationship)} />
        </FormField>
        <p>
          <Checkbox label="Einsicht" checked={canView} onChange={() => setCanView((v) => !v)} /> <InfoHint title="Einsicht" text={VIEW_HINT} />
        </p>
        <p>
          <Checkbox label="Kontakt" checked={canContact} onChange={() => setCanContact((v) => !v)} /> <InfoHint title="Kontakt" text={CONTACT_HINT} />
        </p>
        <FormField label="Gültig von" htmlFor="guardian-starts-on">
          <TextInput id="guardian-starts-on" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </FormField>
        <FormField label="Gültig bis (optional, letzter Tag)" htmlFor="guardian-ends-on">
          <TextInput id="guardian-ends-on" type="date" min={startsOn} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </FormField>
        <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || !isCompleteChoice(person) || problem !== undefined}>Zuordnen</Button>
      </form>
      {duplicates !== null && person !== null && (
        <DuplicateHint
          candidates={duplicates}
          busy={busy}
          allowWithAccount
          onTakeExisting={(existing) => {
            const choice: PersonChoice = { kind: 'existing', person: existing };
            setPerson(choice);
            setPickerKey((k) => k + 1);
            onSubmit(draft(choice));
          }}
          onCreateAnyway={() => {
            if (person.kind === 'new') {
              const choice: PersonChoice = { ...person, allowDuplicate: true };
              setPerson(choice);
              onSubmit(draft(choice));
            }
          }}
          onCancel={onDismissDuplicates}
        />
      )}
    </>
  );
}
