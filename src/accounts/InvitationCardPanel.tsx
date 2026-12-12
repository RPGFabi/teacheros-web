import { Button, Card } from '@hoelzle/react-ui';
import InvitationCards, { type InvitationCardData } from '../invitation/InvitationCards';

interface Props {
  card: InvitationCardData;
  schoolName: string;
  origin: string;
  onClose: () => void;
}

const TEXT = {
  invitation: { title: 'Einladungskarte', what: 'Der Einladungscode' },
  password_reset: { title: 'Reset-Karte', what: 'Der Reset-Code' }
} as const;

/**
 * Die druckbare Einladungs- oder Reset-Karte (Ticket #30) zu einem Code; der Code lebt nur im Speicher der Seite.
 */
export default function InvitationCardPanel({ card, schoolName, origin, onClose }: Props) {
  const text = TEXT[card.kind ?? 'invitation'];
  return (
    <section className="invitation-print" aria-label={text.title}>
      <Card className="pw-card">
        <h2 className="screen-only">{text.title}</h2>
        <p className="screen-only">
          {text.what} wird nur jetzt angezeigt und nirgends gespeichert. Drucken Sie die Karte aus, bevor Sie sie schließen.
        </p>
        <InvitationCards cards={[card]} schoolName={schoolName} origin={origin} />
        <p className="screen-only">
          <Button onClick={() => window.print()}>Karte drucken</Button>{' '}
          <Button variant="secondary" onClick={onClose}>Karte schließen</Button>
        </p>
      </Card>
    </section>
  );
}
