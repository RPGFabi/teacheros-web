import { useCallback, useEffect, useId, useState } from 'react';
import { Button, ConfirmDialog, DataTable } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import RoleForm, { type RolePayload } from './RoleForm';
import { blockedReason, describeRoleFailure, permissionName, protectionLabel, roleAction, type CatalogEntry, type CreateAction, type RoleRow, type RolesResponse } from './roles';
import { Hint, LoadError, Page } from '../shared/page/Page';

interface Props {
  apiClient: AxiosInstance;
}

interface Editor {
  /** `null` = neue Rolle. */
  role: RoleRow | null;
}

/**
 * Seite „Rollen“: die Rollen der Schulinstanz (Ticket #32) und ihr Anlegen, Bearbeiten und Loeschen (Ticket #33).
 * Der Menuepunkt erscheint mit einem der drei Verwaltungsrechte, schreiben darf nur `roles.manage`.
 * Was der Betrachter darf, sagt die API je Aktion (`actions`, `permission_actions`, `create` in `GET /api/roles`):
 * nicht erlaubte Aktionen bleiben sichtbar, aber deaktiviert, mit der Begruendung der API. Hier wird nichts nachgerechnet.
 */
export default function RolesPage({ apiClient }: Props) {
  const [roles, setRoles] = useState<RoleRow[] | null>(null);
  const [create, setCreate] = useState<CreateAction | null>(null);
  // Ohne Katalog (Ladefehler) zeigt die Liste die Schluessel statt der deutschen Namen.
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleting, setDeleting] = useState<RoleRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const manageReasonId = useId();
  // Ohne Auskunft der API (noch nicht geladen, Ladefehler) bleibt Anlegen gesperrt.
  const createReason = blockedReason(create ?? undefined);

  const load = useCallback(async () => {
    setLoadError(false);
    const [rolesResult, catalogResult] = await Promise.allSettled([
      apiClient.get<RolesResponse>('/api/roles'),
      apiClient.get<{ permissions: CatalogEntry[] }>('/api/permissions')
    ]);
    if (catalogResult.status === 'fulfilled') {
      setCatalog(catalogResult.value.data.permissions);
    }
    if (rolesResult.status === 'fulfilled') {
      setRoles(rolesResult.value.data.roles);
      setCreate(rolesResult.value.data.create ?? null);
    } else {
      setLoadError(true);
    }
  }, [apiClient]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<string>, failure: string, onSuccess: () => void) {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      setNotice(await action());
      onSuccess();
    } catch (err) {
      setError(describeRoleFailure(err, failure));
    } finally {
      setBusy(false);
    }
    // Auch nach einem Fehler neu laden: die Rolle kann sich inzwischen geaendert haben oder weg sein.
    await load();
  }

  const save = (role: RoleRow | null, payload: RolePayload) =>
    run(
      async () => {
        if (role) {
          await apiClient.post(`/api/roles/${role.id}/update`, payload);
          return `Rolle „${payload.name}“ gespeichert.`;
        }
        await apiClient.post('/api/roles', payload);
        return `Rolle „${payload.name}“ angelegt.`;
      },
      role ? 'Die Rolle konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.' : 'Die Rolle konnte nicht angelegt werden. Bitte versuchen Sie es erneut.',
      () => setEditor(null)
    );

  const remove = (role: RoleRow) => {
    setDeleting(null);
    return run(
      async () => {
        await apiClient.post(`/api/roles/${role.id}/delete`);
        return `Rolle „${role.name}“ gelöscht.`;
      },
      'Die Rolle konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.',
      () => undefined
    );
  };

  const startEditor = (role: RoleRow | null) => {
    setNotice(null);
    setError(null);
    setEditor({ role });
  };

  return (
    <Page
      title="Rollen"
      description="Rollen und ihre Rechte · Schutz und MFA-Vorgabe je Rolle"
      actions={
        <Button
          disabled={createReason !== null || busy}
          aria-describedby={createReason === null ? undefined : manageReasonId}
          onClick={() => startEditor(null)}
        >
          Rolle anlegen
        </Button>
      }
    >
      {createReason !== null && (
        <p id={manageReasonId}>
          <small>{createReason}</small>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {editor && (
        <RoleForm
          key={editor.role?.id ?? 'neu'}
          role={editor.role}
          catalog={catalog}
          permissionActions={editor.role ? editor.role.permission_actions : (create?.permission_actions ?? [])}
          mfaAction={editor.role ? (roleAction(editor.role, 'set_mfa') ?? REFUSED) : null}
          busy={busy}
          onSubmit={(payload) => void save(editor.role, payload)}
          onCancel={() => setEditor(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={`Rolle „${deleting?.name ?? ''}“ löschen?`}
        description="Die Rolle wird endgültig gelöscht. Das lässt sich nicht rückgängig machen."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => deleting && void remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
      {loadError && (
          <LoadError message="Die Rollen konnten nicht geladen werden." onRetry={() => void load()} />
        )}
        {!loadError && roles === null && <Hint>Rollen werden geladen …</Hint>}
        {!loadError && roles !== null && roles.length === 0 && <Hint>Es gibt noch keine Rollen.</Hint>}
        {!loadError && roles !== null && roles.length > 0 && (
          <DataTable
            className="pw-table"
            caption="Liste der Rollen"
            hideCaption
            rows={roles}
            getRowKey={(role) => role.id}
            columns={[
              {
                key: 'name',
                header: 'Rolle',
                rowHeader: true,
                label: '',
                cell: (role) => (
                  <>
                    {role.name}
                    {role.description && <small className="pw-cell-note">{role.description}</small>}
                  </>
                )
              },
              { key: 'protection', header: 'Art', cell: (role) => protectionLabel(role.protection) },
              { key: 'mfa', header: 'Erfordert MFA', cell: (role) => (role.requires_mfa ? 'Ja' : 'Nein') },
              { key: 'accounts', header: 'Konten', cell: (role) => role.account_count },
              {
                key: 'permissions',
                header: 'Rechte',
                cell: (role) =>
                  role.all_permissions ? (
                    'Alle Rechte'
                  ) : role.permissions.length === 0 ? (
                    'Keine Rechte'
                  ) : (
                    <ul>
                      {role.permissions.map((key) => (
                        <li key={key}>{permissionName(catalog, key)}</li>
                      ))}
                    </ul>
                  )
              },
              {
                key: 'actions',
                header: 'Aktionen',
                cell: (role) => (
                  <RoleActions
                    role={role}
                    busy={busy}
                    editReason={blockedReason(roleAction(role, 'edit'))}
                    deleteReason={blockedReason(roleAction(role, 'delete'))}
                    onEdit={() => startEditor(role)}
                    onDelete={() => setDeleting(role)}
                  />
                )
              }
            ]}
          />
        )}
    </Page>
  );
}

const REFUSED = { allowed: false, code: null, reason: null };

interface ActionsProps {
  role: RoleRow;
  busy: boolean;
  /** Begruendung der API, warum Bearbeiten bzw. Loeschen gesperrt ist; `null` = erlaubt. */
  editReason: string | null;
  deleteReason: string | null;
  onEdit: () => void;
  onDelete: () => void;
}

/** Bearbeiten und Loeschen einer Rolle; eine gesperrte Aktion bleibt stehen, mit Begruendung der API darunter. */
function RoleActions({ role, busy, editReason, deleteReason, onEdit, onDelete }: ActionsProps) {
  const id = useId();
  return (
    <span className="pw-actions">
      <Button
        variant="secondary"
        disabled={busy || editReason !== null}
        aria-label={`Bearbeiten: ${role.name}`}
        aria-describedby={editReason ? `${id}-edit` : undefined}
        onClick={onEdit}
      >
        Bearbeiten
      </Button>
      <Button
        variant="secondary"
        disabled={busy || deleteReason !== null}
        aria-label={`Löschen: ${role.name}`}
        aria-describedby={deleteReason ? `${id}-delete` : undefined}
        onClick={onDelete}
      >
        Löschen
      </Button>
      {editReason && (
        <small id={`${id}-edit`} className="pw-cell-note">{editReason}</small>
      )}
      {deleteReason && (
        <small id={`${id}-delete`} className="pw-cell-note">{deleteReason}</small>
      )}
    </span>
  );
}
