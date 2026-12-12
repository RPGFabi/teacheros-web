import { useState, type FormEvent } from 'react';
import { Button, Card, Chip, ConfirmDialog, FormField, TextInput } from '@hoelzle/react-ui';
import { formatDay } from '../shared/format';
import { leaveDateProblem, leaveState, nextDay, STATUS_LABEL, type LeaveWarning, type Student, type StudentLeave } from './students';

interface Props {
  student: Student;
  leaves: StudentLeave[];
  /** Recht `students.manage`: Austritt, Rücknahme und Rückkehr. */
  canManage: boolean;
  busy: boolean;
  /** Hinweise anderer Module vor dem Austritt (nur Zahlen, etwa offene Bücher); sie blockieren den Austritt nie. */
  warnings?: LeaveWarning[];
  /** Heutiger Tag der Schule (Gerät); nur für Tests austauschbar. */
  today: string;
  onLeave: (lastDay: string) => void;
  onWithdraw: () => void;
  onReturn: (returnsOn: string) => void;
}

/**
 * Abschnitt „Status und Austritt“ im Detail einer Schüler/in (Ticket #75; Glossar: Austritt): der Status heute (aktiv oder
 * ausgetreten, allein aus dem Datum), die Austritte als Historie und, mit `students.manage`, je nach Lage genau eine Handlung:
 * „Austritt“ (Stichtag = letzter Tag an der Schule, frühestens heute; beendet die Mitgliedschaften am Stichtag), „Austritt
 * zurücknehmen“ (bis einschließlich zum Stichtag) oder „Rückkehr“ (erster Tag zurück, frühestens heute; alte Mitgliedschaften
 * leben nicht wieder auf). Was zulässig ist, entscheidet die API.
 */
export default function StudentLeaveSection({ student, leaves, canManage, busy, warnings = [], today, onLeave, onWithdraw, onReturn }: Props) {
  const state = leaveState(leaves, student.status);
  const returnsOn = state.kind === 'returning' && state.leave.returns_on !== null && state.leave.returns_on > today ? state.leave.returns_on : undefined;
  const earliest = returnsOn ?? today;
  const [day, setDay] = useState(earliest);
  const [confirming, setConfirming] = useState<'leave' | 'withdraw' | null>(null);
  const name = `${student.first_name} ${student.last_name}`;
  const problem = leaveDateProblem(day, today, returnsOn);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) {
      return;
    }
    if (state.kind === 'left') {
      onReturn(day);
    } else {
      setConfirming('leave');
    }
  };

  return (
    <Card className="pw-card">
      <h2>Status und Austritt</h2>
      <p>
        Status: <Chip variant={student.status === 'active' ? 'success' : 'neutral'}>{STATUS_LABEL[student.status]}</Chip>
      </p>
      {state.kind === 'planned' && <p>Austritt geplant: letzter Tag an der Schule ist der {formatDay(state.leave.last_day)}.</p>}
      {state.kind === 'left' && <p>Ausgetreten seit {formatDay(nextDay(state.leave.last_day))}.</p>}
      {state.kind === 'returning' && state.leave.returns_on !== null && (
        <p>
          Ausgetreten seit {formatDay(nextDay(state.leave.last_day))}. Rückkehr am {formatDay(state.leave.returns_on)} geplant.
        </p>
      )}
      {leaves.length > 0 && (
        <>
          <h3>Verlauf</h3>
          <ul aria-label="Austritte und Rückkehr">
            {leaves.map((l) => (
              <li key={l.id}>
                Austritt mit Stichtag {formatDay(l.last_day)}
                {l.returns_on !== null && <>, Rückkehr am {formatDay(l.returns_on)}</>}
              </li>
            ))}
          </ul>
        </>
      )}
      {canManage && state.kind !== 'left' && warnings.length > 0 && (
        <ul aria-label="Hinweise zum Austritt">
          {warnings.map((w) => (
            <li key={w.code}>{w.message}</li>
          ))}
        </ul>
      )}
      {canManage && state.kind === 'planned' && (
        <Button variant="secondary" disabled={busy} onClick={() => setConfirming('withdraw')}>Austritt zurücknehmen</Button>
      )}
      {canManage && state.kind !== 'planned' && (
        <form aria-label={state.kind === 'left' ? 'Rückkehr' : 'Austritt'} onSubmit={submit}>
          <h3>{state.kind === 'left' ? 'Rückkehr' : 'Austritt'}</h3>
          <FormField label={state.kind === 'left' ? 'Erster Tag zurück' : 'Stichtag (letzter Tag an der Schule)'} htmlFor="student-leave-day">
            <TextInput id="student-leave-day" type="date" min={earliest} value={day} onChange={(e) => setDay(e.target.value)} />
          </FormField>
          <p>
            {state.kind === 'left'
              ? 'Ab diesem Tag ist die Schüler/in wieder aktiv. Frühere Mitgliedschaften leben nicht wieder auf; neue beginnen frühestens an diesem Tag.'
              : 'Laufende Klassen- und Fachgruppenmitgliedschaften enden am Stichtag, später beginnende werden gelöscht. Ab dem Folgetag ist die Schüler/in ausgetreten. Ein geplanter Austritt lässt sich bis zum Stichtag zurücknehmen.'}
          </p>
          <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
          <Button type="submit" disabled={busy || problem !== undefined}>{state.kind === 'left' ? 'Rückkehr speichern' : 'Austritt speichern'}</Button>
        </form>
      )}
      <ConfirmDialog
        open={confirming === 'leave'}
        title={`Austritt von ${name}?`}
        description={`Letzter Tag an der Schule: ${day === '' ? '–' : formatDay(day)}. Laufende Mitgliedschaften enden an diesem Tag, später beginnende werden gelöscht. Beim Zurücknehmen bleiben beendete Mitgliedschaften beendet.${warnings.map((w) => ` ${w.message}`).join('')}`}
        confirmText="Austritt speichern"
        variant="danger"
        onConfirm={() => {
          setConfirming(null);
          onLeave(day);
        }}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'withdraw'}
        title={`Austritt von ${name} zurücknehmen?`}
        description="Die Schüler/in bleibt aktiv. Mitgliedschaften, die der Austritt beendet hat, bleiben beendet."
        confirmText="Zurücknehmen"
        onConfirm={() => {
          setConfirming(null);
          onWithdraw();
        }}
        onCancel={() => setConfirming(null)}
      />
    </Card>
  );
}
