import { useCallback, useState } from 'react';
import { Button, Card, ConfirmDialog } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { useResource } from '../shared/useResource';
import LoanTable from './LoanTable';
import Pager from './Pager';
import { booksCount, describeLoanFailure, studentName, type ClassLoans, type ClassOverview, type Loan, type LoanAction, type LoanStudent } from './loans';
import { PER_PAGE, type Paged } from './inventory';

type View = { kind: 'classes' } | { kind: 'class'; id: string } | { kind: 'student'; student: LoanStudent } | { kind: 'without-class' };

/**
 * Abschnitt „Offene Bücher“ (Ticket #89, Source of Truth 17.17 Nr. 9): die Klassen mit der Zahl offener Bücher, je Klasse die
 * Schüler/innen mit ihren Büchern und je Schüler/in die Ausleihhistorie. Die Verantwortlichen der Bücherverwaltung sehen jede Klasse
 * und die Schüler/innen ohne Klasse und melden ein Buch als verloren; die Klassenleitung sieht nur ihre Klasse (nur lesend). Was
 * jemand sehen darf, entscheidet die API; wer nichts sehen darf, bekommt eine leere Liste.
 */
export default function OpenLoansSection({ apiClient, canManage }: { apiClient: AxiosInstance; canManage: boolean }) {
  const [view, setView] = useState<View>({ kind: 'classes' });
  const [losing, setLosing] = useState<Loan | null>(null);
  const [version, setVersion] = useState(0);
  const lose = useCallback(
    async (loan: Loan) => {
      await apiClient.post(`/api/inventory/books/loans/${loan.id}/lost`, {});
      setVersion((v) => v + 1);
    },
    [apiClient]
  );
  const [message, setMessage] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null);
  const [working, setWorking] = useState(false);

  const confirmLoss = async () => {
    const loan = losing;
    setLosing(null);
    if (loan === null) return;
    setWorking(true);
    setMessage(null);
    try {
      await lose(loan);
      setMessage({ kind: 'status', text: `${loan.copy.title.title} (${loan.copy.number}) ist als verloren gemeldet und ausgetragen.` });
    } catch (err) {
      setMessage({ kind: 'alert', text: describeLoanFailure(err, 'lost') });
      setVersion((v) => v + 1);
    } finally {
      setWorking(false);
    }
  };

  return (
    <>
      {message && <p role={message.kind}>{message.text}</p>}
      <ConfirmDialog
        open={losing !== null}
        title="Buch als verloren melden?"
        description={losing ? `${losing.copy.title.title} (${losing.copy.number}) von ${studentName(losing.student)}: Die Ausleihe endet, das Exemplar wird mit dem Grund „verloren“ ausgetragen. Taucht es wieder auf, lässt es sich zurückholen; die beendete Ausleihe bleibt beendet.` : ''}
        confirmText="Als verloren melden"
        variant="danger"
        onConfirm={() => void confirmLoss()}
        onCancel={() => setLosing(null)}
      />
      {view.kind === 'classes' && <ClassList key={`c${version}`} apiClient={apiClient} onOpen={(id) => setView({ kind: 'class', id })} onWithoutClass={() => setView({ kind: 'without-class' })} />}
      {view.kind === 'class' && (
        <ClassView
          key={`k${view.id}${version}`}
          apiClient={apiClient}
          classId={view.id}
          canLose={canManage}
          busy={working}
          onBack={() => setView({ kind: 'classes' })}
          onStudent={(student) => setView({ kind: 'student', student })}
          onLose={setLosing}
        />
      )}
      {view.kind === 'student' && <StudentView key={`s${view.student.id}${version}`} apiClient={apiClient} student={view.student} canLose={canManage} busy={working} onBack={() => setView({ kind: 'classes' })} onLose={setLosing} />}
      {view.kind === 'without-class' && <WithoutClassView key={`w${version}`} apiClient={apiClient} canLose={canManage} busy={working} onBack={() => setView({ kind: 'classes' })} onLose={setLosing} />}
    </>
  );
}

function useLoad<T>(apiClient: AxiosInstance, url: string, params: Record<string, unknown> | undefined, action: LoanAction) {
  const key = JSON.stringify(params ?? {});
  const fetch = useCallback(async () => (await apiClient.get<T>(url, { params: params === undefined ? undefined : (JSON.parse(key) as Record<string, unknown>) })).data, [apiClient, url, key]);
  const resource = useResource<T, LoanAction>(fetch);
  return { ...resource, failure: resource.loadError ? describeLoanFailure(new Error('load'), action) : null };
}

function Loading({ failure, loaded, reload, what }: { failure: string | null; loaded: boolean; reload: () => Promise<void>; what: string }) {
  return (
    <>
      {failure !== null && (
        <>
          <p role="alert">{failure}</p>
          <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
        </>
      )}
      {failure === null && !loaded && <p>{what} werden geladen …</p>}
    </>
  );
}

function ClassList({ apiClient, onOpen, onWithoutClass }: { apiClient: AxiosInstance; onOpen: (id: string) => void; onWithoutClass: () => void }) {
  const { data, failure, reload } = useLoad<ClassOverview>(apiClient, '/api/inventory/books/classes', undefined, 'classes');
  return (
    <Card>
      <h2>Offene Bücher je Klasse</h2>
      <Loading failure={failure} loaded={data !== null} reload={reload} what="Die Klassen" />
      {data !== null && data.classes.length === 0 && <p>Es gibt keine Klassen, deren offene Bücher Sie sehen dürfen.</p>}
      {data !== null && data.classes.length > 0 && (
        <table className="responsive-table" aria-label="Klassen mit offenen Büchern">
          <thead>
            <tr>
              <th scope="col">Klasse</th>
              <th scope="col">Offene Bücher</th>
              <th scope="col">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {data.classes.map((c) => (
              <tr key={c.id}>
                <th scope="row">{c.name}</th>
                <td data-label="Offene Bücher">{c.open_loans}</td>
                <td data-label="Aktionen">
                  <Button variant="secondary" aria-label={`Klasse öffnen: ${c.name}`} onClick={() => onOpen(c.id)}>Öffnen</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data !== null && data.without_class !== null && data.without_class > 0 && (
        <p>
          {booksCount(data.without_class)} von Schüler/innen, die heute in keiner Klasse sind.{' '}
          <Button variant="secondary" onClick={onWithoutClass}>Anzeigen</Button>
        </p>
      )}
    </Card>
  );
}

function ClassView({ apiClient, classId, canLose, busy, onBack, onStudent, onLose }: { apiClient: AxiosInstance; classId: string; canLose: boolean; busy: boolean; onBack: () => void; onStudent: (s: LoanStudent) => void; onLose: (loan: Loan) => void }) {
  const { data, failure, reload } = useLoad<ClassLoans>(apiClient, `/api/inventory/books/classes/${encodeURIComponent(classId)}/students`, undefined, 'class');
  return (
    <Card>
      <Button variant="secondary" onClick={onBack}>Zurück zu den Klassen</Button>
      <h2>Klasse {data?.class.name ?? ''}</h2>
      <Loading failure={failure} loaded={data !== null} reload={reload} what="Die Klasse" />
      {data !== null && data.students.length === 0 && <p>In dieser Klasse gibt es heute keine Schüler/innen.</p>}
      {data !== null &&
        data.students.map((s) => (
          <section key={s.id} aria-label={studentName(s)}>
            <h3>
              {studentName(s)} <small>({s.open_loans.length === 0 ? 'keine offenen Bücher' : booksCount(s.open_loans.length)})</small>
            </h3>
            {s.open_loans.length > 0 && <LoanTable loans={s.open_loans} label={`Offene Bücher von ${studentName(s)}`} busy={busy} onLose={canLose ? onLose : undefined} />}
            <Button variant="secondary" aria-label={`Ausleihhistorie: ${studentName(s)}`} onClick={() => onStudent(s)}>Ausleihhistorie</Button>
          </section>
        ))}
    </Card>
  );
}

function StudentView({ apiClient, student, canLose, busy, onBack, onLose }: { apiClient: AxiosInstance; student: LoanStudent; canLose: boolean; busy: boolean; onBack: () => void; onLose: (loan: Loan) => void }) {
  const { data, failure, reload } = useLoad<{ student: LoanStudent; loans: Loan[] }>(apiClient, `/api/inventory/books/students/${encodeURIComponent(student.id)}/loans`, { status: 'all' }, 'student');
  return (
    <Card>
      <Button variant="secondary" onClick={onBack}>Zurück zu den Klassen</Button>
      <h2>Ausleihen von {studentName(student)}</h2>
      <Loading failure={failure} loaded={data !== null} reload={reload} what="Die Ausleihen" />
      {data !== null && data.loans.length === 0 && <p>Es gibt keine Ausleihen.</p>}
      {data !== null && data.loans.length > 0 && <LoanTable loans={data.loans} label={`Ausleihen von ${studentName(student)}`} busy={busy} onLose={canLose ? onLose : undefined} />}
    </Card>
  );
}

function WithoutClassView({ apiClient, canLose, busy, onBack, onLose }: { apiClient: AxiosInstance; canLose: boolean; busy: boolean; onBack: () => void; onLose: (loan: Loan) => void }) {
  const [page, setPage] = useState(1);
  const { data, failure, reload } = useLoad<{ loans: Loan[] } & Paged>(apiClient, '/api/inventory/books/loans', { without_class: '1', status: 'open', page, per_page: PER_PAGE }, 'loans');
  return (
    <Card>
      <Button variant="secondary" onClick={onBack}>Zurück zu den Klassen</Button>
      <h2>Offene Bücher ohne Klasse</h2>
      <Loading failure={failure} loaded={data !== null} reload={reload} what="Die Ausleihen" />
      {data !== null && data.loans.length === 0 && <p>Es gibt keine offenen Bücher von Schüler/innen ohne Klasse.</p>}
      {data !== null && data.loans.length > 0 && (
        <>
          <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Ausleihen" onPage={setPage} />
          <LoanTable loans={data.loans} label="Offene Bücher ohne Klasse" showStudent busy={busy} onLose={canLose ? onLose : undefined} />
        </>
      )}
    </Card>
  );
}
