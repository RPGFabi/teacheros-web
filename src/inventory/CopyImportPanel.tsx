import { useRef, useState } from 'react';
import { Button, Card } from '@hoelzle/react-ui';
import { errorData } from '../api/errors';
import type { AxiosInstance } from 'axios';
import { bytesToBase64, describeBooksFailure, MAX_IMPORT_BYTES, type BooksAction, type ImportResult } from './books';

/** Liest die Datei als Bytes (FileReader, damit es überall funktioniert); der Zeichensatz wird erst in der API erkannt. */
function readBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/** Am Ergebnis einer abgelehnten Übernahme (409 `import_has_errors`) hängen dieselben Zeilen wie an der Vorschau. */
function importResultOf(err: unknown): ImportResult | null {
  const data = errorData<Partial<ImportResult>>(err);
  return data !== undefined && Array.isArray(data.lines) && data.summary !== undefined ? (data as ImportResult) : null;
}

const MAX_ROWS_SHOWN = 100;

/**
 * Vorhandene Exemplare per CSV übernehmen (Ticket #88, Source of Truth 17.17 Nr. 8). Die Datei wird erst geprüft: die Vorschau
 * ändert nichts und nennt je Zeile, ob sie übernommen werden kann oder warum nicht (z. B. eine ISBN als Nummer, ein Strichcode
 * doppelt in der Datei oder schon vergeben). „Übernehmen“ ist nur ohne Fehler möglich und übernimmt dann alles auf einmal oder
 * nichts. Laufende Ausleihen aus dem bisherigen Programm gibt es in der Datei nicht und werden nicht übernommen.
 */
export default function CopyImportPanel({ apiClient, onImported }: { apiClient: AxiosInstance; onImported: () => void }) {
  const [file, setFile] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const call = async (action: BooksAction, commit: boolean, content: string): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const { data } = await apiClient.post<ImportResult>('/api/inventory/books/import', { file: content, commit });
      setResult(commit ? null : data);
      if (commit) {
        setFile(null);
        setFileName('');
        setNotice(`${data.summary.copies} Exemplare übernommen${data.summary.new_titles > 0 ? `, ${data.summary.new_titles} neue Buchtitel angelegt` : ''}.`);
        onImported();
      }
      return true;
    } catch (err) {
      setError(describeBooksFailure(err, action));
      const rejected = importResultOf(err);
      if (rejected !== null) setResult(rejected);
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const choose = async (selected: File | undefined) => {
    setResult(null);
    setNotice(null);
    setError(null);
    setFile(null);
    setFileName('');
    if (selected === undefined) return;
    if (selected.size > MAX_IMPORT_BYTES) {
      setError('Die Datei ist zu groß. Bitte teilen Sie sie auf.');
      return;
    }
    const content = bytesToBase64(await readBytes(selected));
    setFile(content);
    setFileName(selected.name);
    await call('import_preview', false, content);
  };

  const shown = result === null ? [] : [...result.lines.filter((l) => l.status === 'error'), ...result.lines.filter((l) => l.status === 'ok')].slice(0, MAX_ROWS_SHOWN);

  return (
    <Card>
      <section aria-label="Exemplare per CSV übernehmen">
        <h2>Vorhandene Exemplare per CSV übernehmen</h2>
        <p>
          Eine Zeile je Exemplar. Die erste Zeile nennt die Spalten: <code>Titel;ISBN;Strichcode</code> (die Spalte ISBN ist freiwillig). Trennzeichen
          Semikolon, Komma oder Tabulator, Zeichensatz UTF-8 oder Windows-1252. Der Strichcode ist die aufgeklebte Nummer des Buchs, keine ISBN. Bücher aus der
          Datei gehören zu dem Buchtitel mit diesem Titel; gibt es ihn noch nicht, wird er angelegt. Laufende Ausleihen werden nicht übernommen.
        </p>
        <label htmlFor="import-file">CSV-Datei</label>{' '}
        <input id="import-file" type="file" accept=".csv,.txt,text/csv,text/plain" disabled={busy} onChange={(e) => void choose(e.target.files?.[0])} />
        {busy && <p>Bitte warten …</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {result !== null && (
          <>
            <p role="status">
              {fileName !== '' && <>{fileName}: </>}
              {result.summary.lines} Zeilen, {result.summary.ok} bereit, {result.summary.errors} Fehler
              {result.summary.errors === 0 && <>; {result.summary.new_titles} neue Buchtitel</>}.
            </p>
            {result.summary.errors > 0 && <p>Beheben Sie die Fehler in der Datei und wählen Sie sie erneut. Es wird erst übernommen, wenn alle Zeilen stimmen.</p>}
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Zeile</th>
                  <th scope="col">Titel</th>
                  <th scope="col">Strichcode</th>
                  <th scope="col">Ergebnis</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((line) => (
                  <tr key={line.line}>
                    <th scope="row">{line.line}</th>
                    <td data-label="Titel">{line.title}</td>
                    <td data-label="Strichcode">{line.barcode}</td>
                    <td data-label="Ergebnis">{line.status === 'ok' ? (line.new_title ? 'Bereit, neuer Buchtitel' : 'Bereit') : line.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result.lines.length > shown.length && <p>Es werden die ersten {shown.length} von {result.lines.length} Zeilen gezeigt, Fehler zuerst.</p>}
            <Button disabled={busy || file === null || result.summary.errors > 0 || result.summary.ok === 0} onClick={() => file !== null && void call('import_commit', true, file)}>
              {result.summary.ok} Exemplare übernehmen
            </Button>
          </>
        )}
      </section>
    </Card>
  );
}
