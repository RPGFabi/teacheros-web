import AreasSection from './AreasSection';
import ItemsSection from './ItemsSection';
import LocationsSection from './LocationsSection';
import StocksSection from './StocksSection';
import type { InventorySection } from './sections';

/**
 * Die Abschnitte des Inventar-Portals in Anzeigereihenfolge (Ticket #86). Spätere Stufen hängen ihren Abschnitt an der
 * vorgesehenen Stelle ein, je eine eigene Zeile (zwischen den Platzhaltern, damit parallele Änderungen sich nicht berühren);
 * `InventoryPage` bleibt unverändert.
 */
export const inventorySections: InventorySection[] = [
  { id: 'items', label: 'Einzelstücke', visible: (c) => c.canView, render: (c) => <ItemsSection {...c} /> },
  { id: 'stocks', label: 'Bestände', visible: (c) => c.canView, render: (c) => <StocksSection {...c} /> },
  { id: 'locations', label: 'Lagerorte', visible: (c) => c.canView, render: (c) => <LocationsSection {...c} /> },
  { id: 'areas', label: 'Inventarbereiche', render: (c) => <AreasSection {...c} /> }
  // --- Stufe 2 (Ticket #87): Entnahme, Mindestbestand, Schäden. Hier einhängen.

  // --- Stufe 3 (Ticket #88): Buchtitel, Exemplare, Etiketten. Hier einhängen.

];
