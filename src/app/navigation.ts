import type { MouseEvent } from 'react';
import type { Portal, PortalId } from './routes';

export type WorkspaceId = 'teacher' | 'admin';
export type AppPage = PortalId | 'more';

export const workspaceLabel = (workspace: WorkspaceId | null) =>
  workspace === 'admin' ? 'Schulverwaltung' : workspace === 'teacher' ? 'Lehrkräfte' : 'Mein Konto';

/** Die Reihenfolge folgt den Rollen-Frames. Vorbereitete Bereiche bleiben an ihre Modulfreigabe und das Vorschau-Recht gebunden. */
const primaryOrder: Record<WorkspaceId, PortalId[]> = {
  teacher: ['timetable', 'students', 'gradebook', 'teaching', 'inventory'],
  admin: ['office', 'planning', 'students', 'classes', 'school-years'],
};

export function navigationFor(portals: Portal[], workspace: WorkspaceId | null) {
  const sections = portals.filter((p) => !['teacher', 'admin', 'account'].includes(p.id) && (!p.workspaces || workspace !== null && p.workspaces.includes(workspace)));
  const primary = (workspace ? primaryOrder[workspace] : [])
    .map((id) => sections.find((p) => p.id === id))
    .filter((p): p is Portal => p !== undefined).slice(0, 3);
  return { primary, more: sections.filter((p) => !primary.includes(p)) };
}

/** Querverweise unter einer Verwaltungsseite wie in den Frames (Ticket #116), z. B. Konten → Schüler/innen. */
const relatedOrder: Partial<Record<PortalId, PortalId[]>> = {
  accounts: ['roles', 'students'],
  roles: ['accounts'],
  students: ['accounts', 'classes'],
  'school-years': ['classes', 'teaching-groups'],
  classes: ['school-years', 'students', 'teaching-groups'],
  subjects: ['teaching-groups'],
  'teaching-groups': ['subjects', 'classes'],
};

/** Die Querverweise einer Seite; nur Bereiche, die das Konto sieht (Modul und Recht stecken schon in `portals`). */
export function relatedFor(page: AppPage, portals: Portal[]): Portal[] {
  return (page === 'more' ? [] : relatedOrder[page] ?? [])
    .map((id) => portals.find((p) => p.id === id))
    .filter((p): p is Portal => p !== undefined);
}

/** Echte Links bleiben mit Strg/Cmd und im neuen Tab benutzbar. */
export function followNavigation(event: MouseEvent<HTMLAnchorElement>, page: AppPage, navigate: (page: AppPage) => void) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(page);
}
