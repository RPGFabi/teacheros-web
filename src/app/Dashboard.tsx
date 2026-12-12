import { Card, Chip, EmptyState } from '@hoelzle/react-ui';
import type { Portal } from './routes';
import { followNavigation, navigationFor, type AppPage, type WorkspaceId } from './navigation';

/** Grundlayout: nur heute vorhandene Bereiche; die späteren Fachmodule liefern ihre eigenen Dashboard-Inhalte. */
export default function Dashboard({ workspace, portals, onNavigate }: { workspace: WorkspaceId; portals: Portal[]; onNavigate: (page: AppPage) => void }) {
  const { primary, more } = navigationFor(portals, workspace);
  const sections = [...primary, ...more].filter((p) => p.id !== 'operations');
  const today = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  return <main className="content dashboard">
    <h1>{workspace === 'admin' ? 'Schulverwaltung' : 'Dashboard'}</h1>
    <p className="page-description">{workspace === 'admin' ? 'Stammdaten und Schulorganisation auf einen Blick.' : `Mein Schulalltag · ${today}`}</p>
    <h2>{workspace === 'admin' ? 'Schulorganisation' : 'Meine Bereiche'}</h2>
    <div className="dashboard-grid">
      {sections.map((p) => <Card key={p.id} className={p.id === 'teaching' ? 'dashboard-card dashboard-card--wide' : 'dashboard-card'}>
        <h3><a href={p.path} onClick={(event) => followNavigation(event, p.id, onNavigate)}>{p.label}<span aria-hidden="true"> ›</span></a></h3>
        <p>{p.description}</p>{p.prepared && <Chip variant="neutral">In Vorbereitung</Chip>}
      </Card>)}
    </div>
    {sections.length === 0 && <EmptyState title="Keine Bereiche verfügbar" description="Für Ihr Konto sind zurzeit keine weiteren Bereiche freigegeben." />}
  </main>;
}
