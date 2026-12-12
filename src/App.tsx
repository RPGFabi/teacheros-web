import { useEffect, useLayoutEffect, useState } from 'react';
import { Button, Card, Chip } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { allPortals, portalFromHash, visiblePortals } from './app/routes';
import AppShell, { MorePage } from './app/AppShell';
import Dashboard from './app/Dashboard';
import type { AppPage, WorkspaceId } from './app/navigation';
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
  initialPortal,
  inventoryLink = null,
  onInventoryLinkDone = () => undefined,
  onReauthenticate = () => undefined,
  onLogout
}: {
  apiClient?: AxiosInstance;
  authClient?: AxiosInstance;
  initialPortal?: AppPage;
  onLogout?: () => void;
  /** Ein gescannter QR-Code des Inventars (Ticket #87): wird im Portal Inventar geöffnet. */
  inventoryLink?: InventoryLink | null;
  onInventoryLinkDone?: () => void;
  /** Beendet die Sitzung fuer eine erneute Anmeldung und zeigt dort den Hinweis (nach der MFA-Einrichtung). */
  onReauthenticate?: (notice: string) => void;
}) {
  const [active, setActive] = useState<AppPage | undefined>(initialPortal);
  const [preferredWorkspace, setPreferredWorkspace] = useState<WorkspaceId | null>(initialPortal === 'admin' ? 'admin' : null);
  const [me, setMe] = useState<Me | null>(null);
  const [meAttempt, setMeAttempt] = useState(0);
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
  }, [apiClient, meAttempt]);

  // Die API liefert Module und Rechte fertig; hier wird nur nachgeschlagen, nichts ausgewertet.
  const outbox = useOutbox(apiClient, hasPermission(me, 'operations.view'));
  const shownPortals = visiblePortals(me, allPortals);
  const workspaces = shownPortals.filter((p) => p.id === 'teacher' || p.id === 'admin');
  const workspace = (workspaces.find((p) => p.id === preferredWorkspace)?.id ?? workspaces[0]?.id ?? null) as WorkspaceId | null;
  const page = active === 'more' ? 'more' : shownPortals.find((p) => p.id === active)?.id ?? workspace ?? 'account';
  const portal = shownPortals.find((p) => p.id === page);

  function navigate(next: AppPage) {
    setActive(next);
    if (next === 'teacher' || next === 'admin') setPreferredWorkspace(next);
    const hash = next === 'more' ? '#/mehr' : allPortals.find((p) => p.id === next)?.path;
    if (hash && window.location.hash !== hash) window.history.pushState(null, '', hash);
  }

  useEffect(() => {
    const readLocation = () => {
      const next = portalFromHash(window.location.hash);
      setActive(next);
      if (next === 'teacher' || next === 'admin') setPreferredWorkspace(next);
    };
    window.addEventListener('hashchange', readLocation);
    window.addEventListener('popstate', readLocation);
    return () => {
      window.removeEventListener('hashchange', readLocation);
      window.removeEventListener('popstate', readLocation);
    };
  }, []);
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
    <AppShell me={me} page={page} workspace={workspace} portals={shownPortals} onNavigate={navigate} onLogout={onLogout}>
      {outbox.data?.warning && (
        <aside className="outbox-warning" role="status" aria-label="Betriebshinweis">
          <strong>Der Abgleich mit dem Anmeldedienst ist seit mindestens einer Stunde offen.</strong>
          <Button variant="ghost" onClick={() => navigate('operations')}>Betriebshinweise öffnen</Button>
        </aside>
      )}
      {!me && !meError ? <main className="content" aria-busy="true"><p>Kontodaten werden geladen …</p></main> : meError ? (
        <main className="content"><h1>Kontodaten</h1><p role="alert">{meError}</p><Button onClick={() => {
          setMeError(null);
          setMeAttempt((attempt) => attempt + 1);
        }}>Erneut laden</Button></main>
      ) : page === 'more' ? (
        <MorePage portals={shownPortals} workspace={workspace} onNavigate={navigate} />
      ) : page === 'teacher' || page === 'admin' ? (
        <Dashboard workspace={page} portals={shownPortals} onNavigate={navigate} />
      ) : portal?.prepared ? (
        <main className="content"><h1>{portal?.label}</h1><Card><Chip variant="neutral">In Vorbereitung</Chip><p>{portal?.description}</p><p>Dieser Bereich wird in einer späteren Stufe verfügbar.</p></Card></main>
      ) : page === 'operations' ? (
        <OutboxPage resource={outbox} apiClient={apiClient} />
      ) : page === 'account' ? (
        <AccountPage me={me} error={meError} apiClient={apiClient} onSessionsRevoked={onReauthenticate} />
      ) : page === 'accounts' ? (
        <AccountsPage apiClient={apiClient} rights={accountViewerRights(me)} />
      ) : page === 'roles' ? (
        <RolesPage apiClient={apiClient} />
      ) : page === 'school-years' ? (
        <SchoolYearsPage
          apiClient={apiClient}
          canManage={hasPermission(me, 'school_years.manage')}
          canViewClasses={hasPermission(me, 'classes.view')}
          canManageClasses={hasPermission(me, 'classes.manage')}
        />
      ) : page === 'classes' ? (
        <ClassesPage apiClient={apiClient} canManage={hasPermission(me, 'classes.manage')} canManageAssignments={hasPermission(me, 'teacher_assignments.manage')} canViewStudents={hasPermission(me, 'students.view')} canManageStudents={hasPermission(me, 'students.manage')} />
      ) : page === 'subjects' ? (
        <SubjectsPage apiClient={apiClient} canManage={hasPermission(me, 'subjects.manage')} />
      ) : page === 'school-settings' ? (
        <SchoolSettingsPage apiClient={apiClient} />
      ) : page === 'teaching-groups' ? (
        <TeachingGroupsPage
          apiClient={apiClient}
          canManage={hasPermission(me, 'teaching_groups.manage')}
          canManageAssignments={hasPermission(me, 'teacher_assignments.manage')}
          canViewStudents={hasPermission(me, 'students.view')}
          canManageStudents={hasPermission(me, 'students.manage')}
        />
      ) : page === 'teaching' ? (
        <TeachingPage apiClient={apiClient} />
      ) : page === 'inventory' ? (
        <InventoryPage apiClient={apiClient} canManage={hasPermission(me, 'inventory.manage')} canView={hasPermission(me, 'inventory.view')} link={inventoryLink} onLinkDone={onInventoryLinkDone} />
      ) : page === 'students' ? (
        <StudentsPage
          apiClient={apiClient}
          canManage={hasPermission(me, 'students.manage')}
          guardians={{
            canView: hasPermission(me, 'guardians.view') || hasPermission(me, 'guardians.manage'),
            canManage: hasPermission(me, 'guardians.manage')
          }}
        />
      ) : (
        <main className="content">
          <h1>{portal?.label}</h1>
          <Card>
            <p>{portal?.description}</p>
          </Card>
        </main>
      )}
    </AppShell>
  );
}
