import AreasSection from './AreasSection';
import BooksSection, { booksArea } from './BooksSection';
import ItemsSection from './ItemsSection';
import LocationsSection from './LocationsSection';
import StocksSection from './StocksSection';
import type { InventoryContext, InventorySection } from './sections';

/** Inhalte liest, wer `inventory.view` oder `inventory.manage` hat (die Verwaltung sieht alle Bereiche, pflegt aber nur eigene). */
const canRead = (c: InventoryContext): boolean => c.canView || c.canManage;

/**
 * Die Abschnitte des Inventar-Portals in Anzeigereihenfolge (Ticket #86). Spätere Stufen hängen ihren Abschnitt an der
 * vorgesehenen Stelle ein, je eine eigene Zeile (zwischen den Platzhaltern, damit parallele Änderungen sich nicht berühren);
 * `InventoryPage` bleibt unverändert.
 */
export const inventorySections: InventorySection[] = [
  { id: 'items', label: 'Einzelstücke', visible: canRead, render: (c) => <ItemsSection {...c} /> },
  { id: 'stocks', label: 'Bestände', visible: canRead, render: (c) => <StocksSection {...c} /> },
  { id: 'locations', label: 'Lagerorte', visible: canRead, render: (c) => <LocationsSection {...c} /> },
  { id: 'areas', label: 'Inventarbereiche', render: (c) => <AreasSection {...c} /> },
  // --- Stufe 2 (Ticket #87): Entnahme, Mindestbestand, Schäden. Hier einhängen.

  // --- Stufe 3 (Ticket #88): Buchtitel, Exemplare, Etiketten. Hier einhängen.
  { id: 'books', label: 'Bücher', visible: (c) => canRead(c) && booksArea(c.areas) !== undefined, render: (c) => <BooksSection {...c} /> },

];
