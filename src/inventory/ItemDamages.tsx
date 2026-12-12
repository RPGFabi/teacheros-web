import { useCallback, useState } from 'react';
import { Button, ConfirmDialog } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { useResource } from '../shared/useResource';
import DamageReportForm from './DamageReportForm';
import DamageTable from './DamageTable';
import { PER_PAGE, type Item, type Paged } from './inventory';
import { describeDamageFailure, type Damage, type DamageAction } from './damages';

/**
 * Die Schäden eines Einzelstücks (Ticket #87) mit der Meldung eines neuen Schadens (nur an vorhandenen Einzelstücken) und, für
 * Verantwortliche, dem Markieren als repariert. In der Detailansicht des Einzelstücks und nach dem Scan seines QR-Codes.
 */
export default function ItemDamages({ apiClient, item, canRepair }: { apiClient: AxiosInstance; item: Pick<Item, 'id' | 'number' | 'name' | 'status'>; canRepair: boolean }) {
  const [repairing, setRepairing] = useState<Damage | null>(null);
  const [reported, setReported] = useState<string | null>(null);
  const fetchDamages = useCallback(async () => (await apiClient.get<{ damages: Damage[] } & Paged>(`/api/inventory/items/${item.id}/damages`, { params: { per_page: PER_PAGE } })).data, [apiClient, item.id]);
  const { data, loadError, reload, busy, notice, error, run } = useResource<{ damages: Damage[] } & Paged, DamageAction>(fetchDamages, describeDamageFailure);

  return (
    <>
      <h3>Schäden</h3>
      {(notice ?? reported) && <p role="status">{notice ?? reported}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={repairing !== null}
        title="Schaden als repariert markieren?"
        description="Der Eintrag bleibt dokumentiert. Ein repariert markierter Schaden lässt sich nicht wieder öffnen; ein neuer Schaden ist eine neue Meldung."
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
      {loadError && (
        <>
          <p role="alert">Die Schäden konnten nicht geladen werden.</p>
          <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
        </>
      )}
      {!loadError && data === null && <p>Schäden werden geladen …</p>}
      {!loadError && data !== null && data.damages.length === 0 && <p>Es wurde noch kein Schaden gemeldet.</p>}
      {!loadError && data !== null && data.damages.length > 0 && <DamageTable damages={data.damages} canRepair={() => canRepair} busy={busy} onRepair={setRepairing} />}
      {item.status === 'present' ? (
        <DamageReportForm apiClient={apiClient} item={item} onReported={(_, message) => {
            setReported(message);
            void reload();
          }} />
      ) : (
        <p>Das Einzelstück ist ausgetragen. Schäden lassen sich nur an vorhandenen Einzelstücken melden.</p>
      )}
    </>
  );
}
