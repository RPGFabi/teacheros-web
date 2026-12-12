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
 * Die Abschnitte des Portals Inventar und Einkauf in Anzeigereihenfolge (Tickets 86 und 121). Jeder Abschnitt ist eine eigene Zeile mit
 * seiner Gruppe (`inventory` oder `purchasing`), nach Stufen
 * gruppiert; ein neuer Abschnitt kommt als Zeile dazu, `InventoryPage` bleibt unverändert.
 */
export const inventorySections: InventorySection[] = [
  { id: 'items', group: 'inventory', label: 'Einzelstücke', visible: canRead, render: (c) => <ItemsSection {...c} /> },
  { id: 'stocks', group: 'inventory', label: 'Bestände', visible: canRead, render: (c) => <StocksSection {...c} /> },
  { id: 'locations', group: 'inventory', label: 'Lagerorte', visible: canRead, render: (c) => <LocationsSection {...c} /> },
  { id: 'areas', group: 'inventory', label: 'Inventarbereiche', render: (c) => <AreasSection {...c} /> },
  // --- Stufe 2 (Ticket #87): Entnahme, Mindestbestand, Schäden.
  { id: 'withdrawal', group: 'inventory', label: 'Entnahme', visible: canRead, render: (c) => <WithdrawalSection {...c} /> },
  { id: 'low-stock', group: 'inventory', label: 'Mindestbestand', visible: canRead, render: (c) => <LowStockSection {...c} /> },
  { id: 'damages', group: 'inventory', label: 'Schäden', visible: canRead, render: (c) => <DamagesSection {...c} /> },
  { id: 'qr', group: 'inventory', label: 'QR-Codes', visible: canRead, render: (c) => <QrSection {...c} /> },
  // --- Stufe 3 (Ticket #88): Buchtitel, Exemplare, Etiketten.
  { id: 'books', group: 'inventory', label: 'Bücher', visible: (c) => canRead(c) && booksArea(c.areas) !== undefined, render: (c) => <BooksSection {...c} /> },
  // --- Stufe 4 (Ticket #89): Buchausgabe und Rückgabe per Scan, offene Bücher.
  { id: 'loan-issue', group: 'inventory', label: 'Ausgabe', visible: canIssue, render: (c) => <LoanIssueSection apiClient={c.apiClient} /> },
  { id: 'loan-return', group: 'inventory', label: 'Rückgabe', visible: canIssue, render: (c) => <LoanReturnSection apiClient={c.apiClient} /> },
  { id: 'open-loans', group: 'inventory', label: 'Offene Bücher', standalone: true, visible: (c) => canRead(c) && c.hasOpenBooks, render: (c) => <OpenLoansSection apiClient={c.apiClient} canManage={canIssue(c)} /> },
];
