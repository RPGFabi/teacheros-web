import { Button, Card } from '@hoelzle/react-ui';
import { personFacts } from './PersonPicker';
import { type PersonCandidate, personName, type PersonRef } from './persons';

interface Props {
  candidates: PersonCandidate[];
  busy: boolean;
  /** „Vorhandene Person nehmen“: ihre Daten werden weiterverwendet. */
  onTakeExisting: (person: PersonRef) => void;
  /** „Trotzdem neu anlegen“: eine zweite Person mit demselben Namen. */
  onCreateAnyway: () => void;
  onCancel: () => void;
  /** Personen mit Konto übernehmbar (Erziehungsberechtigte, Ticket 100)? */
  allowWithAccount?: boolean;
}

/**
 * Dublettenhinweis (Ticket #99): Es gibt schon eine Person mit diesem Namen. Zur Wahl stehen die vorhandene Person (nicht, wenn sie
 * schon ein Konto hat) und ausdrücklich eine neue; nichts wird still zusammengeführt. Geburtsdatum und Klasse zeigt der Hinweis nur,
 * wenn die API sie liefert.
 */
export default function DuplicateHint({ candidates, busy, onTakeExisting, onCreateAnyway, onCancel, allowWithAccount = false }: Props) {
  return (
    <Card className="pw-card">
      <section aria-label="Mögliche Dublette">
        <h2>Diese Person gibt es vielleicht schon</h2>
        <p>Es gibt schon {candidates.length === 1 ? 'eine Person' : `${candidates.length} Personen`} mit diesem Namen:</p>
        <ul>
          {candidates.map((person) => (
            <li key={person.id}>
              <strong>{personName(person)}</strong> <small>{personFacts(person)}</small>{' '}
              <Button
                variant="secondary"
                disabled={busy || (!allowWithAccount && person.has_account)}
                aria-label={`Vorhandene Person nehmen: ${personName(person)}`}
                onClick={() => onTakeExisting(person)}
              >
                Vorhandene Person nehmen
              </Button>
            </li>
          ))}
        </ul>
        <p>
          <Button variant="secondary" disabled={busy} onClick={onCreateAnyway}>
            Trotzdem neu anlegen
          </Button>{' '}
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            Abbrechen
          </Button>
        </p>
      </section>
    </Card>
  );
}
