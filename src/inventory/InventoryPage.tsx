import { useCallback, useState } from 'react';
import { Button, Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { useResource } from '../shared/useResource';
import InventoryLinkView from './InventoryLinkView';
import { inventorySections } from './inventorySections';
import type { Area } from './inventory';
import type { InventoryLink } from './qr';
import type { InventoryContext } from './sections';

interface Props {
  apiClient: AxiosInstance;
  /** Recht `inventory.manage` aus GET /api/me: Bereiche einrichten. */
  canManage: boolean;
  /** Recht `inventory.view` aus GET /api/me: Inhalte lesen und, wo verantwortlich, pflegen. */
  canView: boolean;
  /** Ein geöffneter QR-Code (Ticket #87): zeigt vor den Abschnitten die Entnahme oder die Schadensmeldung. */
  link?: InventoryLink | null;
  /** Der Link wurde abgeschlossen; die Adresse der Seite wird zurückgesetzt. */
  onLinkDone?: () => void;
}

/**
 * Portal „Inventar“ (Ticket #86, Source of Truth 17.17): lädt die Inventarbereiche, die das Konto sehen darf (die Verwaltung:
 * alle), und zeigt die Abschnitte aus {@link inventorySections} als Navigation. Was ein Konto in einem Bereich darf, steht je
 * Bereich in `access`; entschieden wird es in der API, hier wird nur danach ausgeblendet.
 */
export default function InventoryPage({ apiClient, canManage, canView, link = null, onLinkDone = () => undefined }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const fetchAreas = useCallback(async () => (await apiClient.get<{ areas: Area[] }>('/api/inventory/areas')).data.areas, [apiClient]);
  const { data: areas, loadError, reload } = useResource<Area[]>(fetchAreas);

  if (loadError) {
    return (
      <main className="content">
        <h1>Inventar</h1>
        <p role="alert">Die Inventarbereiche konnten nicht geladen werden.</p>
        <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
      </main>
    );
  }
  if (areas === null) {
    return (
      <main className="content">
        <h1>Inventar</h1>
        <p>Inventarbereiche werden geladen …</p>
      </main>
    );
  }

  const context: InventoryContext = { apiClient, areas, canManage, canView, reloadAreas: reload };
  const sections = inventorySections.filter((s) => s.visible?.(context) ?? true);
  const active = sections.find((s) => s.id === activeId) ?? sections[0];

  return (
    <main className="content">
      <h1>Inventar</h1>
      {areas.length === 0 && !canManage && (
        <Card>
          <p>Sie sehen derzeit keinen Inventarbereich. Die Schulverwaltung richtet Bereiche ein und legt fest, wer sie sieht.</p>
        </Card>
      )}
      {link && <InventoryLinkView apiClient={apiClient} areas={areas} link={link} onDone={onLinkDone} />}
      <nav aria-label="Inventar-Abschnitte">
        {sections.map((s) => (
          <Button key={s.id} variant={s.id === active?.id ? 'primary' : 'secondary'} aria-current={s.id === active?.id ? 'page' : undefined} onClick={() => setActiveId(s.id)}>
            {s.label}
          </Button>
        ))}
      </nav>
      {active && (areas.length > 0 || canManage) && <section aria-label={active.label}>{active.render(context)}</section>}
    </main>
  );
}
