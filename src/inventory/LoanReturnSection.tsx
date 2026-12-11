import { useMemo, useRef, useState } from 'react';
import { Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import CameraScanner from './CameraScanner';
import { NextDamageField, useNextDamage } from './NextDamage';
import ScanInput from './ScanInput';
import { describeLoanFailure, studentName, type Loan } from './loans';
import { createScanQueue } from './scanQueue';

interface Result {
  key: number;
  code: string;
  state: 'pending' | 'returned' | 'failed';
  text: string;
}

/** Ein Scan mit dem Schadenstext, der beim Scan galt. */
interface Scan {
  code: string;
  damage: string;
}

/**
 * Abschnitt „Rückgabe“ (Ticket #89): zur Rückgabe genügt der Scan des Exemplars, die Schüler/in muss nicht gewählt werden. Ein
 * Schaden kann als Text dazu, er gilt für das nächste gescannte Buch (und wird danach geleert) und hängt am Exemplar und an der
 * Ausleihe. Der Text wird beim Scan gebunden, nicht erst, wenn die Warteschlange den Scan abarbeitet ({@link useNextDamage}). Die
 * Scans laufen strikt der Reihe nach. Nur für die Verantwortlichen der Bücherverwaltung.
 */
export default function LoanReturnSection({ apiClient }: { apiClient: AxiosInstance }) {
  const damage = useNextDamage();
  const [results, setResults] = useState<Result[]>([]);
  const counter = useRef(0);
  const { restore } = damage;

  const queue = useMemo(
    () =>
      createScanQueue<Scan>(async ({ code, damage: text }) => {
        const key = ++counter.current;
        setResults((rows) => [...rows, { key, code, state: 'pending', text: 'wird zurückgenommen …' }]);
        const set = (state: Result['state'], message: string) => setResults((rows) => rows.map((r) => (r.key === key ? { ...r, state, text: message } : r)));
        try {
          const body: Record<string, unknown> = { number: code };
          if (text !== '') body.damage = text;
          const { loan } = (await apiClient.post<{ loan: Loan }>('/api/inventory/books/loans/return', body)).data;
          set('returned', `${loan.copy.title.title} (${loan.copy.number}) von ${studentName(loan.student)}${loan.class ? ` (${loan.class.name})` : ''} zurückgenommen.${text !== '' ? ' Schaden gemeldet.' : ''}`);
        } catch (err) {
          set('failed', describeLoanFailure(err, 'return'));
          // Scheitert die Rückgabe, bleibt der Schadenstext erhalten, solange nichts Neues im Feld steht.
          restore(text);
        }
      }),
    [apiClient, restore]
  );
  const scan = (code: string) => void queue.push({ code, damage: damage.take() });

  return (
    <Card>
      <section aria-label="Rückgabe">
        <h2>Bücher zurücknehmen</h2>
        <p>Scannen Sie das Buch. Die Schüler/in müssen Sie nicht wählen.</p>
        <NextDamageField
          damage={damage}
          id="loan-return-damage"
          label="Schaden zum nächsten Buch (optional)"
          hint="Der Text gilt nur für das nächste gescannte Buch und wird danach geleert."
        />
        <ScanInput label="Nummer des Buchs" submitLabel="Zurücknehmen" placeholder="Buch scannen" disabled={damage.tooLong} onScan={scan}>
          <CameraScanner onScan={scan} disabled={damage.tooLong} />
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
