/**
 * QR-Codes des Inventars (Ticket #87, Source of Truth 17.17 Nr. 5): der Code enthält nur eine Kennung, nie ein Recht. Wer ihn
 * scannt, meldet sich an und landet bei der Entnahme (Bestand) oder der Schadensmeldung (Einzelstück); was er sehen und tun
 * darf, entscheidet allein die API.
 */
export type InventoryLinkKind = 'stock' | 'item';

export interface InventoryLink {
  kind: InventoryLinkKind;
  /** Bestand: dessen Kennung. Einzelstück: dessen Nummer (dieselbe wie im Strichcode). */
  key: string;
}

const SEGMENT: Record<InventoryLinkKind, string> = { stock: 'bestand', item: 'stueck' };

/** Der Link, den der QR-Code enthält: `<Origin>/inventar/bestand/<Kennung>` oder `<Origin>/inventar/stueck/<Nummer>`. */
export function inventoryLinkUrl(origin: string, link: InventoryLink): string {
  return `${origin.replace(/\/+$/, '')}/inventar/${SEGMENT[link.kind]}/${encodeURIComponent(link.key)}`;
}

/** Liest den Link aus der Adresse der Seite; `null`, wenn die Adresse kein Inventar-Link ist. */
export function readInventoryLink(location: Pick<Location, 'pathname'>): InventoryLink | null {
  const match = /^\/inventar\/(bestand|stueck)\/([^/]+)\/?$/.exec(location.pathname);
  if (match === null) return null;
  let key: string;
  try {
    key = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  return { kind: match[1] === 'bestand' ? 'stock' : 'item', key };
}
