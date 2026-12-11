import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Card, Chip, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { formatDate, formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import LocationSelect from './LocationSelect';
import Pager from './Pager';
import {
  apiQuantity,
  describeInventoryFailure,
  formatQuantity,
  managedAreas,
  MAX_DESCRIPTION_LENGTH,
  MAX_ITEM_NAME_LENGTH,
  MAX_REASON_LENGTH,
  MAX_UNIT_LENGTH,
  optionalTextProblem,
  PER_PAGE,
  quantityProblem,
  requiredTextProblem,
  type InventoryAction,
  type Paged,
  type Stock,
  type StockEntry
} from './inventory';
import type { InventoryContext } from './sections';

type Booking = { kind: 'receipt' | 'correction' | 'discard'; stock: Stock };

const ENTRY_LABEL: Record<StockEntry['kind'], string> = { receipt: 'Zugang', withdrawal: 'Entnahme', correction: 'Korrektur', discard: 'Austragen' };

/**
 * Abschnitt „Bestände“ (Ticket #86, Glossar: Bestand): die Bestände aller sichtbaren Bereiche mit Menge, Einheit und
 * Mindestbestand, Suche und Bereichsfilter. Wer einen Bereich verantwortet, legt dort Bestände an und bucht Zugang, Korrektur
 * (nach dem Zählen) und Austragen einer Menge; jede Buchung steht im Buchungsjournal („Buchungen“), das nie geändert wird. Eine
 * zu große Abbuchung zeigt die aktuelle Menge aus der Antwort der API. Löschen geht nur für Bestände ohne Buchung.
 */
export default function StocksSection({ apiClient, areas }: InventoryContext) {
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Stock | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [journal, setJournal] = useState<Stock | null>(null);
  const [deleting, setDeleting] = useState<Stock | null>(null);

  const fetchStocks = useCallback(async () => {
    const params: Record<string, unknown> = { page, per_page: PER_PAGE };
    if (query !== '') params.q = query;
    if (areaFilter !== '') params.area_id = areaFilter;
    return (await apiClient.get<{ stocks: Stock[] } & Paged>('/api/inventory/stocks', { params })).data;
  }, [apiClient, query, areaFilter, page]);
  const { data, loadError, reload: load, busy, notice, error, run } = useResource<{ stocks: Stock[] } & Paged, InventoryAction>(fetchStocks, describeInventoryFailure);

  const managed = managedAreas(areas);
  const canManageIn = (stock: Stock) => managed.some((a) => a.id === stock.area?.id);

  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  const post = (action: InventoryAction, stock: Stock, path: string, success: string, body?: object) =>
    run(action, async () => {
      await apiClient.post(`/api/inventory/stocks/${stock.id}/${path}`, body);
      return success;
    });

  return (
    <>
      {managed.length > 0 && <StockCreateForm apiClient={apiClient} areas={managed} busy={busy} run={run} />}
      {editing && (
        <StockEditForm
          key={editing.id}
          apiClient={apiClient}
          stock={editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={async (body) => {
            if (await post('update', editing, 'update', `Bestand ${editing.name} gespeichert.`, body)) setEditing(null);
          }}
        />
      )}
      {booking && (
        <StockBookingForm
          key={`${booking.kind}-${booking.stock.id}`}
          booking={booking}
          busy={busy}
          onCancel={() => setBooking(null)}
          onSave={async (path, body, success) => {
            if (await post(booking.kind, booking.stock, path, success, body)) setBooking(null);
          }}
        />
      )}
      {journal && <StockJournal key={journal.id} apiClient={apiClient} stock={journal} onClose={() => setJournal(null)} />}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Bestand ${deleting?.name ?? ''} löschen?`}
        description="Der Bestand wird endgültig gelöscht. Das geht nur, solange nie etwas gebucht wurde; sonst bleibt das Austragen der Menge."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) void post('delete', target, 'delete', `Bestand ${target.name} gelöscht.`);
        }}
        onCancel={() => setDeleting(null)}
      />
      <Card>
        <form aria-label="Bestände suchen" onSubmit={search}>
          <FormField label="Suche" htmlFor="stock-search">
            <TextInput id="stock-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Name oder Beschreibung" />
          </FormField>
          <FormField label="Bereich" htmlFor="stock-area-filter">
            <Select
              id="stock-area-filter"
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
            <Button variant="secondary" onClick={() => void load()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Bestände werden geladen …</p>}
        {!loadError && data !== null && data.stocks.length === 0 && <p>Es gibt keine passenden Bestände.</p>}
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
                  <th scope="col">Lagerort</th>
                  <th scope="col">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {data.stocks.map((stock) => (
                  <tr key={stock.id}>
                    <th scope="row">{stock.name}</th>
                    <td data-label="Menge">
                      {formatQuantity(stock.quantity)} {stock.unit}
                      {stock.below_minimum && (
                        <>
                          {' '}
                          <Chip variant="neutral">Unter Mindestbestand</Chip>
                        </>
                      )}
                    </td>
                    <td data-label="Mindestbestand">{stock.minimum === null ? '–' : `${formatQuantity(stock.minimum)} ${stock.unit}`}</td>
                    <td data-label="Bereich">{stock.area?.name ?? ''}</td>
                    <td data-label="Lagerort">{stock.location?.name ?? '–'}</td>
                    <td data-label="Aktionen">
                      <Button variant="secondary" aria-label={`Buchungen: ${stock.name}`} onClick={() => setJournal(stock)}>Buchungen</Button>{' '}
                      {canManageIn(stock) && (
                        <>
                          <Button variant="secondary" disabled={busy} aria-label={`Zugang: ${stock.name}`} onClick={() => setBooking({ kind: 'receipt', stock })}>Zugang</Button>{' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Korrigieren: ${stock.name}`} onClick={() => setBooking({ kind: 'correction', stock })}>Korrigieren</Button>{' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Austragen: ${stock.name}`} onClick={() => setBooking({ kind: 'discard', stock })}>Austragen</Button>{' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Bearbeiten: ${stock.name}`} onClick={() => setEditing(stock)}>Bearbeiten</Button>{' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${stock.name}`} onClick={() => setDeleting(stock)}>Löschen</Button>
                        </>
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

type Run = (action: InventoryAction, write: () => Promise<string>) => Promise<boolean>;

function StockCreateForm({ apiClient, areas, busy, run }: { apiClient: AxiosInstance; areas: InventoryContext['areas']; busy: boolean; run: Run }) {
  const [areaId, setAreaId] = useState(areas[0]?.id ?? '');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [minimum, setMinimum] = useState('');
  const [locationId, setLocationId] = useState('');

  const problem =
    requiredTextProblem(name, 'eine Bezeichnung', MAX_ITEM_NAME_LENGTH) ??
    requiredTextProblem(unit, 'eine Einheit', MAX_UNIT_LENGTH) ??
    (minimum.trim() === '' ? undefined : quantityProblem(minimum));
  const hint = name !== '' || unit !== '' || minimum !== '' ? problem : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) return;
    const ok = await run('create', async () => {
      await apiClient.post('/api/inventory/stocks', {
        area_id: areaId,
        name: name.trim(),
        unit: unit.trim(),
        minimum: minimum.trim() === '' ? null : apiQuantity(minimum),
        location_id: locationId === '' ? null : locationId
      });
      return `Bestand ${name.trim()} angelegt. Die erste Menge buchen Sie als Zugang.`;
    });
    if (ok) {
      setName('');
      setUnit('');
      setMinimum('');
      setLocationId('');
    }
  };

  return (
    <Card>
      <form aria-label="Bestand anlegen" onSubmit={(event) => void submit(event)}>
        <h2>Bestand anlegen</h2>
        <FormField label="Bereich" htmlFor="stock-create-area">
          <Select id="stock-create-area" value={areaId} onChange={(e) => setAreaId(e.target.value)} options={areas.map((a) => ({ value: a.id, label: a.name }))} />
        </FormField>
        <FormField label="Bezeichnung" htmlFor="stock-create-name">
          <TextInput id="stock-create-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Calciumchlorid" />
        </FormField>
        <FormField label="Einheit" htmlFor="stock-create-unit">
          <TextInput id="stock-create-unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="z. B. g, ml, Beutel" />
        </FormField>
        <FormField label="Mindestbestand (optional)" htmlFor="stock-create-minimum">
          <TextInput id="stock-create-minimum" inputMode="decimal" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
        </FormField>
        <LocationSelect apiClient={apiClient} areaId={areaId} value={locationId} onChange={setLocationId} id="stock-create-location" />
        <p>Ein neuer Bestand beginnt bei 0. Zugänge, Korrekturen und das Austragen einer Menge werden im Buchungsjournal festgehalten.</p>
        <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
      </form>
    </Card>
  );
}

function StockEditForm({ apiClient, stock, busy, onSave, onCancel }: { apiClient: AxiosInstance; stock: Stock; busy: boolean; onSave: (body: object) => void; onCancel: () => void }) {
  const [name, setName] = useState(stock.name);
  const [unit, setUnit] = useState(stock.unit);
  const [minimum, setMinimum] = useState(stock.minimum === null ? '' : formatQuantity(stock.minimum));
  const [description, setDescription] = useState(stock.description ?? '');
  const [locationId, setLocationId] = useState(stock.location?.id ?? '');
  const problem =
    requiredTextProblem(name, 'eine Bezeichnung', MAX_ITEM_NAME_LENGTH) ??
    requiredTextProblem(unit, 'eine Einheit', MAX_UNIT_LENGTH) ??
    optionalTextProblem(description, 'Die Beschreibung', MAX_DESCRIPTION_LENGTH) ??
    (minimum.trim() === '' ? undefined : quantityProblem(minimum));

  return (
    <Card>
      <form
        aria-label="Bestand bearbeiten"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) {
            onSave({
              name: name.trim(),
              unit: unit.trim(),
              minimum: minimum.trim() === '' ? null : apiQuantity(minimum),
              description: description.trim() === '' ? null : description.trim(),
              location_id: locationId === '' ? null : locationId
            });
          }
        }}
      >
        <h2>Bestand {stock.name} bearbeiten</h2>
        <FormField label="Bezeichnung" htmlFor="stock-edit-name">
          <TextInput id="stock-edit-name" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Einheit" htmlFor="stock-edit-unit">
          <TextInput id="stock-edit-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
        </FormField>
        <p>Die Einheit lässt sich nur ändern, solange noch nie gebucht wurde.</p>
        <FormField label="Mindestbestand (optional)" htmlFor="stock-edit-minimum">
          <TextInput id="stock-edit-minimum" inputMode="decimal" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
        </FormField>
        <FormField label="Beschreibung (optional)" htmlFor="stock-edit-description">
          <TextInput id="stock-edit-description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <LocationSelect apiClient={apiClient} areaId={stock.area?.id ?? ''} value={locationId} onChange={setLocationId} id="stock-edit-location" />
        <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Speichern</Button>{' '}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
      </form>
    </Card>
  );
}

const BOOKING_TEXT: Record<Booking['kind'], { title: string; quantity: string; submit: string; path: string; allowZero: boolean }> = {
  receipt: { title: 'Zugang buchen', quantity: 'Zugegangene Menge', submit: 'Zugang buchen', path: 'receipt', allowZero: false },
  correction: { title: 'Nach dem Zählen korrigieren', quantity: 'Gezählte Menge', submit: 'Korrektur buchen', path: 'correction', allowZero: true },
  discard: { title: 'Menge austragen', quantity: 'Auszutragende Menge', submit: 'Austragen', path: 'discard', allowZero: false }
};

function StockBookingForm({ booking, busy, onSave, onCancel }: { booking: Booking; busy: boolean; onSave: (path: string, body: object, success: string) => void; onCancel: () => void }) {
  const text = BOOKING_TEXT[booking.kind];
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [day, setDay] = useState('');
  const reasonRequired = booking.kind === 'discard';
  const problem =
    quantityProblem(quantity, { allowZero: text.allowZero }) ??
    (reasonRequired ? requiredTextProblem(reason, 'einen Grund', MAX_REASON_LENGTH) : optionalTextProblem(reason, 'Der Grund', MAX_REASON_LENGTH));

  return (
    <Card>
      <form
        aria-label={text.title}
        onSubmit={(event) => {
          event.preventDefault();
          if (problem !== undefined) return;
          const body: Record<string, string> = { quantity: apiQuantity(quantity) };
          if (reason.trim() !== '') body.reason = reason.trim();
          if (booking.kind === 'discard' && day !== '') body.day = day;
          onSave(text.path, body, `${text.submit}: ${booking.stock.name}, ${formatQuantity(apiQuantity(quantity))} ${booking.stock.unit}.`);
        }}
      >
        <h2>
          {text.title}: {booking.stock.name}
        </h2>
        <p>
          Aktuell: {formatQuantity(booking.stock.quantity)} {booking.stock.unit}
        </p>
        <FormField label={`${text.quantity} (${booking.stock.unit})`} htmlFor="stock-booking-quantity">
          <TextInput id="stock-booking-quantity" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </FormField>
        <FormField label={reasonRequired ? 'Grund' : 'Grund (optional)'} htmlFor="stock-booking-reason">
          <TextInput id="stock-booking-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
        {booking.kind === 'discard' && (
          <FormField label="Datum (leer = heute)" htmlFor="stock-booking-day">
            <TextInput id="stock-booking-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </FormField>
        )}
        <p aria-live="polite">{quantity !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>{text.submit}</Button>{' '}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
      </form>
    </Card>
  );
}

/** Das Buchungsjournal eines Bestands: die neueste Buchung zuerst, mit Menge, Stand danach, Tag, Grund und Konto. Nur lesend. */
function StockJournal({ apiClient, stock, onClose }: { apiClient: AxiosInstance; stock: Stock; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const fetchEntries = useCallback(async () => (await apiClient.get<{ entries: StockEntry[] } & Paged>(`/api/inventory/stocks/${stock.id}/entries`, { params: { page, per_page: PER_PAGE } })).data, [apiClient, stock.id, page]);
  const { data, loadError, reload } = useResource<{ entries: StockEntry[] } & Paged>(fetchEntries);
  useEffect(() => setPage(1), [stock.id]);

  return (
    <Card>
      <h2>Buchungen: {stock.name}</h2>
      {loadError && (
        <>
          <p role="alert">Die Buchungen konnten nicht geladen werden.</p>
          <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
        </>
      )}
      {!loadError && data === null && <p>Buchungen werden geladen …</p>}
      {!loadError && data !== null && data.entries.length === 0 && <p>Es wurde noch nichts gebucht.</p>}
      {!loadError && data !== null && data.entries.length > 0 && (
        <>
          <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Buchungen" onPage={setPage} />
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Art</th>
                <th scope="col">Menge</th>
                <th scope="col">Stand danach</th>
                <th scope="col">Tag</th>
                <th scope="col">Grund</th>
                <th scope="col">Konto</th>
                <th scope="col">Zeitpunkt</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry) => (
                <tr key={entry.id}>
                  <th scope="row">{ENTRY_LABEL[entry.kind]}</th>
                  <td data-label="Menge">{Number(entry.quantity) > 0 ? '+' : ''}{formatQuantity(entry.quantity)} {stock.unit}</td>
                  <td data-label="Stand danach">{formatQuantity(entry.resulting_quantity)} {stock.unit}</td>
                  <td data-label="Tag">{formatDay(entry.day)}</td>
                  <td data-label="Grund">{entry.reason ?? '–'}</td>
                  <td data-label="Konto">{entry.account?.login_name ?? '–'}</td>
                  <td data-label="Zeitpunkt">{formatDate(entry.recorded_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <Button variant="secondary" onClick={onClose}>Schließen</Button>
    </Card>
  );
}
