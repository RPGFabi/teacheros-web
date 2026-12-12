import { Button, Chip } from '@hoelzle/react-ui';
import { formatDay } from '../shared/format';
import { studentName } from './loans';
import type { Damage } from './damages';

/**
 * Tabelle von Schäden (Ticket #87): Beschreibung, Meldung (Tag und Konto), Status und, wo das Konto den Bereich verantwortet,
 * das Markieren als repariert. Ein reparierter Schaden bleibt stehen. Mit `showItem` auch das Einzelstück (für die Liste über
 * alle Einzelstücke); `onOpenItem` öffnet dessen Detailansicht.
 */
export default function DamageTable({
  damages,
  canRepair,
  busy,
  onRepair,
  showItem = false,
  onOpenItem
}: {
  damages: Damage[];
  canRepair: (damage: Damage) => boolean;
  busy: boolean;
  onRepair: (damage: Damage) => void;
  showItem?: boolean;
  onOpenItem?: (itemId: string) => void;
}) {
  return (
    <table className="responsive-table" aria-label="Schäden">
      <thead>
        <tr>
          {showItem && <th scope="col">Einzelstück</th>}
          <th scope="col">Beschreibung</th>
          <th scope="col">Gemeldet</th>
          <th scope="col">Status</th>
          <th scope="col">Aktionen</th>
        </tr>
      </thead>
      <tbody>
        {damages.map((d) => (
          <tr key={d.id}>
            {showItem && (
              <th scope="row">
                {d.subject.number} {d.subject.name}
                {d.area && <small> ({d.area.name})</small>}
                {onOpenItem && d.subject.kind === 'item' && (
                  <>
                    {' '}
                    <Button variant="secondary" aria-label={`Details: ${d.subject.number}`} onClick={() => onOpenItem(d.subject.id)}>Details</Button>
                  </>
                )}
              </th>
            )}
            {showItem ? <td data-label="Beschreibung">{d.description}</td> : <th scope="row">{d.description}</th>}
            <td data-label="Gemeldet">
              {formatDay(d.reported_on)}, {d.reported_by.login_name}
              {d.student && <small><br />Ausleihe an {studentName(d.student)}</small>}
            </td>
            <td data-label="Status">
              {d.status === 'repaired' ? (
                <>
                  <Chip variant="neutral">Repariert</Chip>{' '}
                  <small>
                    am {formatDay(d.repaired_on ?? '')}
                    {d.repaired_by && `, ${d.repaired_by.login_name}`}
                  </small>
                </>
              ) : (
                <Chip variant="neutral">Offen</Chip>
              )}
            </td>
            <td data-label="Aktionen">
              {d.status === 'open' && canRepair(d) ? (
                <Button variant="secondary" disabled={busy} aria-label={`Als repariert markieren: ${d.description}`} onClick={() => onRepair(d)}>Als repariert markieren</Button>
              ) : (
                '–'
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
