import type { ReactNode } from 'react';
import type { AxiosInstance } from 'axios';
import type { Area } from './inventory';

/** Was jeder Abschnitt des Inventar-Portals bekommt: den Client, die sichtbaren Bereiche und die Rechte aus GET /api/me. */
export interface InventoryContext {
  apiClient: AxiosInstance;
  /** Die Bereiche, die das Konto sehen darf (Verwaltung: alle), mit den Rechten je Bereich. */
  areas: Area[];
  /** Gibt es „Offene Bücher“ für das Konto (Verantwortliche oder Klassenleitung der Bücherverwaltung), auch wenn es den Bereich selbst nicht sieht? */
  hasOpenBooks: boolean;
  /** Recht `inventory.manage`: Bereiche einrichten und alle Bereiche samt Inhalt lesen; pflegen darf das Konto Inhalte nur, wo `access.manage_content` gilt. */
  canManage: boolean;
  /** Recht `inventory.view`: Inhalte (Einzelstücke, Bestände, Lagerorte) lesen und, wo verantwortlich, pflegen. */
  canView: boolean;
  /** Lädt die Bereiche neu (nach Änderungen an Bereichen). */
  reloadAreas: () => Promise<void>;
}

/**
 * Ein Abschnitt des Inventar-Portals (Ticket #86). Spätere Stufen (Entnahme #87, Bücher #88) hängen ihren Abschnitt in
 * `inventorySections.tsx` ein und ändern das Portal nicht.
 */
export interface InventorySection {
  id: string;
  label: string;
  /** Der Abschnitt braucht keinen sichtbaren Bereich und erscheint auch dann, wenn das Konto keinen sieht. */
  standalone?: boolean;
  /** Ohne Angabe sichtbar; sonst entscheidet die Funktion (z. B. nach Recht oder Bereichsart). */
  visible?: (context: InventoryContext) => boolean;
  render: (context: InventoryContext) => ReactNode;
}
