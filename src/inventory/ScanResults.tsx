/** Ergebnis eines Scans (Ausgabe und Rückgabe), in der Reihenfolge der Scans. */
export interface ScanResult<S extends string> {
  key: number;
  code: string;
  state: 'pending' | 'failed' | S;
  text: string;
}

/** Die Ergebnisse der Scans einer Sitzung als Liste; ein abgelehnter Scan ist eine Meldung (`alert`). */
export default function ScanResults<S extends string>({ label, results }: { label: string; results: Array<ScanResult<S>> }) {
  return (
    <ul aria-label={label}>
      {results.map((r) => (
        <li key={r.key} role={r.state === 'failed' ? 'alert' : undefined}>
          <strong>{r.code}:</strong> {r.text}
        </li>
      ))}
    </ul>
  );
}
