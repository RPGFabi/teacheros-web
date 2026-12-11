import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, Chip, FormField, Select, TextInput } from '@hoelzle/react-ui';
import { useResource } from '../shared/useResource';
import Pager from './Pager';
import { formatQuantity, PER_PAGE, type Paged, type Stock } from './inventory';
import type { InventoryContext } from './sections';
import WithdrawForm from './WithdrawForm';

/**
 * Bestände zum Entnehmen (Ticket #87): Suche und Bereichsfilter, je Zeile die Entnahme, wo das Konto im Bereich entnehmen darf
 * (`access.withdraw`). Mit `belowMinimumOnly` nur die Bestände unter ihrem Mindestbestand (die Liste zum Nachbestellen). Dieselbe
 * Entnahme wie nach dem Scan eines QR-Codes, nur über die Suche.
 */
export default function StockWithdrawList({ apiClient, areas, belowMinimumOnly, emptyText }: Pick<InventoryContext, 'apiClient' | 'areas'> & { belowMinimumOnly: boolean; emptyText: string }) {
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [page, setPage] = useState(1);
  const [withdrawing, setWithdrawing] = useState<Stock | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchStocks = useCallback(async () => {
    const params: Record<string, unknown> = { page, per_page: PER_PAGE };
    if (query !== '') params.q = query;
    if (areaFilter !== '') params.area_id = areaFilter;
    if (belowMinimumOnly) params.below_minimum = '1';
    return (await apiClient.get<{ stocks: Stock[] } & Paged>('/api/inventory/stocks', { params })).data;
  }, [apiClient, query, areaFilter, page, belowMinimumOnly]);
  const { data, loadError, reload } = useResource<{ stocks: Stock[] } & Paged>(fetchStocks);

  const canWithdrawFrom = (stock: Stock) => areas.some((a) => a.id === stock.area?.id && a.access.withdraw);
  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  return (
    <>
      {withdrawing && (
        <WithdrawForm
          key={withdrawing.id}
          apiClient={apiClient}
          stock={withdrawing}
          onCancel={() => setWithdrawing(null)}
          onWithdrawn={(_, message) => {
            setWithdrawing(null);
            setNotice(message);
            void reload();
          }}
        />
      )}
      {notice && <p role="status">{notice}</p>}
      <Card>
        <form aria-label="Bestände suchen" onSubmit={search}>
          <FormField label="Suche" htmlFor="withdraw-search">
            <TextInput id="withdraw-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Name oder Beschreibung" />
          </FormField>
          <FormField label="Bereich" htmlFor="withdraw-area-filter">
            <Select
              id="withdraw-area-filter"
              value={areaFilter}
              onChange={(e) => {
                setPage(1);
                setAreaFilter(e.target.value);
              }}
              options={[{ value: '', label: 'Alle Bereiche' }, ...areas.map((a) => ({ value: a.id, label: a.name }))]}
            />
          </FormField>
          <Button type="submit">Suchen</Button>
        </form>
        {loadError && (
          <>
            <p role="alert">Die Bestände konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Bestände werden geladen …</p>}
        {!loadError && data !== null && data.stocks.length === 0 && <p>{emptyText}</p>}
        {!loadError && data !== null && data.stocks.length > 0 && (
          <>
            <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Bestände" onPage={setPage} />
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Bezeichnung</th>
                  <th scope="col">Menge</th>
                  <th scope="col">Mindestbestand</th>
                  <th scope="col">Bereich</th>
                  <th scope="col">Entnahme</th>
                </tr>
              </thead>
              <tbody>
                {data.stocks.map((stock) => (
                  <tr key={stock.id}>
                    <th scope="row">{stock.name}</th>
                    <td data-label="Menge">
                      {formatQuantity(stock.quantity)} {stock.unit}
                      {stock.below_minimum && !belowMinimumOnly && (
                        <>
                          {' '}
                          <Chip variant="neutral">Unter Mindestbestand</Chip>
                        </>
                      )}
                    </td>
                    <td data-label="Mindestbestand">{stock.minimum === null ? '–' : `${formatQuantity(stock.minimum)} ${stock.unit}`}</td>
                    <td data-label="Bereich">{stock.area?.name ?? ''}</td>
                    <td data-label="Entnahme">
                      {canWithdrawFrom(stock) ? (
                        <Button variant="secondary" aria-label={`Entnehmen: ${stock.name}`} onClick={() => { setNotice(null); setWithdrawing(stock); }}>Entnehmen</Button>
                      ) : (
                        <small>Keine Entnahme erlaubt</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Card>
    </>
  );
}
