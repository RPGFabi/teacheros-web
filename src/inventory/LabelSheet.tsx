import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, FormField, TextInput } from '@hoelzle/react-ui';
import Code128Barcode from './Code128Barcode';

export interface LabelData {
  /** Die Nummer: als Strichcode und lesbar darunter. */
  number: string;
  /** Der Buchtitel, klein über dem Strichcode. */
  title: string;
}

/** Etiketten je Bogen: 3 Spalten × 8 Zeilen im Format 70 × 37 mm (z. B. Zweckform 3474). */
export const LABEL_COLUMNS = 3;
export const LABEL_ROWS = 8;
export const LABELS_PER_SHEET = LABEL_COLUMNS * LABEL_ROWS;

interface Props {
  labels: LabelData[];
  onClose: () => void;
}

/**
 * Etikettenbogen (Ticket #88, Source of Truth 17.17 Nr. 8): je Exemplar ein Etikett mit Strichcode (Code 128) und lesbarer
 * Nummer darunter, 3 × 8 je A4-Bogen. Der Bogen hängt am Seitenrumpf statt im Portal und füllt dort den Bildschirm; beim Drucken
 * blendet `styles.css` die Seite dahinter aus, so druckt der Browser nur die Etiketten (wie bei den Einladungskarten, die
 * Regeln dafür liegen aber getrennt). Die erste freie Position erlaubt es, einen angebrochenen Bogen weiter zu benutzen.
 */
export default function LabelSheet({ labels, onClose }: Props) {
  const [startText, setStartText] = useState('1');
  const parsed = Number(startText);
  const start = Number.isInteger(parsed) && parsed >= 1 && parsed <= LABELS_PER_SHEET ? parsed : 1;
  const cells: Array<LabelData | null> = [...new Array<null>(start - 1).fill(null), ...labels];
  const sheets = Math.max(1, Math.ceil(cells.length / LABELS_PER_SHEET));
  while (cells.length < sheets * LABELS_PER_SHEET) cells.push(null);

  return createPortal(
    <div className="label-sheet-root" role="dialog" aria-label="Etikettenbogen">
      <div className="label-sheet-toolbar screen-only">
        <p>
          {labels.length} {labels.length === 1 ? 'Etikett' : 'Etiketten'} auf {sheets} Bogen ({LABEL_COLUMNS} × {LABEL_ROWS}, 70 × 37 mm)
        </p>
        <FormField label="Erste freie Position auf dem Bogen" htmlFor="label-start">
          <TextInput id="label-start" type="number" min={1} max={LABELS_PER_SHEET} value={startText} onChange={(e) => setStartText(e.target.value)} />
        </FormField>
        <p>Stellen Sie im Druckdialog den Maßstab auf 100 % und die Ränder auf „Keine“.</p>
        <Button onClick={() => window.print()}>Drucken</Button>{' '}
        <Button variant="secondary" onClick={onClose}>Schließen</Button>
      </div>
      <div className="label-sheet">
        {cells.map((label, index) =>
          label === null ? (
            <div className="label label--empty" key={`empty-${index}`} aria-hidden="true" />
          ) : (
            <article className="label" key={`${label.number}-${index}`}>
              <p className="label__title">{label.title}</p>
              <Code128Barcode value={label.number} height="14mm" className="label__barcode" />
              <p className="label__number">{label.number}</p>
            </article>
          )
        )}
      </div>
    </div>,
    document.body
  );
}
