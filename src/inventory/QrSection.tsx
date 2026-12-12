import { useEffect, useState } from 'react';
import { Button, Card, Checkbox, FormField, Select } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import type { Item, Paged, Stock } from './inventory';
import { QrPrintPanel, type QrLabel } from './QrLabels';
import type { InventoryContext } from './sections';

const PAGE = 200;

/** Lädt alle Seiten einer Liste des Bereichs (höchstens 200 je Seite). */
async function loadAll<T>(apiClient: AxiosInstance, path: string, key: 'items' | 'stocks', params: Record<string, unknown>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const data = (await apiClient.get<Record<string, T[]> & Paged>(path, { params: { ...params, page, per_page: PAGE } })).data;
    rows.push(...data[key]);
    if (rows.length >= data.total || data[key].length === 0) return rows;
  }
}

/**
 * Abschnitt „QR-Codes“ (Ticket #87): Bereich wählen, Einzelstücke und Bestände ankreuzen und die Etiketten drucken. Der Code
 * enthält nur eine Kennung. Wer den Bereich sieht, darf Etiketten drucken; mehr verrät der Code nicht.
 */
export default function QrSection({ apiClient, areas }: InventoryContext) {
  const [areaId, setAreaId] = useState('');
  const [content, setContent] = useState<{ items: Item[]; stocks: Stock[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [showing, setShowing] = useState<QrLabel[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setContent(null);
    setFailed(false);
    setChosen([]);
    setShowing(null);
    if (areaId === '') return;
    Promise.all([
      loadAll<Item>(apiClient, '/api/inventory/items', 'items', { area_id: areaId, status: 'present' }),
      loadAll<Stock>(apiClient, '/api/inventory/stocks', 'stocks', { area_id: areaId })
    ])
      .then(([items, stocks]) => !cancelled && setContent({ items, stocks }))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [apiClient, areaId]);

  const labels: QrLabel[] = content === null ? [] : [
    ...content.items.map((i): QrLabel => ({ key: `item-${i.id}`, link: { kind: 'item', key: i.number }, title: i.name, subtitle: i.area?.name ?? '', code: i.number })),
    ...content.stocks.map((s): QrLabel => ({ key: `stock-${s.id}`, link: { kind: 'stock', key: s.id }, title: s.name, subtitle: `${s.area?.name ?? ''}, in ${s.unit}` }))
  ];
  const selected = labels.filter((l) => chosen.includes(l.key));
  const toggle = (key: string) => setChosen((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));

  return (
    <>
      {showing && <QrPrintPanel labels={showing} origin={window.location.origin} onClose={() => setShowing(null)} />}
      <Card>
        <h2>QR-Codes drucken</h2>
        <p>Die Etiketten bekommen einen QR-Code mit der Kennung. Wer ihn scannt, meldet sich an und kommt direkt zur Entnahme (Bestand) oder zur Schadensmeldung (Einzelstück).</p>
        <FormField label="Bereich" htmlFor="qr-area">
          <Select id="qr-area" value={areaId} onChange={(e) => setAreaId(e.target.value)} options={[{ value: '', label: 'Bereich wählen' }, ...areas.map((a) => ({ value: a.id, label: a.name }))]} />
        </FormField>
        {failed && <p role="alert">Die Inhalte des Bereichs konnten nicht geladen werden.</p>}
        {areaId !== '' && !failed && content === null && <p>Inhalte werden geladen …</p>}
        {content !== null && labels.length === 0 && <p>Der Bereich enthält keine vorhandenen Einzelstücke und keine Bestände.</p>}
        {content !== null && labels.length > 0 && (
          <>
            <p>
              <Button variant="secondary" onClick={() => setChosen(labels.map((l) => l.key))}>Alle auswählen</Button>{' '}
              <Button variant="secondary" onClick={() => setChosen([])}>Keine auswählen</Button>
            </p>
            {content.items.length > 0 && (
              <fieldset>
                <legend>Einzelstücke</legend>
                {content.items.map((i) => (
                  <Checkbox key={i.id} label={`${i.name} (${i.number})`} checked={chosen.includes(`item-${i.id}`)} onChange={() => toggle(`item-${i.id}`)} />
                ))}
              </fieldset>
            )}
            {content.stocks.length > 0 && (
              <fieldset>
                <legend>Bestände</legend>
                {content.stocks.map((s) => (
                  <Checkbox key={s.id} label={s.name} checked={chosen.includes(`stock-${s.id}`)} onChange={() => toggle(`stock-${s.id}`)} />
                ))}
              </fieldset>
            )}
            <Button disabled={selected.length === 0} onClick={() => setShowing(selected)}>Etiketten anzeigen ({selected.length})</Button>
          </>
        )}
      </Card>
    </>
  );
}
