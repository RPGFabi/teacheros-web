import { useState, type FormEvent } from 'react';
import { Button, Card, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { requiredTextProblem, type Item } from './inventory';
import { describeStage2Failure, MAX_DAMAGE_LENGTH, type Damage } from './stage2';

/**
 * Schaden an einem Einzelstück melden (Ticket #87, Glossar: Mängelmeldung): Text und optional das Datum (leer = heute). Jede
 * Meldung ist ein eigener Eintrag. Melden darf jedes Konto, das den Bereich sieht; auch nach dem Scan eines QR-Codes.
 */
export default function DamageReportForm({
  apiClient,
  item,
  onReported,
  onCancel
}: {
  apiClient: AxiosInstance;
  item: Pick<Item, 'id' | 'number' | 'name'>;
  onReported: (damage: Damage, message: string) => void;
  onCancel?: () => void;
}) {
  const [description, setDescription] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = requiredTextProblem(description, 'eine Beschreibung', MAX_DAMAGE_LENGTH);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined || busy) return;
    setBusy(true);
    setError(null);
    const body: Record<string, string> = { item_id: item.id, description: description.trim() };
    if (day !== '') body.day = day;
    try {
      const damage = (await apiClient.post<{ damage: Damage }>('/api/inventory/damages', body)).data.damage;
      setDescription('');
      setDay('');
      onReported(damage, `Der Schaden an ${item.number} ${item.name} ist gemeldet.`);
    } catch (err) {
      setError(describeStage2Failure(err, 'damage_report'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form aria-label="Schaden melden" onSubmit={(event) => void submit(event)}>
        <h3>Schaden melden</h3>
        <p>
          Einzelstück: {item.number} {item.name}
        </p>
        <FormField label="Was ist beschädigt?" htmlFor={`damage-description-${item.id}`}>
          <TextInput id={`damage-description-${item.id}`} value={description} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <FormField label="Datum (leer = heute)" htmlFor={`damage-day-${item.id}`}>
          <TextInput id={`damage-day-${item.id}`} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </FormField>
        <p aria-live="polite">{description !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
        {error && <p role="alert">{error}</p>}
        <Button type="submit" disabled={busy || problem !== undefined}>Schaden melden</Button>
        {onCancel && (
          <>
            {' '}
            <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
          </>
        )}
      </form>
    </Card>
  );
}
