import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, Chip, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import ItemDetail from './ItemDetail';
import LocationSelect from './LocationSelect';
import Pager from './Pager';
import {
  describeInventoryFailure,
  managedAreas,
  MAX_DESCRIPTION_LENGTH,
  MAX_ITEM_NAME_LENGTH,
  MAX_REASON_LENGTH,
  optionalTextProblem,
  PER_PAGE,
  requiredTextProblem,
  type InventoryAction,
  type Item,
  type Paged
} from './inventory';
import type { InventoryContext } from './sections';

type StatusFilter = 'present' | 'discarded' | 'all';

/**
 * Abschnitt „Einzelstücke“ (Ticket #86, Glossar: Einzelstück, Austragen): die Einzelstücke aller sichtbaren Bereiche mit Nummer,
 * Suche (Name, Nummer, Beschreibung), Bereichsfilter und Status (vorhanden, ausgetragen, alle). Wer einen Bereich verantwortet,
 * legt dort Einzelstücke an (die Nummer vergibt die API), bearbeitet, trägt aus (mit Datum und Grund), holt zurück und löscht,
 * solange es nie benutzt wurde. Die Verantwortung steht je Bereich in `access.manage_content`; entschieden wird sie in der API.
 */
export default function ItemsSection({ apiClient, areas }: InventoryContext) {
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [status, setStatus] = useState<StatusFilter>('present');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Item | null>(null);
  const [discarding, setDiscarding] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const fetchItems = useCallback(async () => {
    const params: Record<string, unknown> = { status, page, per_page: PER_PAGE };
    if (query !== '') params.q = query;
    if (areaFilter !== '') params.area_id = areaFilter;
    return (await apiClient.get<{ items: Item[] } & Paged>('/api/inventory/items', { params })).data;
  }, [apiClient, query, areaFilter, status, page]);
  const { data, loadError, reload: load, busy, notice, error, run } = useResource<{ items: Item[] } & Paged, InventoryAction>(fetchItems, describeInventoryFailure);

  const managed = managedAreas(areas);
  // In der Bücherverwaltung entstehen Einzelstücke als Exemplare eines Buchtitels (Ticket #88, Abschnitt „Bücher“).
  const creatable = managed.filter((a) => a.kind !== 'books');
  const canManageIn = (item: Item) => managed.some((a) => a.id === item.area?.id);

  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  const act = (action: InventoryAction, item: Item, path: string, success: string, body?: object) =>
    run(action, async () => {
      await apiClient.post(`/api/inventory/items/${item.id}/${path}`, body);
      return success;
    });

  return (
    <>
      {creatable.length > 0 && <ItemCreateForm apiClient={apiClient} areas={creatable} busy={busy} run={run} />}
      {editing && !discarding && (
        <ItemEditForm
          key={editing.id}
          apiClient={apiClient}
          item={editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={async (body) => {
            if (await act('update', editing, 'update', `Einzelstück ${editing.number} gespeichert.`, body)) setEditing(null);
          }}
        />
      )}
      {discarding && (
        <ItemDiscardForm
          key={discarding.id}
          item={discarding}
          busy={busy}
          onCancel={() => setDiscarding(null)}
          onSave={async (body) => {
            if (await act('discard', discarding, 'discard', `Einzelstück ${discarding.number} ausgetragen.`, body)) setDiscarding(null);
          }}
        />
      )}
      {detailId && <ItemDetail key={detailId} apiClient={apiClient} areas={areas} itemId={detailId} onClose={() => setDetailId(null)} />}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Einzelstück ${deleting?.number ?? ''} löschen?`}
        description={`„${deleting?.name ?? ''}“ wird endgültig gelöscht. Seine Nummer wird nie wieder vergeben. Wurde es schon benutzt, lässt es sich nur austragen.`}
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) void act('delete', target, 'delete', `Einzelstück ${target.number} gelöscht.`);
        }}
        onCancel={() => setDeleting(null)}
      />
      <Card>
        <form aria-label="Einzelstücke suchen" onSubmit={search}>
          <FormField label="Suche" htmlFor="item-search">
            <TextInput id="item-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Name, Nummer oder Beschreibung" />
          </FormField>
          <FormField label="Bereich" htmlFor="item-area-filter">
            <Select
              id="item-area-filter"
              value={areaFilter}
              onChange={(e) => {
                setPage(1);
                setAreaFilter(e.target.value);
              }}
              options={[{ value: '', label: 'Alle Bereiche' }, ...areas.map((a) => ({ value: a.id, label: a.name }))]}
            />
          </FormField>
          <FormField label="Status" htmlFor="item-status-filter">
            <Select
              id="item-status-filter"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value as StatusFilter);
              }}
              options={[
                { value: 'present', label: 'Vorhanden' },
                { value: 'discarded', label: 'Ausgetragen' },
                { value: 'all', label: 'Alle' }
              ]}
            />
          </FormField>
          <Button type="submit">Suchen</Button>
        </form>
        {loadError && (
          <>
            <p role="alert">Die Einzelstücke konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void load()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Einzelstücke werden geladen …</p>}
        {!loadError && data !== null && data.items.length === 0 && <p>Es gibt keine passenden Einzelstücke.</p>}
        {!loadError && data !== null && data.items.length > 0 && (
          <>
            <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Einzelstücke" onPage={setPage} />
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Nummer</th>
                  <th scope="col">Bezeichnung</th>
                  <th scope="col">Bereich</th>
                  <th scope="col">Lagerort</th>
                  <th scope="col">Status</th>
                  <th scope="col">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.number}</th>
                    <td data-label="Bezeichnung">
                      {item.name}
                      {item.description && <small> – {item.description}</small>}
                    </td>
                    <td data-label="Bereich">{item.area?.name ?? ''}</td>
                    <td data-label="Lagerort">{item.location?.name ?? '–'}</td>
                    <td data-label="Status">
                      {item.status === 'discarded' ? (
                        <>
                          <Chip variant="neutral">Ausgetragen</Chip>{' '}
                          <small>
                            am {formatDay(item.discarded_on ?? '')}: {item.discard_reason}
                          </small>
                        </>
                      ) : (
                        'Vorhanden'
                      )}
                    </td>
                    <td data-label="Aktionen">
                      <Button variant="secondary" aria-label={`Details: ${item.number}`} onClick={() => setDetailId(item.id)}>Details</Button>{' '}
                      {canManageIn(item) &&
                        (item.status === 'discarded' ? (
                          <Button variant="secondary" disabled={busy} aria-label={`Zurückholen: ${item.number}`} onClick={() => void act('restore', item, 'restore', `Einzelstück ${item.number} zurückgeholt.`)}>
                            Zurückholen
                          </Button>
                        ) : (
                          <>
                            <Button variant="secondary" disabled={busy} aria-label={`Bearbeiten: ${item.number}`} onClick={() => { setDiscarding(null); setEditing(item); }}>Bearbeiten</Button>{' '}
                            <Button variant="secondary" disabled={busy} aria-label={`Austragen: ${item.number}`} onClick={() => { setEditing(null); setDiscarding(item); }}>Austragen</Button>{' '}
                          </>
                        ))}
                      {canManageIn(item) && (
                        <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${item.number}`} onClick={() => setDeleting(item)}>Löschen</Button>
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

function ItemCreateForm({ apiClient, areas, busy, run }: { apiClient: InventoryContext['apiClient']; areas: InventoryContext['areas']; busy: boolean; run: Run }) {
  const [areaId, setAreaId] = useState(areas[0]?.id ?? '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [locationId, setLocationId] = useState('');

  const problem = requiredTextProblem(name, 'eine Bezeichnung', MAX_ITEM_NAME_LENGTH) ?? optionalTextProblem(description, 'Die Beschreibung', MAX_DESCRIPTION_LENGTH);
  const hint = name !== '' || description !== '' ? problem : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) return;
    const ok = await run('create', async () => {
      const { data } = await apiClient.post<{ item: Item }>('/api/inventory/items', {
        area_id: areaId,
        name: name.trim(),
        description: description.trim() === '' ? null : description.trim(),
        location_id: locationId === '' ? null : locationId
      });
      return `Einzelstück angelegt, Nummer ${data.item.number}.`;
    });
    if (ok) {
      setName('');
      setDescription('');
      setLocationId('');
    }
  };

  return (
    <Card>
      <form aria-label="Einzelstück anlegen" onSubmit={(event) => void submit(event)}>
        <h2>Einzelstück anlegen</h2>
        <FormField label="Bereich" htmlFor="item-create-area">
          <Select id="item-create-area" value={areaId} onChange={(e) => setAreaId(e.target.value)} options={areas.map((a) => ({ value: a.id, label: a.name }))} />
        </FormField>
        <FormField label="Bezeichnung" htmlFor="item-create-name">
          <TextInput id="item-create-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Mikroskop" />
        </FormField>
        <FormField label="Beschreibung (optional)" htmlFor="item-create-description">
          <TextInput id="item-create-description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <LocationSelect apiClient={apiClient} areaId={areaId} value={locationId} onChange={setLocationId} id="item-create-location" />
        <p>Die Nummer vergibt das Inventar aus der gemeinsamen Nummernreihe; sie wird nie ein zweites Mal vergeben.</p>
        <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
      </form>
    </Card>
  );
}

function ItemEditForm({ apiClient, item, busy, onSave, onCancel }: { apiClient: InventoryContext['apiClient']; item: Item; busy: boolean; onSave: (body: object) => void; onCancel: () => void }) {
  const [name, setName] = useState(item.name);
  const [description, setDescription] = useState(item.description ?? '');
  const [locationId, setLocationId] = useState(item.location?.id ?? '');
  const problem = requiredTextProblem(name, 'eine Bezeichnung', MAX_ITEM_NAME_LENGTH) ?? optionalTextProblem(description, 'Die Beschreibung', MAX_DESCRIPTION_LENGTH);

  return (
    <Card>
      <form
        aria-label="Einzelstück bearbeiten"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) onSave({ name: name.trim(), description: description.trim() === '' ? null : description.trim(), location_id: locationId === '' ? null : locationId });
        }}
      >
        <h2>Einzelstück {item.number} bearbeiten</h2>
        <FormField label="Bezeichnung" htmlFor="item-edit-name">
          <TextInput id="item-edit-name" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Beschreibung (optional)" htmlFor="item-edit-description">
          <TextInput id="item-edit-description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <LocationSelect apiClient={apiClient} areaId={item.area?.id ?? ''} value={locationId} onChange={setLocationId} id="item-edit-location" />
        <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Speichern</Button>{' '}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
      </form>
    </Card>
  );
}

function ItemDiscardForm({ item, busy, onSave, onCancel }: { item: Item; busy: boolean; onSave: (body: object) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [day, setDay] = useState('');
  const problem = requiredTextProblem(reason, 'einen Grund', MAX_REASON_LENGTH);

  return (
    <Card>
      <form
        aria-label="Einzelstück austragen"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) onSave(day === '' ? { reason: reason.trim() } : { reason: reason.trim(), day });
        }}
      >
        <h2>Einzelstück {item.number} austragen</h2>
        <p>Ausgetragen bleibt es mit seiner Historie auffindbar und lässt sich zurückholen, wenn es wieder auftaucht.</p>
        <FormField label="Grund" htmlFor="item-discard-reason">
          <TextInput id="item-discard-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="z. B. defekt, verloren, abgegeben" />
        </FormField>
        <FormField label="Datum (leer = heute)" htmlFor="item-discard-day">
          <TextInput id="item-discard-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </FormField>
        <p aria-live="polite">{reason !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Austragen</Button>{' '}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
      </form>
    </Card>
  );
}
