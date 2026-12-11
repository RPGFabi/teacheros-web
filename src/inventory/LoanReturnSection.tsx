import { useMemo, useRef, useState } from 'react';
import { Card, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import CameraScanner from './CameraScanner';
import ScanInput from './ScanInput';
import { describeLoanFailure, studentName, type Loan } from './loans';
import { createScanQueue } from './scanQueue';

interface Result {
  key: number;
  code: string;
  state: 'pending' | 'returned' | 'failed';
  text: string;
}

/** Wie in der API: Schadenstext bis 500 Zeichen. */
export const MAX_DAMAGE_LENGTH = 500;

/**
 * Abschnitt „Rückgabe“ (Ticket #89): zur Rückgabe genügt der Scan des Exemplars, die Schüler/in muss nicht gewählt werden. Ein
 * Schaden kann als Text dazu, er gilt für das nächste gescannte Buch (und wird danach geleert) und hängt am Exemplar und an der
 * Ausleihe. Die Scans laufen strikt der Reihe nach. Nur für die Verantwortlichen der Bücherverwaltung.
 */
export default function LoanReturnSection({ apiClient }: { apiClient: AxiosInstance }) {
  const [damage, setDamage] = useState('');
  const damageRef = useRef('');
  damageRef.current = damage;
  const [results, setResults] = useState<Result[]>([]);
  const counter = useRef(0);

  const queue = useMemo(
    () =>
      createScanQueue(async (code) => {
        const key = ++counter.current;
        // Der Text gehört zu diesem Scan: er wird jetzt entnommen und das Feld sofort frei für das nächste Buch.
        const text = damageRef.current.trim();
        if (text !== '') setDamage('');
        setResults((rows) => [...rows, { key, code, state: 'pending', text: 'wird zurückgenommen …' }]);
        const set = (state: Result['state'], message: string) => setResults((rows) => rows.map((r) => (r.key === key ? { ...r, state, text: message } : r)));
        try {
          const body: Record<string, unknown> = { number: code };
          if (text !== '') body.damage = text;
          const { loan } = (await apiClient.post<{ loan: Loan }>('/api/inventory/books/loans/return', body)).data;
          set('returned', `${loan.copy.title.title} (${loan.copy.number}) von ${studentName(loan.student)}${loan.class ? ` (${loan.class.name})` : ''} zurückgenommen.${text !== '' ? ' Schaden gemeldet.' : ''}`);
        } catch (err) {
          set('failed', describeLoanFailure(err, 'return'));
          // Scheitert die Rückgabe, bleibt der Schadenstext für den nächsten Versuch erhalten.
          if (text !== '') setDamage((current) => (current === '' ? text : current));
        }
      }),
    [apiClient]
  );
  const scan = (code: string) => void queue.push(code);
  const tooLong = damage.trim().length > MAX_DAMAGE_LENGTH;

  return (
    <Card>
      <section aria-label="Rückgabe">
        <h2>Bücher zurücknehmen</h2>
        <p>Scannen Sie das Buch. Die Schüler/in müssen Sie nicht wählen.</p>
        <FormField label="Schaden zum nächsten Buch (optional)" htmlFor="loan-return-damage">
          <TextInput id="loan-return-damage" value={damage} onChange={(e) => setDamage(e.target.value)} placeholder="z. B. Einband gerissen" />
        </FormField>
        <p>Der Text gilt nur für das nächste gescannte Buch und wird danach geleert.</p>
        {tooLong && <p role="alert">Bitte beschreiben Sie den Schaden mit höchstens {MAX_DAMAGE_LENGTH} Zeichen.</p>}
        <ScanInput label="Nummer des Buchs" submitLabel="Zurücknehmen" placeholder="Buch scannen" disabled={tooLong} onScan={scan}>
          <CameraScanner onScan={scan} disabled={tooLong} />
        </ScanInput>
        <ul aria-label="Zurückgenommene Bücher">
          {results.map((r) => (
            <li key={r.key} role={r.state === 'failed' ? 'alert' : undefined}>
              <strong>{r.code}:</strong> {r.text}
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}
