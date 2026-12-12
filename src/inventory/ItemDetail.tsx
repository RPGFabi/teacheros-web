import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Chip } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { formatDay } from '../shared/format';
import ItemDamages from './ItemDamages';
import { QrPrintPanel } from './QrLabels';
import type { Area, Item } from './inventory';
import { describeDamageFailure } from './damages';

const EVENT_LABEL: Record<NonNullable<Item['history']>[number]['kind'], string> = { created: 'Angelegt', discarded: 'Ausgetragen', restored: 'Zurückgeholt' };

/**
 * Detailansicht eines Einzelstücks (Ticket #87, schließt die Lücke aus #86): Nummer, Bereich, Lagerort, Status, die Historie
 * (angelegt, ausgetragen, zurückgeholt) und die Schäden. Gelesen wird `GET /api/inventory/items/:id`; wer den Bereich nicht sehen
 * darf, bekommt dieselbe Antwort wie bei einer unbekannten Kennung.
 */
export default function ItemDetail({ apiClient, areas, itemId, onClose }: { apiClient: AxiosInstance; areas: Area[]; itemId: string; onClose: () => void }) {
  const [item, setItem] = useState<Item | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      setItem((await apiClient.get<{ item: Item }>(`/api/inventory/items/${itemId}`)).data.item);
    } catch (err) {
      setFailure(describeDamageFailure(err, 'lookup'));
    }
  }, [apiClient, itemId]);
  useEffect(() => {
    void load();
  }, [load]);
  const canRepair = item !== null && areas.some((a) => a.id === item.area?.id && a.access.manage_content);

  return (
    <section aria-label={item === null ? 'Einzelstück' : `Einzelstück ${item.number}`}>
      <Card>
        {failure !== null && (
          <>
            <p role="alert">{failure}</p>
            <Button variant="secondary" onClick={() => void load()}>Erneut laden</Button>{' '}
          </>
        )}
        {failure === null && item === null && <p>Einzelstück wird geladen …</p>}
        {item !== null && (
          <>
            <h2>{item.name}</h2>
            <dl>
              <dt>Nummer</dt>
              <dd>{item.number}</dd>
              <dt>Bereich</dt>
              <dd>{item.area?.name ?? ''}</dd>
              <dt>Lagerort</dt>
              <dd>{item.location?.name ?? '–'}</dd>
              {item.description && (
                <>
                  <dt>Beschreibung</dt>
                  <dd>{item.description}</dd>
                </>
              )}
              <dt>Status</dt>
              <dd>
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
              </dd>
            </dl>
            <p>
              <Button variant="secondary" onClick={() => setPrinting(true)}>QR-Code drucken</Button>
            </p>
            {printing && <QrPrintPanel labels={[{ key: item.id, link: { kind: 'item', key: item.number }, title: item.name, subtitle: item.area?.name ?? '', code: item.number }]} origin={window.location.origin} onClose={() => setPrinting(false)} />}
            <h3>Historie</h3>
            <table className="responsive-table" aria-label="Historie">
              <thead>
                <tr>
                  <th scope="col">Ereignis</th>
                  <th scope="col">Tag</th>
                  <th scope="col">Grund</th>
                </tr>
              </thead>
              <tbody>
                {(item.history ?? []).map((event, index) => (
                  <tr key={index}>
                    <th scope="row">{EVENT_LABEL[event.kind]}</th>
                    <td data-label="Tag">{formatDay(event.day)}</td>
                    <td data-label="Grund">{event.reason ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ItemDamages apiClient={apiClient} item={item} canRepair={canRepair} />
          </>
        )}
        <p>
          <Button variant="secondary" onClick={onClose}>Schließen</Button>
        </p>
      </Card>
    </section>
  );
}
