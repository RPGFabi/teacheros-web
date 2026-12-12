import { useCallback, useId, useState, type FormEvent } from 'react';
import { Button, Card, Chip, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { CANDIDATE_LIMIT, candidateLimitHint, memberFormProblem, studentName } from '../classes/classMemberships';
import type { SchoolClass } from '../classes/classes';
import { canDelete, canEnd, statusLabel, validityText } from '../shared/assignments/assignments';
import { useResource } from '../shared/useResource';
import type { Student } from '../students/students';
import { candidateLabel, today as deviceToday } from '../students/students';
import { Hint, LoadError } from '../shared/page/Page';
import {
  GROUP_MEMBERSHIPS_ENDPOINT,
  classAdditionProblem,
  classAdditionText,
  describeGroupMembershipFailure,
  type ClassAdditionResult,
  type GroupMembersOn,
  type GroupMembershipAction,
  type TeachingGroupMembership
} from './teachingGroupMemberships';

interface Props {
  apiClient: AxiosInstance;
  teachingGroupId: string;
  /** Die Klassen der Fachgruppe: Auswahl für „Alle aus Klasse hinzufügen“. */
  classes: SchoolClass[];
  /** Recht `students.manage`: Mitglied hinzufügen, alle aus einer Klasse hinzufügen, beenden, löschen. */
  canManage: boolean;
  /** Archivierte Fachgruppe: niemand kommt neu hinzu, laufende Mitgliedschaften lassen sich weiter beenden. */
  archived?: boolean;
  /** Heutiger Tag fuer die Vorauswahl des Datums; nur fuer Tests austauschbar. */
  today?: string;
}

const STATUS_VARIANT: Record<string, 'success' | 'primary' | 'neutral'> = { running: 'success', upcoming: 'primary', ended: 'neutral' };

/**
 * Abschnitt „Mitglieder“ in der Detailansicht einer Fachgruppe (Ticket #74; Glossar: Fachgruppenmitgliedschaft): die Mitglieder zu
 * einem Datum (Standard heute) mit Zeitraum und Status und, mit `students.manage`, „Alle aus Klasse hinzufügen“ (eine Klasse der
 * Fachgruppe, Stichtag leer = heute; wer schon Mitglied ist, wird übersprungen und genannt), „Mitglied hinzufügen“ (Namenssuche,
 * Beginn und Ende optional; die Schüler/in muss am ersten Tag einer Klasse der Fachgruppe angehören), „Beenden“ (letzter Tag, leer
 * = heute) und „Löschen“ (nur kommende, mit Bestätigung). Was zulaessig ist, entscheidet die API.
 */
export default function TeachingGroupMembersSection({ apiClient, teachingGroupId, classes, canManage, archived = false, today = deviceToday() }: Props) {
  const formId = useId();
  const [on, setOn] = useState(today);
  const [fromClassId, setFromClassId] = useState('');
  const [fromOn, setFromOn] = useState('');
  const [search, setSearch] = useState('');
  const [candidates, setCandidates] = useState<Student[] | null>(null);
  const [studentId, setStudentId] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [ending, setEnding] = useState<TeachingGroupMembership | null>(null);
  const [lastDay, setLastDay] = useState('');
  const [deleting, setDeleting] = useState<TeachingGroupMembership | null>(null);
  const [searchError, setSearchError] = useState(false);

  const fetchMembers = useCallback(
    async () => (await apiClient.get<GroupMembersOn>(GROUP_MEMBERSHIPS_ENDPOINT, { params: { teaching_group_id: teachingGroupId, ...(on !== '' && { on }) } })).data,
    [apiClient, teachingGroupId, on]
  );
  const { data, loadError, reload: load, busy, notice, error, run } = useResource<GroupMembersOn, GroupMembershipAction>(fetchMembers, describeGroupMembershipFailure);
  const members = data === null ? null : data.teaching_group_memberships;
  const upcoming = data?.upcoming ?? [];

  const problem = memberFormProblem(studentId, startsOn, endsOn);
  const hint = studentId !== '' || startsOn !== '' || endsOn !== '' ? problem : undefined;
  const additionProblem = classAdditionProblem(fromClassId);

  const addClass = async (event: FormEvent) => {
    event.preventDefault();
    if (additionProblem !== undefined) {
      return;
    }
    const chosen = classes.find((c) => c.id === fromClassId);
    const ok = await run('from-class', async () => {
      const { data } = await apiClient.post<ClassAdditionResult>(`${GROUP_MEMBERSHIPS_ENDPOINT}/from-class`, { teaching_group_id: teachingGroupId, class_id: fromClassId, ...(fromOn !== '' && { on: fromOn }) });
      return classAdditionText(chosen?.name ?? '', data);
    });
    if (ok) {
      setFromClassId('');
      setFromOn('');
    }
  };

  const find = async (event: FormEvent) => {
    event.preventDefault();
    setSearchError(false);
    try {
      const { data } = await apiClient.get<{ students: Student[] }>('/api/students', { params: { q: search, status: 'all', per_page: CANDIDATE_LIMIT } });
      setCandidates(data.students);
      setStudentId('');
    } catch {
      setSearchError(true);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) {
      return;
    }
    const chosen = candidates?.find((s) => s.id === studentId);
    const ok = await run('create', async () => {
      await apiClient.post(GROUP_MEMBERSHIPS_ENDPOINT, { teaching_group_id: teachingGroupId, student_id: studentId, ...(startsOn !== '' && { starts_on: startsOn }), ...(endsOn !== '' && { ends_on: endsOn }) });
      return `${chosen ? studentName(chosen) : 'Die Schüler/in'} wurde der Fachgruppe hinzugefügt.`;
    });
    if (ok) {
      setStudentId('');
      setStartsOn('');
      setEndsOn('');
    }
  };

  const end = async (target: TeachingGroupMembership) => {
    const ok = await run('end', async () => {
      await apiClient.post(`${GROUP_MEMBERSHIPS_ENDPOINT}/${target.id}/end`, lastDay === '' ? {} : { ends_on: lastDay });
      return `Die Mitgliedschaft von ${studentName(target.student)} wurde beendet.`;
    });
    if (ok) {
      setEnding(null);
      setLastDay('');
    }
  };

  const remove = async (target: TeachingGroupMembership) => {
    setDeleting(null);
    await run('delete', async () => {
      await apiClient.post(`${GROUP_MEMBERSHIPS_ENDPOINT}/${target.id}/delete`);
      return `Die Mitgliedschaft von ${studentName(target.student)} wurde gelöscht.`;
    });
  };

  return (
    <>
      <h2>Mitglieder</h2>
      <Card className="pw-card">
        <FormField label="Stand am" htmlFor={`${formId}-on`}>
          <TextInput id={`${formId}-on`} type="date" value={on} onChange={(e) => setOn(e.target.value)} />
        </FormField>
      </Card>
      {canManage && archived && (
        <Card className="pw-card">
          <p>Die Fachgruppe ist archiviert. Ihr lässt sich niemand neu hinzufügen; laufende Mitgliedschaften lassen sich weiter beenden.</p>
        </Card>
      )}
      {canManage && !archived && (
        <Card className="pw-card">
          <form aria-label="Alle aus Klasse hinzufügen" onSubmit={(event) => void addClass(event)}>
            <h3>Alle aus Klasse hinzufügen</h3>
            <FormField label="Klasse" htmlFor={`${formId}-from-class`}>
              <Select
                id={`${formId}-from-class`}
                value={fromClassId}
                placeholder="Klasse wählen"
                options={classes.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(e) => setFromClassId(e.target.value)}
              />
            </FormField>
            <FormField label="Stichtag (leer: heute)" htmlFor={`${formId}-from-on`}>
              <TextInput id={`${formId}-from-on`} type="date" value={fromOn} onChange={(e) => setFromOn(e.target.value)} />
            </FormField>
            <p>Alle, die am Stichtag der Klasse angehören, werden ab dem Stichtag bis zum Schuljahresende Mitglied. Wer schon Mitglied ist, wird übersprungen.</p>
            <Button type="submit" disabled={busy || additionProblem !== undefined}>Alle hinzufügen</Button>
          </form>
        </Card>
      )}
      {canManage && !archived && (
        <Card className="pw-card">
          <form aria-label="Schüler/in suchen" onSubmit={(event) => void find(event)}>
            <h3>Mitglied hinzufügen</h3>
            <FormField label="Name suchen" htmlFor={`${formId}-search`}>
              <TextInput id={`${formId}-search`} value={search} onChange={(e) => setSearch(e.target.value)} />
            </FormField>
            <Button type="submit" variant="secondary">Suchen</Button>
            {searchError && <p role="alert">Die Schüler/innen konnten nicht gesucht werden.</p>}
          </form>
          {candidates !== null && candidates.length === 0 && <p>Keine Schüler/in gefunden.</p>}
          {candidates !== null && candidateLimitHint(candidates.length) !== undefined && <p>{candidateLimitHint(candidates.length)}</p>}
          {candidates !== null && candidates.length > 0 && (
            <form aria-label="Mitglied hinzufügen" onSubmit={(event) => void submit(event)}>
              <FormField label="Schüler/in" htmlFor={`${formId}-student`}>
                <Select
                  id={`${formId}-student`}
                  value={studentId}
                  placeholder="Schüler/in wählen"
                  options={candidates.map((s) => ({ value: s.id, label: candidateLabel(s) }))}
                  onChange={(e) => setStudentId(e.target.value)}
                />
              </FormField>
              <FormField label="Beginn" htmlFor={`${formId}-start`}>
                <TextInput id={`${formId}-start`} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
              </FormField>
              <FormField label="Ende (einschließlich)" htmlFor={`${formId}-end`}>
                <TextInput id={`${formId}-end`} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
              </FormField>
              <p>Ohne Beginn gilt die Mitgliedschaft ab Schuljahresbeginn, ohne Ende bis zum Schuljahresende. Am ersten Tag muss die Schüler/in einer Klasse der Fachgruppe angehören.</p>
              <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
              <Button type="submit" disabled={busy || problem !== undefined}>Hinzufügen</Button>
            </form>
          )}
        </Card>
      )}
      {canManage && ending && (
        <Card className="pw-card">
          <form
            aria-label="Mitgliedschaft beenden"
            onSubmit={(event) => {
              event.preventDefault();
              void end(ending);
            }}
          >
            <h3>Mitgliedschaft von {studentName(ending.student)} beenden</h3>
            <FormField label="Letzter Tag (leer: heute)" htmlFor={`${formId}-last-day`}>
              <TextInput id={`${formId}-last-day`} type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
            </FormField>
            <p>Beenden geht nie rückwirkend: Der letzte Tag ist frühestens heute.</p>
            <Button type="submit" disabled={busy}>Beenden</Button>{' '}
            <Button variant="secondary" onClick={() => setEnding(null)}>Abbrechen</Button>
          </form>
        </Card>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Mitgliedschaft von ${deleting ? studentName(deleting.student) : ''} löschen?`}
        description={`Die noch nicht begonnene Mitgliedschaft (${deleting ? validityText(deleting) : ''}) wird gelöscht.`}
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => deleting && void remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
      <Card className="pw-card">
        {loadError && (
          <LoadError message="Die Mitglieder der Fachgruppe konnten nicht geladen werden." onRetry={() => void load()} />
        )}
        {!loadError && members === null && <Hint>Mitglieder werden geladen …</Hint>}
        {!loadError && members !== null && members.length === 0 && <p>An diesem Tag gehört niemand der Fachgruppe an.</p>}
        {!loadError && members !== null && members.length > 0 && membersTable(members, 'Mitglieder am gewählten Tag')}
      </Card>
      {!loadError && upcoming.length > 0 && (
        <Card className="pw-card">
          <h3>Kommende Mitgliedschaften</h3>
          <p>Sie beginnen erst nach dem gewählten Tag. Solange sie noch nicht gegolten haben, lassen sie sich löschen.</p>
          {membersTable(upcoming, 'Kommende Mitgliedschaften')}
        </Card>
      )}
    </>
  );

  function membersTable(rows: TeachingGroupMembership[], label: string) {
    return (
      <table className="responsive-table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Schüler/in</th>
            <th scope="col">Gültigkeitszeitraum</th>
            <th scope="col">Status</th>
            {canManage && <th scope="col">Aktionen</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <th scope="row">{m.student.last_name}, {m.student.first_name}</th>
              <td data-label="Gültigkeitszeitraum">{validityText(m)}</td>
              <td data-label="Status">
                <Chip variant={STATUS_VARIANT[m.status] ?? 'neutral'}>{statusLabel(m.status)}</Chip>
              </td>
              {canManage && (
                <td data-label="Aktionen">
                  {canEnd(m) && (
                    <Button variant="secondary" aria-label={`Beenden: ${studentName(m.student)}`} disabled={busy} onClick={() => { setEnding(m); setLastDay(''); }}>
                      Beenden
                    </Button>
                  )}{' '}
                  {canDelete(m) && (
                    <Button variant="secondary" aria-label={`Löschen: ${studentName(m.student)}`} disabled={busy} onClick={() => setDeleting(m)}>
                      Löschen
                    </Button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
}
