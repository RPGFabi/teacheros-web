import AreasSection from './AreasSection';
import BooksSection, { booksArea } from './BooksSection';
import DamagesSection from './DamagesSection';
import ItemsSection from './ItemsSection';
import LoanIssueSection from './LoanIssueSection';
import LoanReturnSection from './LoanReturnSection';
import OpenLoansSection from './OpenLoansSection';
import LowStockSection from './LowStockSection';
import LocationsSection from './LocationsSection';
import QrSection from './QrSection';
import StocksSection from './StocksSection';
import WithdrawalSection from './WithdrawalSection';
import type { InventoryContext, InventorySection } from './sections';

/** Inhalte liest, wer `inventory.view` oder `inventory.manage` hat (die Verwaltung sieht alle Bereiche, pflegt aber nur eigene). */
const canRead = (c: InventoryContext): boolean => c.canView || c.canManage;

/** Ausgeben und Zurücknehmen dürfen nur die Verantwortlichen der Bücherverwaltung (die API prüft es erneut). */
const canIssue = (c: InventoryContext): boolean => canRead(c) && booksArea(c.areas)?.access.manage_content === true;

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
  { id: 'withdrawal', label: 'Entnahme', visible: canRead, render: (c) => <WithdrawalSection {...c} /> },
  { id: 'low-stock', label: 'Mindestbestand', visible: canRead, render: (c) => <LowStockSection {...c} /> },
  { id: 'damages', label: 'Schäden', visible: canRead, render: (c) => <DamagesSection {...c} /> },
  { id: 'qr', label: 'QR-Codes', visible: canRead, render: (c) => <QrSection {...c} /> },

  // --- Stufe 3 (Ticket #88): Buchtitel, Exemplare, Etiketten. Hier einhängen.
  { id: 'books', label: 'Bücher', visible: (c) => canRead(c) && booksArea(c.areas) !== undefined, render: (c) => <BooksSection {...c} /> },
  // --- Stufe 4 (Ticket #89): Buchausgabe und Rückgabe per Scan, offene Bücher.
  { id: 'loan-issue', label: 'Ausgabe', visible: canIssue, render: (c) => <LoanIssueSection apiClient={c.apiClient} /> },
  { id: 'loan-return', label: 'Rückgabe', visible: canIssue, render: (c) => <LoanReturnSection apiClient={c.apiClient} /> },
  { id: 'open-loans', label: 'Offene Bücher', standalone: true, visible: (c) => canRead(c) && c.hasOpenBooks, render: (c) => <OpenLoansSection apiClient={c.apiClient} canManage={canIssue(c)} /> },

];
