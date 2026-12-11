import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import { useResource } from '../shared/useResource';
import DamageReportForm from './DamageReportForm';
import DamageTable from './DamageTable';
import ItemDetail from './ItemDetail';
import ItemPicker from './ItemPicker';
import Pager from './Pager';
import { managedAreas, PER_PAGE, type Item, type Paged } from './inventory';
import type { InventoryContext } from './sections';
import { describeStage2Failure, type Damage, type Stage2Action } from './stage2';

type StatusFilter = 'open' | 'repaired' | 'all';

/**
 * Abschnitt „Schäden“ (Ticket #87, Glossar: Mängelmeldung): die Schäden an Einzelstücken aller sichtbaren Bereiche, standardmäßig
 * die offenen (die Liste der Verantwortlichen), mit Suche, Status- und Bereichsfilter. Verantwortliche markieren einen Schaden als
 * repariert; er bleibt dokumentiert. Jedes Konto, das den Bereich sieht, meldet einen Schaden, auch ohne QR-Code: Einzelstück
 * suchen, Text und Datum angeben.
 */
export default function DamagesSection({ apiClient, areas }: InventoryContext) {
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [status, setStatus] = useState<StatusFilter>('open');
  const [page, setPage] = useState(1);
  const [reporting, setReporting] = useState<Item | null>(null);
  const [repairing, setRepairing] = useState<Damage | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [reported, setReported] = useState<string | null>(null);

  const fetchDamages = useCallback(async () => {
    const params: Record<string, unknown> = { page, per_page: PER_PAGE };
    if (status !== 'all') params.status = status;
    if (query !== '') params.q = query;
    if (areaFilter !== '') params.area_id = areaFilter;
    return (await apiClient.get<{ damages: Damage[] } & Paged>('/api/inventory/damages', { params })).data;
  }, [apiClient, query, areaFilter, status, page]);
  const { data, loadError, reload, busy, notice, error, run } = useResource<{ damages: Damage[] } & Paged, Stage2Action>(fetchDamages, describeStage2Failure);

  const managed = managedAreas(areas);
  const canRepair = (damage: Damage) => managed.some((a) => a.id === damage.area?.id);
  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  return (
    <>
      {opened && <ItemDetail key={opened} apiClient={apiClient} areas={areas} itemId={opened} onClose={() => { setOpened(null); void reload(); }} />}
      <Card>
        <h2>Schaden melden</h2>
        {reporting === null ? (
          <ItemPicker apiClient={apiClient} label="Einzelstück für die Schadensmeldung suchen" onPick={(item) => { setReported(null); setReporting(item); }} />
        ) : (
          <DamageReportForm
            key={reporting.id}
            apiClient={apiClient}
            item={reporting}
            onCancel={() => setReporting(null)}
            onReported={(_, message) => {
              setReporting(null);
              setReported(message);
              void reload();
            }}
          />
        )}
      </Card>
      {(notice ?? reported) && <p role="status">{notice ?? reported}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={repairing !== null}
        title="Schaden als repariert markieren?"
        description="Der Eintrag bleibt dokumentiert. Ein repariert markierter Schaden lässt sich nicht wieder öffnen."
        confirmText="Als repariert markieren"
        onConfirm={() => {
          const target = repairing;
          setRepairing(null);
          if (target) {
            setReported(null);
            void run('damage_repair', async () => {
              await apiClient.post(`/api/inventory/damages/${target.id}/repair`, {});
              return `Der Schaden „${target.description}“ ist als repariert markiert.`;
            });
          }
        }}
        onCancel={() => setRepairing(null)}
      />
      <Card>
        <form aria-label="Schäden suchen" onSubmit={search}>
          <FormField label="Suche" htmlFor="damage-search">
            <TextInput id="damage-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Text, Name oder Nummer" />
          </FormField>
          <FormField label="Status" htmlFor="damage-status-filter">
            <Select
              id="damage-status-filter"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value as StatusFilter);
              }}
              options={[
                { value: 'open', label: 'Offen' },
                { value: 'repaired', label: 'Repariert' },
                { value: 'all', label: 'Alle' }
              ]}
            />
          </FormField>
          <FormField label="Bereich" htmlFor="damage-area-filter">
            <Select
              id="damage-area-filter"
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
            <p role="alert">Die Schäden konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Schäden werden geladen …</p>}
        {!loadError && data !== null && data.damages.length === 0 && <p>Es gibt keine passenden Schäden.</p>}
        {!loadError && data !== null && data.damages.length > 0 && (
          <>
            <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Schäden" onPage={setPage} />
            <DamageTable damages={data.damages} canRepair={canRepair} busy={busy} onRepair={setRepairing} showItem onOpenItem={setOpened} />
          </>
        )}
      </Card>
    </>
  );
}
