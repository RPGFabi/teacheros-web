import { useEffect, useLayoutEffect, useState } from 'react';
import { Button, Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { visiblePortals, type PortalId } from './app/routes';
import AccountPage, { type Me } from './account/AccountPage';
import { hasPermission } from './account/permissions';
import AccountsPage from './accounts/AccountsPage';
import { accountViewerRights } from './accounts/viewerRights';
import RolesPage from './roles/RolesPage';
import ClassesPage from './classes/ClassesPage';
import SubjectsPage from './subjects/SubjectsPage';
import SchoolSettingsPage from './school-settings/SchoolSettingsPage';
import TeachingGroupsPage from './teaching-groups/TeachingGroupsPage';
import StudentsPage from './students/StudentsPage';
import InventoryPage from './inventory/InventoryPage';
import TeachingPage from './teaching/TeachingPage';
import SchoolYearsPage from './school-years/SchoolYearsPage';
import OutboxPage from './operations/OutboxPage';
import { useOutbox } from './operations/useOutbox';
import MfaEnrollmentPage from './auth/MfaEnrollmentPage';
import { apiClient as defaultApiClient, authClient as defaultAuthClient } from './api/clients';
import { errorCode } from './api/errors';
import type { InventoryLink } from './inventory/qr';

export default function App({
  apiClient = defaultApiClient,
  authClient = defaultAuthClient,
  initialPortal = 'teacher',
  inventoryLink = null,
  onInventoryLinkDone = () => undefined,
  onReauthenticate = () => undefined
}: {
  apiClient?: AxiosInstance;
  authClient?: AxiosInstance;
  initialPortal?: PortalId;
  /** Ein gescannter QR-Code des Inventars (Ticket #87): wird im Portal Inventar geöffnet. */
  inventoryLink?: InventoryLink | null;
  onInventoryLinkDone?: () => void;
  /** Beendet die Sitzung fuer eine erneute Anmeldung und zeigt dort den Hinweis (nach der MFA-Einrichtung). */
  onReauthenticate?: (notice: string) => void;
}) {
  const [active, setActive] = useState<PortalId>(initialPortal);
  const [menuOpen, setMenuOpen] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  // B3: Konto mit MFA-Pflicht ohne zweiten Faktor angemeldet (aus GET /api/me oder einer 403-Antwort mitten in der Sitzung,
  // etwa wenn gerade eine Pflichtrolle vergeben wurde).
  const [enrollmentDemanded, setEnrollmentDemanded] = useState(false);

  useLayoutEffect(() => {
    const id = apiClient.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        const status = (error as { response?: { status?: number } } | null)?.response?.status;
        if (status === 403 && errorCode(error) === 'mfa_enrollment_required') setEnrollmentDemanded(true);
        return Promise.reject(error);
      }
    );
    return () => apiClient.interceptors.response.eject(id);
  }, [apiClient]);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<Me>('/api/me')
      .then((response) => !cancelled && setMe(response.data))
      // Ein gesperrtes Konto (401 account_inactive) meldet der Gate in Root ab und erklaert es auf der Anmeldeseite.
      .catch(() => !cancelled && setMeError('Die Kontodaten konnten nicht geladen werden.'));
    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  // Die API liefert Module und Rechte fertig; hier wird nur nachgeschlagen, nichts ausgewertet.
  const outbox = useOutbox(apiClient, hasPermission(me, 'operations.view'));
  const shownPortals = visiblePortals(me);
  const portal = shownPortals.find((p) => p.id === active) ?? shownPortals[0];
  // Ohne Zugang zum Inventar (Modul aus, kein Recht) bleibt vom QR-Code nichts offen; die Adresse wird zurückgesetzt.
  const inventoryAvailable = shownPortals.some((p) => p.id === 'inventory');
  useEffect(() => {
    if (inventoryLink && me !== null && !inventoryAvailable) {
      setActive('account');
      onInventoryLinkDone();
    }
  }, [inventoryLink, me, inventoryAvailable, onInventoryLinkDone]);

  if (enrollmentDemanded || me?.session?.mfa_enrollment_required) {
    return <MfaEnrollmentPage authClient={authClient} onReauthenticate={onReauthenticate} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <span className="brand">Schulplattform</span>
        <Button
          variant="ghost"
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="main-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          Menü
        </Button>
      </header>
      <nav id="main-nav" aria-label="Hauptnavigation" className={menuOpen ? 'nav nav-open' : 'nav'}>
        {shownPortals.map((p) => (
          <a
            key={p.id}
            href={p.path}
            aria-current={p.id === portal.id ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault();
              setActive(p.id);
              setMenuOpen(false);
            }}
          >
            {p.label}
          </a>
        ))}
      </nav>
      {outbox.data?.warning && (
        <aside className="outbox-warning" role="status" aria-label="Betriebshinweis">
          <strong>Der Abgleich mit dem Anmeldedienst ist seit mindestens einer Stunde offen.</strong>
          <Button variant="ghost" onClick={() => setActive('operations')}>Betriebshinweise öffnen</Button>
        </aside>
      )}
      {portal.id === 'operations' ? (
        <OutboxPage resource={outbox} apiClient={apiClient} />
      ) : portal.id === 'account' ? (
        <AccountPage me={me} error={meError} apiClient={apiClient} onSessionsRevoked={onReauthenticate} />
      ) : portal.id === 'accounts' ? (
        <AccountsPage apiClient={apiClient} rights={accountViewerRights(me)} />
      ) : portal.id === 'roles' ? (
        <RolesPage apiClient={apiClient} />
      ) : portal.id === 'school-years' ? (
        <SchoolYearsPage
          apiClient={apiClient}
          canManage={hasPermission(me, 'school_years.manage')}
          canViewClasses={hasPermission(me, 'classes.view')}
          canManageClasses={hasPermission(me, 'classes.manage')}
        />
      ) : portal.id === 'classes' ? (
        <ClassesPage apiClient={apiClient} canManage={hasPermission(me, 'classes.manage')} canManageAssignments={hasPermission(me, 'teacher_assignments.manage')} canViewStudents={hasPermission(me, 'students.view')} canManageStudents={hasPermission(me, 'students.manage')} />
      ) : portal.id === 'subjects' ? (
        <SubjectsPage apiClient={apiClient} canManage={hasPermission(me, 'subjects.manage')} />
      ) : portal.id === 'school-settings' ? (
        <SchoolSettingsPage apiClient={apiClient} />
      ) : portal.id === 'teaching-groups' ? (
        <TeachingGroupsPage
          apiClient={apiClient}
          canManage={hasPermission(me, 'teaching_groups.manage')}
          canManageAssignments={hasPermission(me, 'teacher_assignments.manage')}
          canViewStudents={hasPermission(me, 'students.view')}
          canManageStudents={hasPermission(me, 'students.manage')}
        />
      ) : portal.id === 'teaching' ? (
        <TeachingPage apiClient={apiClient} />
      ) : portal.id === 'inventory' ? (
        <InventoryPage apiClient={apiClient} canManage={hasPermission(me, 'inventory.manage')} canView={hasPermission(me, 'inventory.view')} link={inventoryLink} onLinkDone={onInventoryLinkDone} />
      ) : portal.id === 'students' ? (
        <StudentsPage apiClient={apiClient} canManage={hasPermission(me, 'students.manage')} />
      ) : (
        <main className="content">
          <h1>{portal.label}</h1>
          <Card>
            <p>{portal.description}</p>
          </Card>
        </main>
      )}
    </div>
  );
}
