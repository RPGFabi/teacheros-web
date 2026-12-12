import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Card, Chip, DataTable, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import StudentDetail from './StudentDetail';
import StudentImport from './StudentImport';
import { describeStudentFailure, duplicateHint, PER_PAGE, STATUS_LABEL, studentFormProblem, type StudentAction, type StudentPage, type StudentResult, type StudentStatusFilter } from './students';
import { Hint, LoadError, Page } from '../shared/page/Page';

const EMPTY_TEXT: Record<StudentStatusFilter, string> = {
  active: 'Es gibt keine aktiven Schüler/innen.',
  left: 'Es gibt keine ausgetretenen Schüler/innen.',
  all: 'Es gibt noch keine Schüler/innen.'
};

interface Props {
  apiClient: AxiosInstance;
  /** Recht `students.manage` aus GET /api/me; ohne es gibt es weder Anlegen-Formular noch Namensänderung und Löschen (die API verweigert sie ohnehin). */
  canManage: boolean;
  /** Rechte zu Erziehungsberechtigten im Detail (Ticket 100). */
  guardians?: { canView: boolean; canManage: boolean };
}

/**
 * Seite „Schüler/innen“ (Ticket #72): die Schüler/innen der Schulinstanz, seitenweise nach Nachname, dann Vorname, mit
 * Namenssuche, dem Filter aktiv/ausgetreten/alle (Standard aktiv, Ticket #75) und, mit `students.manage`, dem Anlegen mit Vor- und Nachnamen und optionalem Geburtsdatum. Ein Klick auf
 * „Details“ öffnet die Detailansicht ({@link StudentDetail}) mit Namensänderung und Löschen. Gleicher Name und gleiches
 * Geburtsdatum ergeben nur einen Hinweis. „Aus CSV importieren“ öffnet den Import ({@link StudentImport}, Ticket #21). Suche und Seiten laufen über die API; die Tabelle wird auf dem Smartphone per CSS zu
 * Karten (`data-label` je Zelle).
 */
export default function StudentsPage({ apiClient, canManage, guardians }: Props) {
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StudentStatusFilter>('active');
  const [page, setPage] = useState(1);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const fetchStudents = useCallback(async () => {
    const params = query === '' ? { status, page, per_page: PER_PAGE } : { q: query, status, page, per_page: PER_PAGE };
    return (await apiClient.get<StudentPage>('/api/students', { params })).data;
  }, [apiClient, query, status, page]);
  // Schreibzugriffe laden danach immer neu, auch nach einem Fehler: die Liste kann sich inzwischen geändert haben.
  const { data, loadError, reload: load, busy, notice, error, run } = useResource<StudentPage, StudentAction>(fetchStudents, describeStudentFailure);

  const pages = data === null ? 1 : Math.max(1, Math.ceil(data.total / PER_PAGE));
  // Wurde die letzte Seite leer (etwa nach dem Löschen), geht es auf die jetzt letzte zurück.
  useEffect(() => {
    if (data !== null && data.students.length === 0 && page > pages) {
      setPage(pages);
    }
  }, [data, page, pages]);

  const problem = studentFormProblem(firstName, lastName, birthDate);
  // Ein Hinweis erscheint erst, wenn schon etwas eingegeben ist; ein leeres Formular ist nur gesperrt.
  const hint = firstName !== '' || lastName !== '' || birthDate !== '' ? problem : undefined;

  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  const resetSearch = () => {
    setSearchText('');
    setPage(1);
    setQuery('');
    setStatus('active');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) {
      return;
    }
    setFlash(null);
    const ok = await run('create', async () => {
      const body: { first_name: string; last_name: string; birth_date?: string } = { first_name: firstName.trim(), last_name: lastName.trim() };
      if (birthDate !== '') {
        body.birth_date = birthDate;
      }
      const { data: created } = await apiClient.post<StudentResult>('/api/students', body);
      const duplicate = duplicateHint(created.possible_duplicates);
      return `Schüler/in ${created.student.first_name} ${created.student.last_name} angelegt.${duplicate ? ` ${duplicate}` : ''}`;
    });
    if (ok) {
      setFirstName('');
      setLastName('');
      setBirthDate('');
    }
  };

  if (openId !== null) {
    return (
      <StudentDetail
        key={openId}
        apiClient={apiClient}
        studentId={openId}
        canManage={canManage}
        guardians={guardians}
        onBack={() => {
          // Im Detail kann sich der Name geändert haben; die Liste bleibt sonst auf dem alten Stand.
          setOpenId(null);
          void load();
        }}
        onDeleted={(message) => {
          setFlash(message);
          setOpenId(null);
          void load();
        }}
      />
    );
  }

  if (importing) {
    return (
      <StudentImport
        apiClient={apiClient}
        onBack={() => {
          setImporting(false);
          void load();
        }}
      />
    );
  }

  return (
    <Page
      title="Schüler/innen"
      description="Schülerstammdaten · gültige Klassenmitgliedschaften"
      actions={canManage ? <Button variant="secondary" onClick={() => setImporting(true)}>Aus CSV importieren</Button> : undefined}
    >
      {canManage && (
        <Card className="pw-card">
          <form aria-label="Schüler/in anlegen" onSubmit={(event) => void submit(event)}>
            <h2>Schüler/in anlegen</h2>
            <FormField label="Vorname" htmlFor="student-first-name">
              <TextInput id="student-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </FormField>
            <FormField label="Nachname" htmlFor="student-last-name">
              <TextInput id="student-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </FormField>
            <FormField label="Geburtsdatum (optional)" htmlFor="student-birth-date">
              <TextInput id="student-birth-date" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
            </FormField>
            <p className="pw-hint">
              Vor- und Nachname sind Pflicht (je bis zu 60 Zeichen), das Geburtsdatum ist optional und darf nicht in der Zukunft liegen. Gleicher Name und gleiches
              Geburtsdatum werden nur als Hinweis gemeldet.
            </p>
            <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
            <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
          </form>
        </Card>
      )}
      {(notice ?? flash) && <p role="status">{notice ?? flash}</p>}
      {error && <p role="alert">{error}</p>}
      <Card className="pw-card">
        <form aria-label="Schüler/innen suchen" className="pw-filter" onSubmit={search}>
          <FormField label="Namenssuche" htmlFor="student-search">
            <TextInput id="student-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Vor- oder Nachname" />
          </FormField>
          <FormField label="Status" htmlFor="student-status-filter">
            <Select
              id="student-status-filter"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value as StudentStatusFilter);
              }}
              options={[
                { value: 'active', label: 'Aktiv' },
                { value: 'left', label: 'Ausgetreten' },
                { value: 'all', label: 'Alle' }
              ]}
            />
          </FormField>
          <p className="pw-actions">
            <Button type="submit">Suchen</Button>
            <Button type="button" variant="secondary" onClick={resetSearch}>Zurücksetzen</Button>
          </p>
        </form>
      </Card>
        {loadError && (
          <LoadError message="Die Schüler/innen konnten nicht geladen werden." onRetry={() => void load()} />
        )}
        {!loadError && data === null && <Hint>Schüler/innen werden geladen …</Hint>}
        {!loadError && data !== null && data.total === 0 && <Hint>{query !== '' ? 'Keine Schüler/innen gefunden.' : EMPTY_TEXT[status]}</Hint>}
        {!loadError && data !== null && data.total > 0 && (
          <>
            <Hint>{pages > 1 ? `Seite ${data.page} von ${pages} (${data.total} Schüler/innen)` : `${data.total} Schüler/innen`}</Hint>
            <DataTable
              className="pw-table"
              caption="Liste der Schüler/innen"
              hideCaption
              rows={data.students}
              getRowKey={(s) => s.id}
              columns={[
                { key: 'last', header: 'Nachname', rowHeader: true, label: '', cell: (s) => s.last_name },
                { key: 'first', header: 'Vorname', cell: (s) => s.first_name },
                { key: 'birth', header: 'Geburtsdatum', cell: (s) => (s.birth_date ? formatDay(s.birth_date) : '–') },
                { key: 'status', header: 'Status', cell: (s) => <Chip variant={s.status === 'left' ? 'neutral' : 'success'}>{STATUS_LABEL[s.status] ?? s.status}</Chip> },
                {
                  key: 'actions',
                  header: 'Aktionen',
                  cell: (s) => <Button variant="secondary" aria-label={`Details: ${s.first_name} ${s.last_name}`} onClick={() => setOpenId(s.id)}>Details</Button>
                }
              ]}
            />
            {pages > 1 && (
              <p className="pw-actions">
                <Button variant="secondary" disabled={data.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Vorherige Seite</Button>{' '}
                <Button variant="secondary" disabled={data.page >= pages} onClick={() => setPage((p) => p + 1)}>Nächste Seite</Button>
              </p>
            )}
          </>
        )}
    </Page>
  );
}
