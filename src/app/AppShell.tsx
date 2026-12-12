import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Button, ThemeSwitch } from '@hoelzle/react-ui';
import type { Me } from '../account/AccountPage';
import type { Portal } from './routes';
import { followNavigation, navigationFor, relatedFor, workspaceLabel, type AppPage, type WorkspaceId } from './navigation';
import './shell.css';

interface Props {
  children: ReactNode;
  me: Me | null;
  page: AppPage;
  workspace: WorkspaceId | null;
  portals: Portal[];
  onNavigate: (page: AppPage) => void;
  onLogout?: () => void;
}

/** Ein Rahmen für alle bestehenden Portale; Rechte und Module sind bereits in `portals` geprüft. */
export default function AppShell({ children, me, page, workspace, portals, onNavigate, onLogout }: Props) {
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousPage = useRef(page);
  const { primary, more } = navigationFor(portals, workspace);
  const related = relatedFor(page, portals);
  const workspaces = portals.filter((p) => p.id === 'teacher' || p.id === 'admin');
  const person = me?.account.person;
  const name = person ? `${person.first_name} ${person.last_name}` : workspaceLabel(workspace);
  const title = page === 'more' ? 'Mehr' : page === 'teacher' ? 'Dashboard' : page === 'admin' ? 'Schulverwaltung' : portals.find((p) => p.id === page)?.label ?? 'Mein Konto';
  const today = new Date();
  const date = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(today);

  useEffect(() => {
    document.title = `${title} · Pultwerk`;
    if (previousPage.current !== page) {
      setProfileOpen(false);
      contentRef.current?.focus({ preventScroll: true });
      window.scrollTo?.({ top: 0, behavior: 'instant' });
      previousPage.current = page;
    }
  }, [page, title]);

  // Das Dropdown der Bibliothek hat keine gesteuerte Schließaktion für Portalwechsel.
  // Dieses Disclosure erhält deshalb dieselbe Optik und ergänzt Fokus-Rückgabe und Schließen bei Navigation.
  useEffect(() => {
    if (!profileOpen) return;
    const outside = (event: PointerEvent) => {
      if (!profileRef.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [profileOpen]);

  function navigate(event: MouseEvent<HTMLAnchorElement>, next: AppPage) {
    // Strg-/Cmd-Klick und Öffnen in einem neuen Tab behalten ihre Browserfunktion.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setProfileOpen(false);
    onNavigate(next);
  }

  function link(portal: Portal) {
    return <a key={portal.id} href={portal.path} aria-label={portal.label} aria-current={page === portal.id ? 'page' : undefined} onClick={(event) => navigate(event, portal.id)}>{portal.mobileLabel ? <><span className="desktop-label">{portal.label}</span><span className="mobile-label">{portal.mobileLabel}</span></> : portal.id === 'students' ? <span>Schüler/<wbr />innen</span> : portal.label}</a>;
  }

  return (
    <div className={`app-shell${page === 'admin' ? ' app-shell--administration' : ''}`}>
      <a className="skip-link" href="#app-content" onClick={(event) => { event.preventDefault(); contentRef.current?.focus(); }}>Zum Inhalt</a>
      <header className="topbar">
        <a className="brand" href={workspace ? portals.find((p) => p.id === workspace)!.path : '#/konto'} aria-label="Pultwerk – Start" onClick={(event) => navigate(event, workspace ?? 'account')}>
          <span className="brand-mark"><img src="/design/book.svg" alt="" width="19" height="16" /></span>
          <span>Pultwerk</span>
        </a>
        <div className="mobile-greeting"><time dateTime={new Intl.DateTimeFormat('sv-SE').format(today)}>{date}</time><strong>{workspaceLabel(workspace)}</strong></div>
        <nav className="main-nav" aria-label="Hauptnavigation">
          {workspace && <a href={portals.find((p) => p.id === workspace)!.path} aria-current={page === workspace ? 'page' : undefined} onClick={(event) => navigate(event, workspace)}><span className="desktop-label">Dashboard</span><span className="mobile-label">Start</span></a>}
          {primary.map(link)}
          <a href="#/mehr" aria-current={page === 'more' || more.some((p) => p.id === page) ? 'page' : undefined} onClick={(event) => navigate(event, 'more')}>Mehr</a>
        </nav>
        <div className="profile" ref={profileRef} onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setProfileOpen(false);
        }}>
          <button ref={triggerRef} type="button" className="profile-trigger" aria-label="Profil" aria-expanded={profileOpen} aria-controls="profile-panel" onClick={() => setProfileOpen((open) => !open)}>
            <span className="profile-avatar" aria-hidden="true">{person ? `${person.first_name[0] ?? ''}${person.last_name[0] ?? ''}` : 'P'}</span>
            <span className="profile-identity"><strong>{name}</strong><small>{workspaceLabel(workspace)}</small></span>
            <span className="mobile-label">Profil</span><span aria-hidden="true">⌄</span>
          </button>
          {profileOpen && <section id="profile-panel" className="profile-panel" aria-label="Profil und Einstellungen">
            <strong>{name}</strong>
            {workspaces.length > 0 && <div className="profile-workspaces" aria-label="Arbeitsbereich">
              {workspaces.map((p) => <a key={p.id} href={p.path} aria-current={workspace === p.id ? 'true' : undefined} onClick={(event) => navigate(event, p.id)}>{workspaceLabel(p.id as WorkspaceId)}</a>)}
            </div>}
            <a href="#/konto" onClick={(event) => navigate(event, 'account')}>Mein Konto</a>
            <ThemeSwitch includeSystem={false} />
            {onLogout && <Button variant="ghost" onClick={onLogout}>Abmelden</Button>}
          </section>}
        </div>
      </header>
      <div className="shell-body">
        <p className="breadcrumb" aria-label="Aktueller Bereich">Pultwerk <span aria-hidden="true">/</span> {title}</p>
        <div id="app-content" className="shell-content" tabIndex={-1} ref={contentRef}>{children}</div>
        {related.length > 0 && <nav className="pw-related" aria-label="Verwandte Bereiche">
          {related.map((p) => <a key={p.id} href={p.path} onClick={(event) => navigate(event, p.id)}>{p.label}</a>)}
        </nav>}
      </div>
    </div>
  );
}

export function MorePage({ portals, workspace, onNavigate }: { portals: Portal[]; workspace: WorkspaceId | null; onNavigate: (page: AppPage) => void }) {
  const { more } = navigationFor(portals, workspace);
  return <main className="content more-page"><h1>Mehr</h1><nav aria-label="Weitere Bereiche" className="more-links">
    {more.map((p) => <a key={p.id} href={p.path} onClick={(event) => followNavigation(event, p.id, onNavigate)}>{p.label}{p.prepared && <small>In Vorbereitung</small>}</a>)}
    <a href="#/konto" onClick={(event) => followNavigation(event, 'account', onNavigate)}>Mein Konto</a>
  </nav></main>;
}
