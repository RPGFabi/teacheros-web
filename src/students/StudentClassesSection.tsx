import { useCallback, useId, useState, type FormEvent } from 'react';
import { Button, Card, Chip, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { MEMBERSHIPS_ENDPOINT, changeFormProblem, describeMembershipFailure, type ClassChangeResult, type ClassMembership, type MembershipAction } from '../classes/classMemberships';
import type { SchoolClass } from '../classes/classes';
import { canEnd, statusLabel, validityText } from '../shared/assignments/assignments';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import { today as deviceToday } from './students';
import { Hint, LoadError } from '../shared/page/Page';

interface Props {
  apiClient: AxiosInstance;
  studentId: string;
  /** Recht `students.manage`: Klasse wechseln und Mitgliedschaft beenden. */
  canManage: boolean;
  /** Heutiger Tag fuer die Pruefung des Stichtags; nur fuer Tests austauschbar. */
  today?: string;
}

const STATUS_VARIANT: Record<string, 'success' | 'primary' | 'neutral'> = { running: 'success', upcoming: 'primary', ended: 'neutral' };

/**
 * Abschnitt „Klassen“ im Detail einer Schüler/in (Ticket #73; Glossar: Klassenmitgliedschaft, Klassenwechsel): die
 * Klassenhistorie (die neueste zuerst) und, mit `students.manage`, „Klasse wechseln“ (Zielklasse im selben Schuljahr, Stichtag =
 * erster Tag in der neuen Klasse, frühestens heute; die alte Mitgliedschaft endet am Vortag) und „Beenden“. Die wählbaren
 * Zielklassen kommen von `GET /api/class-memberships/:id/change-targets` (nur `students.manage`, nicht `classes.view`).
 */
export default function StudentClassesSection({ apiClient, studentId, canManage, today = deviceToday() }: Props) {
  const formId = useId();
  const [changing, setChanging] = useState<ClassMembership | null>(null);
  const [targets, setTargets] = useState<SchoolClass[] | null>(null);
  const [targetsError, setTargetsError] = useState(false);
  const [classId, setClassId] = useState('');
  const [changesOn, setChangesOn] = useState('');
  const [ending, setEnding] = useState<ClassMembership | null>(null);
  const [lastDay, setLastDay] = useState('');

  const fetchHistory = useCallback(
    async () => (await apiClient.get<{ class_memberships: ClassMembership[] }>(MEMBERSHIPS_ENDPOINT, { params: { student_id: studentId } })).data.class_memberships,
    [apiClient, studentId]
  );
  const { data: history, loadError, reload: load, busy, notice, error, run } = useResource<ClassMembership[], MembershipAction>(fetchHistory, describeMembershipFailure);

  const problem = changeFormProblem(classId, changesOn, today);
  const hint = classId !== '' || changesOn !== '' ? problem : undefined;

  const openChange = async (membership: ClassMembership) => {
    setEnding(null);
    setChanging(membership);
    setClassId('');
    setChangesOn('');
    setTargets(null);
    setTargetsError(false);
    try {
      const { data } = await apiClient.get<{ classes: SchoolClass[] }>(`${MEMBERSHIPS_ENDPOINT}/${membership.id}/change-targets`);
      setTargets(data.classes.filter((c) => c.id !== membership.class_id));
    } catch {
      setTargetsError(true);
    }
  };

  const change = async (event: FormEvent, from: ClassMembership) => {
    event.preventDefault();
    if (problem !== undefined) {
      return;
    }
    const ok = await run('change', async () => {
      const { data } = await apiClient.post<ClassChangeResult>(`${MEMBERSHIPS_ENDPOINT}/${from.id}/change`, { class_id: classId, changes_on: changesOn });
      return `Klassenwechsel gespeichert: ab ${formatDay(data.class_membership.starts_on)} in ${data.class_membership.class.name}, in ${from.class.name} bis ${formatDay(data.ended.ends_on ?? data.ended.last_day)}.`;
    });
    if (ok) {
      setChanging(null);
    }
  };

  const end = async (target: ClassMembership) => {
    const ok = await run('end', async () => {
      await apiClient.post(`${MEMBERSHIPS_ENDPOINT}/${target.id}/end`, lastDay === '' ? {} : { ends_on: lastDay });
      return `Die Mitgliedschaft in ${target.class.name} wurde beendet.`;
    });
    if (ok) {
      setEnding(null);
      setLastDay('');
    }
  };

  return (
    <>
      <h2>Klassen</h2>
      {canManage && changing && (
        <Card className="pw-card">
          <form aria-label="Klasse wechseln" onSubmit={(event) => void change(event, changing)}>
            <h3>Klasse wechseln (bisher {changing.class.name})</h3>
            {targetsError && <p role="alert">Die Klassen des Schuljahres konnten nicht geladen werden.</p>}
            {!targetsError && targets === null && <Hint>Klassen werden geladen …</Hint>}
            {!targetsError && targets !== null && targets.length === 0 && <p>Im Schuljahr {changing.class.school_year.name} gibt es keine andere wählbare Klasse.</p>}
            {!targetsError && targets !== null && targets.length > 0 && (
              <FormField label="Neue Klasse" htmlFor={`${formId}-class`}>
                <Select
                  id={`${formId}-class`}
                  value={classId}
                  placeholder="Klasse wählen"
                  options={targets.map((c) => ({ value: c.id, label: c.name }))}
                  onChange={(e) => setClassId(e.target.value)}
                />
              </FormField>
            )}
            <FormField label="Stichtag (erster Tag in der neuen Klasse)" htmlFor={`${formId}-on`}>
              <TextInput id={`${formId}-on`} type="date" min={today} value={changesOn} onChange={(e) => setChangesOn(e.target.value)} />
            </FormField>
            <p>Die bisherige Mitgliedschaft endet am Vortag des Stichtags. Der Stichtag kann frühestens heute sein.</p>
            <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
            <Button type="submit" disabled={busy || problem !== undefined}>Wechseln</Button>{' '}
            <Button variant="secondary" onClick={() => setChanging(null)}>Abbrechen</Button>
          </form>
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
            <h3>Mitgliedschaft in {ending.class.name} beenden</h3>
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
      <Card className="pw-card">
        {loadError && (
          <LoadError message="Die Klassen der Schüler/in konnten nicht geladen werden." onRetry={() => void load()} />
        )}
        {!loadError && history === null && <Hint>Klassen werden geladen …</Hint>}
        {!loadError && history !== null && history.length === 0 && <p>Die Schüler/in gehörte noch keiner Klasse an. Hinzufügen lässt sie sich in der Detailansicht der Klasse.</p>}
        {!loadError && history !== null && history.length > 0 && (
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Klasse</th>
                <th scope="col">Schuljahr</th>
                <th scope="col">Gültigkeitszeitraum</th>
                <th scope="col">Status</th>
                {canManage && <th scope="col">Aktionen</th>}
              </tr>
            </thead>
            <tbody>
              {history.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.class.name}</th>
                  <td data-label="Schuljahr">{m.class.school_year.name}</td>
                  <td data-label="Gültigkeitszeitraum">{validityText(m)}</td>
                  <td data-label="Status">
                    <Chip variant={STATUS_VARIANT[m.status] ?? 'neutral'}>{statusLabel(m.status)}</Chip>
                  </td>
                  {canManage && (
                    <td data-label="Aktionen">
                      {canEnd(m) && (
                        <>
                          <Button variant="secondary" aria-label={`Klasse wechseln: ${m.class.name}`} disabled={busy} onClick={() => void openChange(m)}>
                            Klasse wechseln
                          </Button>{' '}
                          <Button variant="secondary" aria-label={`Beenden: ${m.class.name}`} disabled={busy} onClick={() => { setChanging(null); setEnding(m); setLastDay(''); }}>
                            Beenden
                          </Button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
