import { useRef, useState } from 'react';
import { Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import ScanInput from './ScanInput';
import { describeBooksFailure, ISBN_NOT_COPY_NUMBER_TEXT, isIsbnBarcode, type Copy } from './books';

interface Entry {
  key: number;
  code: string;
  status: 'ok' | 'already' | 'error';
  text: string;
}

const MAX_LOG = 50;

/**
 * Vorhandene Bücher übernehmen, indem man ihre aufgeklebten Strichcodes nacheinander scannt (Ticket #88, Source of Truth 17.17
 * Nr. 8): ein Handscanner tippt den Code und drückt Enter ({@link ScanInput}); jeder Code wird als Exemplar des gewählten
 * Buchtitels übernommen. Die Anfragen laufen der Reihe nach, auch wenn schneller gescannt wird, als der Server antwortet; jeder Scan
 * zeigt sein Ergebnis in der Liste darunter. Derselbe Code noch einmal für denselben Buchtitel ist kein Fehler („bereits
 * übernommen“). Eine ISBN wird nicht als Nummer angenommen. Neu erzeugte Nummern überspringen die übernommenen Codes.
 */
export default function CopyAdoptPanel({ apiClient, titleId, onAdopted }: { apiClient: AxiosInstance; titleId: string; onAdopted: () => void }) {
  const [log, setLog] = useState<Entry[]>([]);
  const [waiting, setWaiting] = useState(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const counter = useRef(0);

  const push = (code: string, status: Entry['status'], text: string) =>
    setLog((entries) => [{ key: ++counter.current, code, status, text }, ...entries].slice(0, MAX_LOG));

  const scan = (code: string) => {
    if (isIsbnBarcode(code)) {
      push(code, 'error', ISBN_NOT_COPY_NUMBER_TEXT);
      return;
    }
    pending.current += 1;
    setWaiting(pending.current);
    chain.current = chain.current.then(async () => {
      try {
        const { data } = await apiClient.post<{ copy: Copy; already_adopted: boolean }>(`/api/inventory/books/titles/${titleId}/adopt`, { barcode: code });
        push(code, data.already_adopted ? 'already' : 'ok', data.already_adopted ? 'Bereits übernommen.' : 'Übernommen.');
      } catch (err) {
        push(code, 'error', describeBooksFailure(err, 'adopt'));
      } finally {
        pending.current -= 1;
        setWaiting(pending.current);
        if (pending.current === 0) onAdopted();
      }
    });
  };

  const adopted = log.filter((e) => e.status === 'ok').length;

  return (
    <Card>
      <section aria-label="Vorhandene Bücher scannen">
        <h2>Vorhandene Bücher übernehmen (Scan)</h2>
        <p>
          Scannen Sie die aufgeklebten Strichcodes der Bücher dieses Buchtitels nacheinander mit dem Handscanner; jeder Code wird mit Enter übernommen.
          Neue Nummern überspringen die übernommenen Codes. Eine ISBN ist keine Nummer eines Exemplars.
        </p>
        <ScanInput label="Strichcode des Buchs" submitLabel="Übernehmen" placeholder="Strichcode scannen" onScan={scan} />
        {waiting > 0 && <p aria-live="polite">{waiting} {waiting === 1 ? 'Code wird' : 'Codes werden'} übernommen …</p>}
        {log.length > 0 && (
          <>
            <p role="status">{adopted} {adopted === 1 ? 'Buch' : 'Bücher'} in dieser Sitzung übernommen.</p>
            <ul aria-label="Gescannte Bücher">
              {log.map((e) => (
                <li key={e.key}>
                  <strong>{e.code}</strong>: {e.status === 'error' ? <span role="alert">{e.text}</span> : e.text}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </Card>
  );
}
