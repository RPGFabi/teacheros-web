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
 * Inventar und Einkauf sind ein gemeinsames Modul `inventory` (Source of Truth 17.19, Ticket 121). Die Abschnitte des Portals
 * gehören zu einer dieser Gruppen; die Navigation zeigt sie in dieser Reihenfolge, Gruppen ohne sichtbaren Abschnitt entfallen.
 */
export const sectionGroups = [
  { id: 'inventory', label: 'Inventar' },
  { id: 'purchasing', label: 'Einkauf' }
] as const;

export type SectionGroupId = (typeof sectionGroups)[number]['id'];

/**
 * Ein Abschnitt des Portals Inventar und Einkauf (Tickets 86 und 121). Die Abschnitte stehen in `inventorySections.tsx`; ein neuer
 * Abschnitt ändert das Portal (`InventoryPage`) nicht.
 */
export interface InventorySection {
  id: string;
  label: string;
  /** Teil des Moduls, zu dem der Abschnitt gehört: Inventar oder Einkauf. */
  group: SectionGroupId;
  /** Der Abschnitt braucht keinen sichtbaren Bereich und erscheint auch dann, wenn das Konto keinen sieht. */
  standalone?: boolean;
  /** Ohne Angabe sichtbar; sonst entscheidet die Funktion (z. B. nach Recht oder Bereichsart). */
  visible?: (context: InventoryContext) => boolean;
  render: (context: InventoryContext) => ReactNode;
}

/** Die Abschnitte nach Gruppen, in der Reihenfolge von {@link sectionGroups}; leere Gruppen entfallen, die Reihenfolge je Gruppe bleibt. */
export function groupSections(sections: InventorySection[]): { id: SectionGroupId; label: string; sections: InventorySection[] }[] {
  return sectionGroups
    .map((g) => ({ id: g.id, label: g.label, sections: sections.filter((s) => s.group === g.id) }))
    .filter((g) => g.sections.length > 0);
}
