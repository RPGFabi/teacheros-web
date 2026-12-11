import { Button, Chip } from '@hoelzle/react-ui';
import { formatDay } from '../shared/format';
import { studentName, type Loan } from './loans';

const STATUS_LABEL: Record<Loan['status'], string> = { open: 'ausgeliehen', returned: 'zurückgegeben', lost: 'verloren' };

/**
 * Tabelle von Ausleihen (Ticket #89): Buch mit Nummer, Ausleihtag, Stand und Ende, auf Wunsch mit der Schüler/in (Klasse heute) und
 * den Schäden der Rückgabe. Die Verantwortlichen können eine offene Ausleihe als verloren melden (`onLose`).
 */
export default function LoanTable({ loans, label, showStudent = false, busy = false, onLose }: { loans: Loan[]; label: string; showStudent?: boolean; busy?: boolean; onLose?: (loan: Loan) => void }) {
  return (
    <table className="responsive-table" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Buch</th>
          {showStudent && <th scope="col">Schüler/in</th>}
          <th scope="col">Ausgegeben am</th>
          <th scope="col">Stand</th>
          {onLose && <th scope="col">Aktionen</th>}
        </tr>
      </thead>
      <tbody>
        {loans.map((loan) => (
          <tr key={loan.id}>
            <th scope="row">
              {loan.copy.title.title} <small>({loan.copy.number})</small>
            </th>
            {showStudent && (
              <td data-label="Schüler/in">
                {studentName(loan.student)}
                {loan.class !== null && <small> ({loan.class.name})</small>}
              </td>
            )}
            <td data-label="Ausgegeben am">{formatDay(loan.issued_on)}</td>
            <td data-label="Stand">
              <Chip variant={loan.status === 'open' ? 'neutral' : loan.status === 'lost' ? 'warning' : 'success'}>{STATUS_LABEL[loan.status]}</Chip>
              {loan.ended_on !== null && <small> am {formatDay(loan.ended_on)}</small>}
              {loan.damages.length > 0 && (
                <ul aria-label={`Schäden zu ${loan.copy.title.title}`}>
                  {loan.damages.map((d) => (
                    <li key={d.id}>{d.description}{d.status === 'repaired' && <small> (repariert)</small>}</li>
                  ))}
                </ul>
              )}
            </td>
            {onLose && (
              <td data-label="Aktionen">
                {loan.status === 'open' && (
                  <Button variant="secondary" disabled={busy} aria-label={`Als verloren melden: ${loan.copy.title.title} ${loan.copy.number}`} onClick={() => onLose(loan)}>Verloren</Button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
