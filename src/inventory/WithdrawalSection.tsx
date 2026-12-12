import StockWithdrawList from './StockWithdrawList';
import type { InventoryContext } from './sections';

/** Abschnitt „Entnahme“ (Ticket #87): Bestände suchen und daraus entnehmen, ohne QR-Code. */
export default function WithdrawalSection({ apiClient, areas }: InventoryContext) {
  return <StockWithdrawList apiClient={apiClient} areas={areas} belowMinimumOnly={false} emptyText="Es gibt keine passenden Bestände." />;
}
