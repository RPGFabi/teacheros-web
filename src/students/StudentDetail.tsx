import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Card, ConfirmDialog, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { errorCode } from '../api/errors';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import GuardiansSection from '../guardians/GuardiansSection';
import StudentClassesSection from './StudentClassesSection';
import StudentLeaveSection from './StudentLeaveSection';
import StudentTeachingGroupsSection from './StudentTeachingGroupsSection';
import { describeStudentFailure, duplicateHint, studentNameProblem, today as deviceToday, type LeaveWarning, type Student, type StudentAction, type StudentResult } from './students';
import { Hint, LoadError, PageTitle } from '../shared/page/Page';

interface Props {
  apiClient: AxiosInstance;
  studentId: string;
  /** Recht `students.manage` aus GET /api/me; ohne es gibt es weder Namensänderung noch Löschen. */
  canManage: boolean;
  /** Rechte zu Erziehungsberechtigten (Ticket 100): ansehen (`guardians.view` oder `.manage`) und verwalten (`guardians.manage`). */
  guardians?: { canView: boolean; canManage: boolean };
  onBack: () => void;
  /** Die Schüler/in wurde gelöscht; die Seite geht zur Liste zurück und zeigt die Meldung. */
  onDeleted: (message: string) => void;
  /** Heutiger Tag (Gerät); nur für Tests austauschbar. */
  today?: string;
}

/** Eine Schüler/in, die es nicht mehr gibt (404), statt eines Ladefehlers. */
const GONE = 'gone';

/**
 * Detailansicht einer Schüler/in (Tickets #72, #73, #74, #75): Name, Geburtsdatum, Status mit Austritt, Rücknahme und Rückkehr
 * ({@link StudentLeaveSection}), die Klassenhistorie mit „Klasse wechseln“, die Fachgruppen, der Hinweis auf mögliche Dubletten und, mit
 * `students.manage`, die Namensänderung (nur Vor- und Nachname, Kennung und Geburtsdatum bleiben) und das endgültige Löschen
 * (mit Bestätigung). Ob die Schüler/in schon eine Mitgliedschaft hatte und deshalb bleibt, entscheidet allein die API
 * (`student_linked`).
 */
export default function StudentDetail({ apiClient, studentId, canManage, guardians, onBack, onDeleted, today = deviceToday() }: Props) {
  const [deleting, setDeleting] = useState(false);

  const fetchStudent = useCallback(async (): Promise<StudentResult | typeof GONE> => {
    try {
      return (await apiClient.get<StudentResult>(`/api/students/${studentId}`)).data;
    } catch (err) {
      if (errorCode(err) === 'student_not_found') {
        return GONE;
      }
      throw err;
    }
  }, [apiClient, studentId]);
  const { data, loadError, reload: load, busy, notice, error, run } = useResource<StudentResult | typeof GONE, StudentAction>(fetchStudent, describeStudentFailure);

  // Hinweise anderer Module vor dem Austritt (z. B. offene Bücher): nur Zahlen, nie ein Grund zu blockieren. Scheitert die Abfrage
  // oder ist das Modul aus, gibt es schlicht keinen Hinweis; der Austritt läuft unverändert.
  const [warnings, setWarnings] = useState<LeaveWarning[]>([]);
  useEffect(() => {
    let cancelled = false;
    setWarnings([]);
    if (!canManage) return undefined;
    apiClient
      .get<{ warnings?: LeaveWarning[] }>(`/api/students/${studentId}/leave-warnings`)
      .then((r) => !cancelled && setWarnings(Array.isArray(r.data.warnings) ? r.data.warnings : []))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiClient, studentId, canManage]);

  const student = data === null || data === GONE ? null : data.student;
  const duplicate = data === null || data === GONE ? undefined : duplicateHint(data.possible_duplicates);
  const leaves = data === null || data === GONE ? [] : (data.leaves ?? []);
  // Ein Austritt aendert die Klassenhistorie: der Abschnitt laedt mit jedem neuen Stand der Austritte neu.
  const leavesKey = leaves.map((l) => `${l.id}:${l.last_day}:${l.returns_on ?? ''}`).join('|');

  const leave = (target: Student, lastDay: string) =>
    run('leave', async () => {
      await apiClient.post(`/api/students/${target.id}/leave`, { last_day: lastDay });
      return `Austritt gespeichert: letzter Tag an der Schule ist der ${formatDay(lastDay)}.`;
    });

  const withdraw = (target: Student) =>
    run('withdraw', async () => {
      await apiClient.post(`/api/students/${target.id}/withdraw-leave`);
      return 'Der Austritt wurde zurückgenommen.';
    });

  const comeBack = (target: Student, returnsOn: string) =>
    run('return', async () => {
      await apiClient.post(`/api/students/${target.id}/return`, { returns_on: returnsOn });
      return `Rückkehr gespeichert: ab ${formatDay(returnsOn)} wieder aktiv.`;
    });

  const save = (target: Student, first: string, last: string) =>
    run('update', async () => {
      await apiClient.post(`/api/students/${target.id}/update`, { first_name: first, last_name: last });
      return 'Name gespeichert.';
    });

  const remove = async (target: Student) => {
    setDeleting(false);
    const ok = await run('delete', async () => {
      await apiClient.post(`/api/students/${target.id}/delete`);
      return `Schüler/in ${target.first_name} ${target.last_name} gelöscht.`;
    });
    if (ok) {
      onDeleted(`Schüler/in ${target.first_name} ${target.last_name} gelöscht.`);
    }
  };

  return (
    <main className="content pw-page">
      <p><Button variant="secondary" onClick={onBack}>Zurück zu den Schüler/innen</Button></p>
      {loadError && (
        <LoadError message="Die Schüler/in konnte nicht geladen werden." onRetry={() => void load()} />
      )}
      {!loadError && data === null && <Hint>Schüler/in wird geladen …</Hint>}
      {!loadError && data === GONE && <p role="alert">Die Schüler/in gibt es nicht mehr. Bitte gehen Sie zurück zur Liste.</p>}
      {!loadError && student !== null && (
        <>
          <PageTitle title={`${student.first_name} ${student.last_name}`} description="Schülerstammdaten · Klassen, Fachgruppen und Status" />
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
          <Card className="pw-card">
            <dl>
              <dt>Vorname</dt>
              <dd>{student.first_name}</dd>
              <dt>Nachname</dt>
              <dd>{student.last_name}</dd>
              <dt>Geburtsdatum</dt>
              <dd>{student.birth_date ? formatDay(student.birth_date) : '–'}</dd>
            </dl>
            {duplicate && <p>{duplicate}</p>}
          </Card>
          <StudentLeaveSection
            key={`leave-${leavesKey}`}
            student={student}
            leaves={leaves}
            canManage={canManage}
            busy={busy}
            warnings={warnings}
            today={today}
            onLeave={(day) => void leave(student, day)}
            onWithdraw={() => void withdraw(student)}
            onReturn={(day) => void comeBack(student, day)}
          />
          <StudentClassesSection key={`classes-${leavesKey}`} apiClient={apiClient} studentId={student.id} canManage={canManage} today={today} />
          <StudentTeachingGroupsSection key={`groups-${leavesKey}`} apiClient={apiClient} studentId={student.id} />
          {guardians?.canView && <GuardiansSection apiClient={apiClient} studentId={student.id} canManage={guardians.canManage} today={today} />}
          {canManage && (
            <>
              <NameForm key={`${student.id}-${student.first_name}-${student.last_name}`} student={student} busy={busy} onSubmit={(first, last) => void save(student, first, last)} />
              <Card className="pw-card">
                <h2>Löschen</h2>
                <p>
                  Eine versehentlich angelegte Schüler/in lässt sich endgültig löschen, solange sie noch nie einer Klasse oder Fachgruppe angehörte und keine Erziehungsberechtigten oder Notfallkontakte gespeichert sind.
                </p>
                <Button variant="secondary" disabled={busy} onClick={() => setDeleting(true)}>Löschen</Button>
              </Card>
              <ConfirmDialog
                open={deleting}
                title={`${student.first_name} ${student.last_name} löschen?`}
                description={`Schüler/in ${student.first_name} ${student.last_name} wird endgültig gelöscht. Das lässt sich nicht rückgängig machen. Hatte sie schon eine Mitgliedschaft, wird sie nicht gelöscht.`}
                confirmText="Löschen"
                variant="danger"
                onConfirm={() => void remove(student)}
                onCancel={() => setDeleting(false)}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}

/** Formular „Name ändern“: nur Vor- und Nachname, Speichern erst bei einer Änderung. Beim Wechsel des Namens neu mounten (`key`). */
function NameForm({ student, busy, onSubmit }: { student: Student; busy: boolean; onSubmit: (firstName: string, lastName: string) => void }) {
  const [firstName, setFirstName] = useState(student.first_name);
  const [lastName, setLastName] = useState(student.last_name);

  const problem = studentNameProblem(firstName, lastName);
  const changed = firstName.trim() !== student.first_name || lastName.trim() !== student.last_name;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem === undefined && changed) {
      onSubmit(firstName.trim(), lastName.trim());
    }
  };

  return (
    <Card className="pw-card">
      <form aria-label="Name ändern" onSubmit={submit}>
        <h2>Name ändern</h2>
        <FormField label="Vorname" htmlFor="student-edit-first-name">
          <TextInput id="student-edit-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </FormField>
        <FormField label="Nachname" htmlFor="student-edit-last-name">
          <TextInput id="student-edit-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </FormField>
        <p>Der neue Name überschreibt den alten; die Schüler/in bleibt dieselbe Person.</p>
        <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined || !changed}>Speichern</Button>
      </form>
    </Card>
  );
}
