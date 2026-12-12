import { Button, Card } from '@hoelzle/react-ui';
import InvitationCards, { type InvitationCardData } from '../invitation/InvitationCards';

interface Props {
  card: InvitationCardData;
  schoolName: string;
  origin: string;
  onClose: () => void;
}

/** Die druckbare Einladungskarte zu einem Einladungscode; der Code lebt nur im Speicher der Seite. */
export default function InvitationCardPanel({ card, schoolName, origin, onClose }: Props) {
  return (
    <section className="invitation-print" aria-label="Einladungskarte">
      <Card className="pw-card">
        <h2 className="screen-only">Einladungskarte</h2>
        <p className="screen-only">
          Der Einladungscode wird nur jetzt angezeigt und nirgends gespeichert. Drucken Sie die Karte aus, bevor Sie sie schließen.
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
