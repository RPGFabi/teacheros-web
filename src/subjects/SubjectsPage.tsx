import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, Checkbox, Chip, ConfirmDialog, DataTable, type DataTableColumn, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { useResource } from '../shared/useResource';
import SubjectEditForm from './SubjectEditForm';
import { describeSubjectFailure, MAX_CODE_LENGTH, MAX_NAME_LENGTH, subjectFormProblem, type Subject, type SubjectAction } from './subjects';
import { Hint, LoadError, Page } from '../shared/page/Page';

interface Props {
  apiClient: AxiosInstance;
  /** Recht `subjects.manage` aus GET /api/me; ohne es gibt es weder Anlegen-Formular noch Aktionen (die API verweigert sie ohnehin). */
  canManage: boolean;
}

/**
 * Seite „Fächer“ (Tickets #62, #63): die Faecher der Schulinstanz in der Reihenfolge der API (natuerlich nach Kuerzel) und, mit
 * `subjects.manage`, das Anlegen mit Kuerzel und Bezeichnung sowie Bearbeiten (nur die Bezeichnung), Archivieren,
 * Wiederherstellen und Loeschen (mit Bestaetigung). Archivierte Faecher (Glossar: Archivierung) sind ausgeblendet und mit dem
 * Schalter „Archivierte anzeigen“ sichtbar, dann markiert und nur wiederherstellbar oder loeschbar. Ob ein Fach verknuepft ist,
 * entscheidet allein die API (`subject_linked`). Ein Fach gilt unabhaengig vom Schuljahr. Die Tabelle wird auf dem Smartphone per
 * CSS zu Karten (`data-label` je Zelle).
 */
export default function SubjectsPage({ apiClient, canManage }: Props) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [deleting, setDeleting] = useState<Subject | null>(null);

  const fetchSubjects = useCallback(
    async () => (await apiClient.get<{ subjects: Subject[] }>('/api/subjects', showArchived ? { params: { include_archived: 1 } } : undefined)).data.subjects,
    [apiClient, showArchived]
  );
  // Schreibzugriffe laden danach immer neu, auch nach einem Fehler: die Liste kann sich inzwischen geaendert haben.
  const { data: subjects, loadError, reload: load, busy, notice, error, run } = useResource<Subject[], SubjectAction>(fetchSubjects, describeSubjectFailure);

  const problem = subjectFormProblem(code, name);
  // Ein Hinweis erscheint erst, wenn schon etwas eingegeben ist; ein leeres Formular ist nur gesperrt.
  const hint = code !== '' || name !== '' ? problem : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) {
      return;
    }
    const ok = await run('create', async () => {
      const { data } = await apiClient.post<{ subject: Subject }>('/api/subjects', { code: code.trim(), name: name.trim() });
      return `Fach ${data.subject.code} angelegt.`;
    });
    if (ok) {
      setCode('');
      setName('');
    }
  };

  /** Eine Aktion auf einem Fach (`POST /api/subjects/:id/<pfad>`); `success` ist die Erfolgsmeldung. */
  const act = (action: SubjectAction, target: Subject, path: string, success: string, body?: object) =>
    run(action, async () => {
      await apiClient.post(`/api/subjects/${target.id}/${path}`, body);
      return success;
    });

  const save = async (target: Subject, newName: string) => {
    if (await act('update', target, 'update', `Fach ${target.code} gespeichert.`, { name: newName })) {
      setEditing(null);
    }
  };

  const remove = async (target: Subject) => {
    setDeleting(null);
    if ((await act('delete', target, 'delete', `Fach ${target.code} gelöscht.`)) && editing?.id === target.id) {
      setEditing(null);
    }
  };

  const columns: DataTableColumn<Subject>[] = [
    {
      key: 'code',
      header: 'Kürzel',
      rowHeader: true,
      label: '',
      cell: (subject) => (
        <>
          {subject.code}
          {subject.archived && (
            <>
              {' '}
              <Chip variant="neutral">Archiviert</Chip>
            </>
          )}
        </>
      )
    },
    { key: 'name', header: 'Bezeichnung', cell: (subject) => subject.name }
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      header: 'Aktionen',
      cell: (subject) => (
        <span className="pw-actions">
          {!subject.archived && (
            <>
              <Button variant="secondary" disabled={busy} aria-label={`Bearbeiten: ${subject.code}`} onClick={() => setEditing(subject)}>Bearbeiten</Button>
              <Button
                variant="secondary"
                disabled={busy}
                aria-label={`Archivieren: ${subject.code}`}
                onClick={() => void act('archive', subject, 'archive', `Fach ${subject.code} archiviert.`)}
              >
                Archivieren
              </Button>
            </>
          )}
          {subject.archived && (
            <Button
              variant="secondary"
              disabled={busy}
              aria-label={`Wiederherstellen: ${subject.code}`}
              onClick={() => void act('restore', subject, 'restore', `Fach ${subject.code} wiederhergestellt.`)}
            >
              Wiederherstellen
            </Button>
          )}
          <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${subject.code}`} onClick={() => setDeleting(subject)}>Löschen</Button>
        </span>
      )
    });
  }

  return (
    <Page title="Fächer" description="Fächer der Schulinstanz · Kürzel und Bezeichnung">
      {canManage && editing && !editing.archived && (
        <SubjectEditForm key={editing.id} subject={editing} busy={busy} onSubmit={(newName) => void save(editing, newName)} onCancel={() => setEditing(null)} />
      )}
      {canManage && (
        <Card className="pw-card">
          <form aria-label="Fach anlegen" onSubmit={(event) => void submit(event)}>
            <h2>Fach anlegen</h2>
            <FormField label="Kürzel" htmlFor="subject-code">
              <TextInput id="subject-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="z. B. Ma" />
            </FormField>
            <FormField label="Bezeichnung" htmlFor="subject-name">
              <TextInput id="subject-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Mathematik" />
            </FormField>
            <p>
              Das Kürzel ist an der Schulinstanz eindeutig, Groß- und Kleinschreibung zählt nicht (1 bis {MAX_CODE_LENGTH} Zeichen). Nach dem Anlegen lässt sich das
              Kürzel nicht mehr ändern. Die Bezeichnung hat bis zu {MAX_NAME_LENGTH} Zeichen und muss nicht eindeutig sein.
            </p>
            <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
            <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
          </form>
        </Card>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Fach ${deleting?.code ?? ''} löschen?`}
        description={`Fach ${deleting?.code ?? ''} (${deleting?.name ?? ''}) wird endgültig gelöscht, das Kürzel ist danach wieder frei. Das lässt sich nicht rückgängig machen. Ist am Fach schon etwas verknüpft, wird es nicht gelöscht; dann bleibt das Archivieren.`}
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => deleting && void remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
      <div className="pw-list">
        <Checkbox label="Archivierte anzeigen" checked={showArchived} onChange={() => setShowArchived((value) => !value)} />
        {loadError && <LoadError message="Die Fächer konnten nicht geladen werden." onRetry={() => void load()} />}
        {!loadError && subjects === null && <Hint>Fächer werden geladen …</Hint>}
        {!loadError && subjects !== null && subjects.length === 0 && <Hint>Es gibt noch kein Fach.</Hint>}
        {!loadError && subjects !== null && subjects.length > 0 && (
          <DataTable className="pw-table" caption="Liste der Fächer" hideCaption columns={columns} rows={subjects} getRowKey={(subject) => subject.id} />
        )}
      </div>
    </Page>
  );
}
