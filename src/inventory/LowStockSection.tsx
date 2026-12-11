import StockWithdrawList from './StockWithdrawList';
import type { InventoryContext } from './sections';

/** Abschnitt „Mindestbestand“ (Ticket #87, Glossar: Bestand): die Bestände, die unter ihrem Mindestbestand liegen. */
export default function LowStockSection({ apiClient, areas }: InventoryContext) {
  return <StockWithdrawList apiClient={apiClient} areas={areas} belowMinimumOnly emptyText="Kein Bestand liegt unter seinem Mindestbestand." />;
}
