import { useState, type FormEvent } from 'react';
import { Button, FormField, Select, TextInput } from '@hoelzle/react-ui';
import { PHONE_LABEL, phoneProblem, type Address, type Phone, type PhoneLabel } from './guardians';

interface Props {
  idPrefix: string;
  phones: Phone[];
  address: Address | null;
  busy: boolean;
  onSave: (phones: Phone[], address: Address | null) => void;
  onCancel: () => void;
}

const LABEL_OPTIONS = (Object.keys(PHONE_LABEL) as PhoneLabel[]).map((value) => ({ value, label: PHONE_LABEL[value] }));

/**
 * Kontaktdaten einer erziehungsberechtigten Person (Ticket 100): beliebig viele Telefonnummern mit Bezeichnung und eine Postadresse,
 * beides freiwillig. Sie hängen an der Person und gelten damit für alle ihre Kinder.
 */
export default function ContactDetailsForm({ idPrefix, phones: initialPhones, address: initialAddress, busy, onSave, onCancel }: Props) {
  const [phones, setPhones] = useState<Phone[]>(initialPhones);
  const [street, setStreet] = useState(initialAddress?.street ?? '');
  const [postalCode, setPostalCode] = useState(initialAddress?.postal_code ?? '');
  const [city, setCity] = useState(initialAddress?.city ?? '');

  const addressParts = [street.trim(), postalCode.trim(), city.trim()];
  const addressProblem =
    addressParts.some((p) => p !== '') && addressParts.some((p) => p === '') ? 'Bitte Straße, Postleitzahl und Ort vollständig angeben oder alle leer lassen.' : undefined;
  const problem = phones.map((p) => phoneProblem(p.number)).find((p) => p !== undefined) ?? addressProblem;

  const setPhone = (index: number, change: Partial<Phone>) => setPhones((list) => list.map((p, i) => (i === index ? { ...p, ...change } : p)));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) return;
    onSave(
      phones.map((p) => ({ label: p.label, number: p.number.trim() })),
      addressParts.every((p) => p === '') ? null : { street: addressParts[0], postal_code: addressParts[1], city: addressParts[2] }
    );
  };

  return (
    <form aria-label="Kontaktdaten" onSubmit={submit}>
      <h4>Telefonnummern</h4>
      {phones.length === 0 && <p>Keine Telefonnummer.</p>}
      {phones.map((phone, index) => (
        <p key={index}>
          <FormField label={`Bezeichnung ${index + 1}`} htmlFor={`${idPrefix}-phone-label-${index}`}>
            <Select id={`${idPrefix}-phone-label-${index}`} value={phone.label} options={LABEL_OPTIONS} onChange={(e) => setPhone(index, { label: e.target.value as PhoneLabel })} />
          </FormField>
          <FormField label={`Nummer ${index + 1}`} htmlFor={`${idPrefix}-phone-number-${index}`}>
            <TextInput id={`${idPrefix}-phone-number-${index}`} type="tel" value={phone.number} onChange={(e) => setPhone(index, { number: e.target.value })} />
          </FormField>
          <Button variant="ghost" type="button" disabled={busy} onClick={() => setPhones((list) => list.filter((_, i) => i !== index))}>
            Nummer {index + 1} entfernen
          </Button>
        </p>
      ))}
      <Button variant="secondary" type="button" disabled={busy} onClick={() => setPhones((list) => [...list, { label: 'mobile', number: '' }])}>
        Nummer hinzufügen
      </Button>
      <h4>Postadresse</h4>
      <FormField label="Straße und Hausnummer" htmlFor={`${idPrefix}-street`}>
        <TextInput id={`${idPrefix}-street`} value={street} onChange={(e) => setStreet(e.target.value)} />
      </FormField>
      <FormField label="Postleitzahl" htmlFor={`${idPrefix}-postal`}>
        <TextInput id={`${idPrefix}-postal`} value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
      </FormField>
      <FormField label="Ort" htmlFor={`${idPrefix}-city`}>
        <TextInput id={`${idPrefix}-city`} value={city} onChange={(e) => setCity(e.target.value)} />
      </FormField>
      <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
      <Button type="submit" disabled={busy || problem !== undefined}>Kontaktdaten speichern</Button>{' '}
      <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>Abbrechen</Button>
    </form>
  );
}
