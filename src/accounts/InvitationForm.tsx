import { useState, type FormEvent } from 'react';
import { Button, Card, FormField, TextInput } from '@hoelzle/react-ui';

interface Props {
  busy: boolean;
  /** Laedt ein; liefert, ob es gelang (dann werden die Felder geleert). */
  onInvite: (email: string, loginName: string) => Promise<boolean>;
}

/** „Konto einladen“ (Ticket #26): E-Mail und/oder Anmeldename. */
export default function InvitationForm({ busy, onInvite }: Props) {
  const [email, setEmail] = useState('');
  const [loginName, setLoginName] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onInvite(email.trim(), loginName.trim()).then((ok) => {
      if (ok) {
        setEmail('');
        setLoginName('');
      }
    });
  };

  return (
    <Card>
      <form onSubmit={submit}>
        <h2>Konto einladen</h2>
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
        <Button type="submit" disabled={busy || (email.trim() === '' && loginName.trim() === '')}>Einladen</Button>
      </form>
    </Card>
  );
}
