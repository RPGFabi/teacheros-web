import { useState, type FormEvent } from 'react';
import { Button, Card, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { apiQuantity, formatQuantity, MAX_REASON_LENGTH, optionalTextProblem, quantityProblem, type Stock } from './inventory';
import { describeDamageFailure } from './damages';

/**
 * Entnahme aus einem Bestand (Ticket #87, Glossar: Entnahme): Menge, optional Datum (leer = heute) und Grund. Das Konto setzt
 * die API aus der Anmeldung. Eine zu große Menge zeigt die aktuelle Menge aus der Antwort. Entschieden wird das Recht in der API
 * ({@code POST /api/inventory/stocks/:id/withdrawal}); die Oberfläche bietet die Entnahme nur an, wo `access.withdraw` gilt.
 */
export default function WithdrawForm({
  apiClient,
  stock,
  onWithdrawn,
  onCancel
}: {
  apiClient: AxiosInstance;
  stock: Stock;
  /** Mit dem Bestand nach der Buchung und dem Text für die Erfolgsmeldung. */
  onWithdrawn: (stock: Stock, message: string) => void;
  onCancel?: () => void;
}) {
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problem = quantityProblem(quantity, { allowZero: false }) ?? optionalTextProblem(reason, 'Der Grund', MAX_REASON_LENGTH);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined || busy) return;
    setBusy(true);
    setError(null);
    const body: Record<string, string> = { quantity: apiQuantity(quantity) };
    if (reason.trim() !== '') body.reason = reason.trim();
    if (day !== '') body.day = day;
    try {
      const updated = (await apiClient.post<{ stock: Stock }>(`/api/inventory/stocks/${stock.id}/withdrawal`, body)).data.stock;
      setQuantity('');
      setReason('');
      setDay('');
      onWithdrawn(updated, `Entnommen: ${formatQuantity(body.quantity)} ${stock.unit} ${stock.name}. Jetzt noch ${formatQuantity(updated.quantity)} ${updated.unit}.`);
    } catch (err) {
      setError(describeDamageFailure(err, 'withdraw'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form aria-label="Entnahme" onSubmit={(event) => void submit(event)}>
        <h2>Entnahme: {stock.name}</h2>
        <p>
          Aktuell: {formatQuantity(stock.quantity)} {stock.unit}
          {stock.minimum !== null && <>, Mindestbestand {formatQuantity(stock.minimum)} {stock.unit}</>}
        </p>
        <FormField label={`Menge (${stock.unit})`} htmlFor="withdraw-quantity">
          <TextInput id="withdraw-quantity" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </FormField>
        <FormField label="Grund (optional)" htmlFor="withdraw-reason">
          <TextInput id="withdraw-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="z. B. Versuch in der 8b" />
        </FormField>
        <FormField label="Datum (leer = heute)" htmlFor="withdraw-day">
          <TextInput id="withdraw-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </FormField>
        <p aria-live="polite">{quantity !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
        {error && <p role="alert">{error}</p>}
        <Button type="submit" disabled={busy || problem !== undefined}>Entnehmen</Button>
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
