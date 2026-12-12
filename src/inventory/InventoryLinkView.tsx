import { useEffect, useState } from 'react';
import { Button, Card } from '@hoelzle/react-ui';
import { errorStatus } from '../api/errors';
import ItemDamages from './ItemDamages';
import type { Copy } from './books';
import { formatQuantity, type Item, type Stock } from './inventory';
import type { InventoryLink } from './qr';
import type { InventoryContext } from './sections';
import { NOT_FOUND } from './damages';
import WithdrawForm from './WithdrawForm';

type Target = { state: 'loading' } | { state: 'missing' } | { state: 'failed' } | { state: 'stock'; stock: Stock } | { state: 'item'; item: Item }
  | { state: 'copy'; copy: Copy };

/**
 * Der Einstieg über einen QR-Code (Ticket #87, Source of Truth 17.17 Nr. 5): nach der Anmeldung die Entnahme (Bestand) oder die
 * Schadensmeldung (Einzelstück). Der Link trägt nur die Kennung; was das Konto sehen und tun darf, entscheidet die API. Ein
 * unbekannter und ein für das Konto versteckter Code sehen gleich aus ({@link NOT_FOUND}).
 */
export default function InventoryLinkView({ apiClient, areas, link, onDone }: Pick<InventoryContext, 'apiClient' | 'areas'> & { link: InventoryLink; onDone: () => void }) {
  const [target, setTarget] = useState<Target>({ state: 'loading' });
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTarget({ state: 'loading' });
    const load = async (): Promise<Target> => {
      try {
        if (link.kind === 'stock') {
          return { state: 'stock', stock: (await apiClient.get<{ stock: Stock }>(`/api/inventory/stocks/${encodeURIComponent(link.key)}`)).data.stock };
        }
        const found = (await apiClient.get<{ item?: Item; copy?: Copy }>('/api/inventory/lookup', { params: { number: link.key } })).data;
        if (found.copy !== undefined) return { state: 'copy', copy: found.copy };
        return found.item === undefined ? { state: 'missing' } : { state: 'item', item: found.item };
      } catch (err) {
        return errorStatus(err) === 404 ? { state: 'missing' } : { state: 'failed' };
      }
    };
    void load().then((result) => !cancelled && setTarget(result));
    return () => {
      cancelled = true;
    };
  }, [apiClient, link.kind, link.key]);

  const accessOf = (areaId: string | undefined) => areas.find((a) => a.id === areaId)?.access;

  return (
    <section aria-label="QR-Code">
      <Card>
        {target.state === 'loading' && <p>Der QR-Code wird geöffnet …</p>}
        {target.state === 'missing' && <p>{NOT_FOUND}</p>}
        {target.state === 'failed' && <p role="alert">Der QR-Code konnte nicht geöffnet werden. Bitte versuchen Sie es erneut.</p>}
        {target.state === 'stock' && (
          <>
            {accessOf(target.stock.area?.id)?.withdraw ? (
              <WithdrawForm apiClient={apiClient} stock={target.stock} onWithdrawn={(stock, text) => { setTarget({ state: 'stock', stock }); setMessage(text); }} />
            ) : (
              <p>
                {target.stock.name}: Aus diesem Bestand dürfen Sie nicht entnehmen. Aktuell sind {formatQuantity(target.stock.quantity)} {target.stock.unit} da.
              </p>
            )}
            {message && <p role="status">{message}</p>}
          </>
        )}
        {target.state === 'item' && (
          <>
            <h2>
              {target.item.number} {target.item.name}
            </h2>
            <ItemDamages apiClient={apiClient} item={target.item} canRepair={accessOf(target.item.area?.id)?.manage_content === true} />
          </>
        )}
        {target.state === 'copy' && (
          <>
            <h2>
              {target.copy.number} {target.copy.title.title}
            </h2>
            <ItemDamages
              apiClient={apiClient}
              item={{ id: target.copy.id, number: target.copy.number, name: target.copy.title.title, status: target.copy.status }}
              canRepair={accessOf(target.copy.area?.id)?.manage_content === true}
            />
          </>
        )}
        <p>
          <Button variant="secondary" onClick={onDone}>Zur Übersicht</Button>
        </p>
      </Card>
    </section>
  );
}
