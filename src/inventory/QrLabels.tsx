import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Button, Card } from '@hoelzle/react-ui';
import { inventoryLinkUrl, type InventoryLink } from './qr';

/** Ein Etikett: der QR-Code zu einem Bestand oder Einzelstück, die Bezeichnung und, bei Einzelstücken, die lesbare Nummer. */
export interface QrLabel {
  key: string;
  link: InventoryLink;
  title: string;
  subtitle: string;
  /** Die lesbare Nummer unter dem Code (Einzelstück). */
  code?: string;
}

/**
 * Etiketten (Ticket #87, Source of Truth 17.17 Nr. 5): je 6,5 x 3,4 cm, QR-Code links, Text rechts, drei Spalten auf A4. Der Code
 * enthält nur die Kennung ({@link inventoryLinkUrl}) und gewährt kein Recht. Die Größen stehen in cm (`styles.css`), damit der
 * Druck maßhaltig bleibt.
 */
export function QrLabelSheet({ labels, origin, testId = 'qr-label' }: { labels: QrLabel[]; origin: string; testId?: string }) {
  return (
    <div className="qr-sheet">
      {labels.map((label) => {
        const url = inventoryLinkUrl(origin, label.link);
        return (
          <article className="qr-label" key={label.key} data-testid={testId}>
            <div className="qr-label__qr" data-qr-value={url}>
              <QRCodeSVG value={url} level="M" marginSize={1} size={128} bgColor="#ffffff" fgColor="#000000" />
            </div>
            <div className="qr-label__text">
              <p className="qr-label__title">{label.title}</p>
              {label.code && <p className="qr-label__code">{label.code}</p>}
              <p className="qr-label__small">{label.subtitle}</p>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/**
 * Die Etiketten zum Drucken: auf dem Bildschirm eine Vorschau, beim Drucken nur die Etiketten. Dafür liegt eine zweite Kopie
 * außerhalb von `#root` (Portal), und solange das Feld offen ist, blendet der Druck `#root` aus (`body.qr-printing`, `styles.css`).
 */
export function QrPrintPanel({ labels, origin, onClose }: { labels: QrLabel[]; origin: string; onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('qr-printing');
    return () => document.body.classList.remove('qr-printing');
  }, []);

  return (
    <section aria-label="Etiketten">
      <Card>
        <h2>Etiketten</h2>
        <p>
          {labels.length} {labels.length === 1 ? 'Etikett' : 'Etiketten'}. Der QR-Code enthält nur eine Kennung; wer ihn scannt, muss sich anmelden und sieht nur, was das Konto sehen darf.
        </p>
        <QrLabelSheet labels={labels} origin={origin} />
        <p>
          <Button onClick={() => window.print()}>Drucken</Button>{' '}
          <Button variant="secondary" onClick={onClose}>Schließen</Button>
        </p>
      </Card>
      {createPortal(
        <div className="qr-print-root" aria-hidden="true">
          <QrLabelSheet labels={labels} origin={origin} testId="qr-print-label" />
        </div>,
        document.body
      )}
    </section>
  );
}
