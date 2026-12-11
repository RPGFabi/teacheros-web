import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, FormField, Select } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import CameraScanner from './CameraScanner';
import { NextDamageField, useNextDamage } from './NextDamage';
import ScanInput from './ScanInput';
import { booksCount, describeLoanFailure, studentName, type ClassLoans, type ClassOverview, type ClassStudent, type Loan } from './loans';
import { createScanQueue } from './scanQueue';

/** Ein Scan mit dem Schadenstext, der beim Scan galt. */
interface Scan {
  code: string;
  damage: string;
}

/** Ergebnis eines Scans, in der Reihenfolge der Scans. */
interface Result {
  key: number;
  code: string;
  state: 'pending' | 'issued' | 'failed';
  text: string;
}

/**
 * Abschnitt „Ausgabe“ (Ticket #89, Source of Truth 17.17 Nr. 9): Klasse wählen, Schüler/in aus der Klassenliste wählen, dann die
 * Exemplare nacheinander scannen (Handscanner als Tastatur mit Enter, Handykamera daneben), danach „Nächste Schüler/in“. Jeder Scan
 * wird einzeln an die API geschickt, strikt der Reihe nach ({@link createScanQueue}); ein noch ausgeliehenes Buch wird gemeldet
 * (mit Schüler/in und Klasse) und nichts ändert sich. Ein Schaden, den das Buch schon hatte, kann als Text zum nächsten gescannten Buch
 * mitgegeben werden (wie bei der Rückgabe, beim Scan gebunden); er gehört zum Buch und nicht zur Schüler/in. Nur für die Verantwortlichen
 * der Bücherverwaltung.
 */
export default function LoanIssueSection({ apiClient }: { apiClient: AxiosInstance }) {
  const [classes, setClasses] = useState<ClassOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [classId, setClassId] = useState('');
  const [roster, setRoster] = useState<ClassLoans | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [student, setStudent] = useState<ClassStudent | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<ClassOverview>('/api/inventory/books/classes')
      .then((r) => !cancelled && setClasses(r.data))
      .catch((err) => !cancelled && setLoadError(describeLoanFailure(err, 'classes')));
    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  const loadRoster = useCallback(
    async (id: string) => {
      setRosterError(null);
      try {
        setRoster((await apiClient.get<ClassLoans>(`/api/inventory/books/classes/${encodeURIComponent(id)}/students`)).data);
      } catch (err) {
        setRoster(null);
        setRosterError(describeLoanFailure(err, 'class'));
      }
    },
    [apiClient]
  );

  useEffect(() => {
    setRoster(null);
    if (classId !== '') void loadRoster(classId);
  }, [classId, loadRoster]);

  if (student !== null) {
    return (
      <IssueTo
        apiClient={apiClient}
        student={student}
        className={roster?.class.name ?? ''}
        onNext={() => {
          setStudent(null);
          if (classId !== '') void loadRoster(classId);
        }}
      />
    );
  }

  return (
    <Card>
      <h2>Bücher ausgeben</h2>
      <p>Wählen Sie die Klasse und dann die Schüler/in. Danach scannen Sie die Bücher nacheinander.</p>
      {loadError !== null && <p role="alert">{loadError}</p>}
      {classes === null && loadError === null && <p>Klassen werden geladen …</p>}
      {classes !== null && classes.classes.length === 0 && <p>Es gibt keine Klassen im aktuellen Schuljahr.</p>}
      {classes !== null && classes.classes.length > 0 && (
        <FormField label="Klasse" htmlFor="loan-issue-class">
          <Select
            id="loan-issue-class"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            options={[{ value: '', label: 'Bitte wählen' }, ...classes.classes.map((c) => ({ value: c.id, label: c.name }))]}
          />
        </FormField>
      )}
      {rosterError !== null && <p role="alert">{rosterError}</p>}
      {classId !== '' && roster === null && rosterError === null && <p>Die Klassenliste wird geladen …</p>}
      {roster !== null && roster.students.length === 0 && <p>In dieser Klasse gibt es heute keine Schüler/innen.</p>}
      {roster !== null && roster.students.length > 0 && (
        <ul aria-label={`Schüler/innen der Klasse ${roster.class.name}`}>
          {roster.students.map((s) => (
            <li key={s.id}>
              <Button variant="secondary" aria-label={`Ausgabe an ${studentName(s)}`} onClick={() => setStudent(s)}>
                {studentName(s)}
              </Button>{' '}
              <small>{s.open_loans.length === 0 ? 'keine offenen Bücher' : `${booksCount(s.open_loans.length)} ausgeliehen`}</small>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function IssueTo({ apiClient, student, className, onNext }: { apiClient: AxiosInstance; student: ClassStudent; className: string; onNext: () => void }) {
  const name = studentName(student);
  const damage = useNextDamage();
  const { restore } = damage;
  const [results, setResults] = useState<Result[]>([]);
  const [working, setWorking] = useState(0);
  const counter = useRef(0);
  const studentId = student.id;

  const queue = useMemo(
    () =>
      createScanQueue<Scan>(async ({ code, damage: text }) => {
        const key = ++counter.current;
        setResults((rows) => [...rows, { key, code, state: 'pending', text: 'wird ausgegeben …' }]);
        setWorking((n) => n + 1);
        const set = (state: Result['state'], text: string) => setResults((rows) => rows.map((r) => (r.key === key ? { ...r, state, text } : r)));
        try {
          const body: Record<string, unknown> = { student_id: studentId, number: code };
          if (text !== '') body.damage = text;
          const loan = (await apiClient.post<{ loan: Loan }>('/api/inventory/books/loans', body)).data.loan;
          set('issued', `${loan.copy.title.title} (${loan.copy.number}) ausgegeben.${text !== '' ? ' Schaden gemeldet.' : ''}`);
        } catch (err) {
          set('failed', describeLoanFailure(err, 'issue'));
          // Scheitert die Ausgabe, bleibt der Schadenstext erhalten, solange nichts Neues im Feld steht.
          restore(text);
        } finally {
          setWorking((n) => n - 1);
        }
      }),
    [apiClient, studentId, restore]
  );
  const scan = (code: string) => void queue.push({ code, damage: damage.take() });
  const issued = results.filter((r) => r.state === 'issued').length;

  return (
    <Card>
      <section aria-label={`Ausgabe an ${name}`}>
        <h2>
          Ausgabe an {name}
          {className !== '' && <small> ({className})</small>}
        </h2>
        <p>Scannen Sie ein Buch nach dem anderen, oder tippen Sie die Nummer ein und drücken Sie Enter.</p>
        <NextDamageField
          damage={damage}
          id="loan-issue-damage"
          label="Schaden, den das nächste Buch schon hat (optional)"
          hint="Der Text gilt nur für das nächste gescannte Buch und wird danach geleert. Er wird nicht der Schüler/in zugerechnet."
        />
        <ScanInput label="Nummer des Buchs" submitLabel="Ausgeben" placeholder="Buch scannen" disabled={damage.tooLong} onScan={scan}>
          <CameraScanner onScan={scan} disabled={damage.tooLong} />
        </ScanInput>
        <ul aria-label="Ausgegebene Bücher">
          {results.map((r) => (
            <li key={r.key} role={r.state === 'failed' ? 'alert' : undefined}>
              <strong>{r.code}:</strong> {r.text}
            </li>
          ))}
        </ul>
        {results.length > 0 && (
          <p role="status">
            {issued === 0 ? 'Noch kein Buch ausgegeben.' : `${booksCount(issued)} an ${name} ausgegeben.`}
          </p>
        )}
        <Button disabled={working > 0} onClick={onNext}>Nächste Schüler/in</Button>
      </section>
    </Card>
  );
}
