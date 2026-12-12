import { useState, type FormEvent } from 'react';
import { Button, Card, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import PersonPicker from './PersonPicker';
import { isCompleteChoice, type PersonChoice } from './persons';

interface Props {
  apiClient: AxiosInstance;
  busy: boolean;
  /** Laedt ein; `clear` leert die Felder und wird gleich nach der erfolgreichen Anfrage gerufen, noch vor dem Neuladen der Liste. */
  onInvite: (email: string, loginName: string, person: PersonChoice, clear: () => void) => void;
}

/** „Konto einladen“ (Ticket #26): E-Mail und/oder Anmeldename, dazu die Person des Kontos (Pflicht, Ticket #99). */
export default function InvitationForm({ apiClient, busy, onInvite }: Props) {
  const [email, setEmail] = useState('');
  const [loginName, setLoginName] = useState('');
  const [person, setPerson] = useState<PersonChoice | null>(null);
  // Neu aufgebaut nach dem Leeren, damit auch Suche und Modus der Personenauswahl zurückgesetzt sind.
  const [pickerKey, setPickerKey] = useState(0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isCompleteChoice(person)) {
      return;
    }
    onInvite(email.trim(), loginName.trim(), person, () => {
      setEmail('');
      setLoginName('');
      setPerson(null);
      setPickerKey((k) => k + 1);
    });
  };

  const hasIdentifier = email.trim() !== '' || loginName.trim() !== '';

  return (
    <Card className="pw-card">
      <form onSubmit={submit}>
        <h2>Konto einladen</h2>
        <PersonPicker key={pickerKey} apiClient={apiClient} idPrefix="invite" value={person} onChange={setPerson} busy={busy} />
        <FormField label="E-Mail (optional)" htmlFor="invite-email">
          <TextInput id="invite-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <FormField label="Anmeldename (optional)" htmlFor="invite-login-name">
          <TextInput id="invite-login-name" autoComplete="off" value={loginName} onChange={(e) => setLoginName(e.target.value)} />
        </FormField>
        <p>
          Mit E-Mail-Adresse bekommt die Person die Einladung per Mail; ohne Anmeldenamen meldet sie sich mit der E-Mail-Adresse an.
          Ohne E-Mail-Adresse erscheint ein Einladungscode auf einer druckbaren Einladungskarte.
        </p>
        <Button type="submit" disabled={busy || !hasIdentifier || !isCompleteChoice(person)}>Einladen</Button>
      </form>
    </Card>
  );
}
