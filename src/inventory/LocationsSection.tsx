import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Card, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import { useResource } from '../shared/useResource';
import { describeInventoryFailure, requiredTextProblem, type InventoryAction, type StorageLocation } from './inventory';
import type { InventoryContext } from './sections';

const MAX_LOCATION_NAME_LENGTH = 60;

/**
 * Abschnitt „Lagerorte“ (Ticket #86, Glossar: Lagerort): die Lagerorte eines Bereichs, natürlich nach Name sortiert. Sie gehören zu
 * einem Bereich („Schrank 1“ in Chemie ist nicht der in Physik); die Verantwortlichen des Bereichs legen sie an, benennen sie um
 * und löschen sie, solange nichts darauf liegt.
 */
export default function LocationsSection({ apiClient, areas }: InventoryContext) {
  const [areaId, setAreaId] = useState(areas[0]?.id ?? '');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<StorageLocation | null>(null);
  const [editName, setEditName] = useState('');
  const [deleting, setDeleting] = useState<StorageLocation | null>(null);

  // Die Bereiche kommen nach dem Laden; bis dahin ist keiner gewählt.
  useEffect(() => {
    if (areaId === '' || !areas.some((a) => a.id === areaId)) setAreaId(areas[0]?.id ?? '');
  }, [areas, areaId]);

  const area = areas.find((a) => a.id === areaId);
  const canManage = area?.access.manage_content === true;

  const fetchLocations = useCallback(
    async () => (areaId === '' ? [] : (await apiClient.get<{ locations: StorageLocation[] }>('/api/inventory/locations', { params: { area_id: areaId } })).data.locations),
    [apiClient, areaId]
  );
  const { data, loadError, reload: load, busy, notice, error, run } = useResource<StorageLocation[], InventoryAction>(fetchLocations, describeInventoryFailure);

  const problem = requiredTextProblem(name, 'einen Namen', MAX_LOCATION_NAME_LENGTH);
  const editProblem = requiredTextProblem(editName, 'einen Namen', MAX_LOCATION_NAME_LENGTH);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) return;
    const ok = await run('location_create', async () => {
      await apiClient.post('/api/inventory/locations', { area_id: areaId, name: name.trim() });
      return `Lagerort ${name.trim()} angelegt.`;
    });
    if (ok) setName('');
  };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || editProblem !== undefined) return;
    const ok = await run('location_update', async () => {
      await apiClient.post(`/api/inventory/locations/${editing.id}/update`, { name: editName.trim() });
      return `Lagerort ${editName.trim()} gespeichert.`;
    });
    if (ok) setEditing(null);
  };

  return (
    <>
      <Card>
        <FormField label="Bereich" htmlFor="location-area">
          <Select id="location-area" value={areaId} onChange={(e) => { setAreaId(e.target.value); setEditing(null); }} options={areas.map((a) => ({ value: a.id, label: a.name }))} />
        </FormField>
      </Card>
      {canManage && (
        <Card>
          <form aria-label="Lagerort anlegen" onSubmit={(event) => void create(event)}>
            <h2>Lagerort anlegen</h2>
            <FormField label="Name" htmlFor="location-create-name">
              <TextInput id="location-create-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Schrank 5" />
            </FormField>
            <p aria-live="polite">{name !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
            <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
          </form>
        </Card>
      )}
      {canManage && editing && (
        <Card>
          <form aria-label="Lagerort umbenennen" onSubmit={(event) => void rename(event)}>
            <h2>Lagerort {editing.name} umbenennen</h2>
            <FormField label="Name" htmlFor="location-edit-name">
              <TextInput id="location-edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
            </FormField>
            <p aria-live="polite">{editProblem !== undefined && <span role="alert">{editProblem}</span>}</p>
            <Button type="submit" disabled={busy || editProblem !== undefined || editName.trim() === editing.name}>Speichern</Button>{' '}
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setEditing(null)}>Abbrechen</Button>
          </form>
        </Card>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Lagerort ${deleting?.name ?? ''} löschen?`}
        description="Der Lagerort wird gelöscht. Liegt noch etwas darauf, bleibt er erhalten."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) {
            void run('location_delete', async () => {
              await apiClient.post(`/api/inventory/locations/${target.id}/delete`);
              return `Lagerort ${target.name} gelöscht.`;
            });
          }
        }}
        onCancel={() => setDeleting(null)}
      />
      <Card>
        {areaId === '' && <p>Es gibt keinen Inventarbereich, den Sie sehen.</p>}
        {areaId !== '' && loadError && (
          <>
            <p role="alert">Die Lagerorte konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void load()}>Erneut laden</Button>
          </>
        )}
        {areaId !== '' && !loadError && data === null && <p>Lagerorte werden geladen …</p>}
        {areaId !== '' && !loadError && data !== null && data.length === 0 && <p>In diesem Bereich gibt es noch keinen Lagerort.</p>}
        {areaId !== '' && !loadError && data !== null && data.length > 0 && (
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                {canManage && <th scope="col">Aktionen</th>}
              </tr>
            </thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id}>
                  <th scope="row">{l.name}</th>
                  {canManage && (
                    <td data-label="Aktionen">
                      <Button variant="secondary" disabled={busy} aria-label={`Umbenennen: ${l.name}`} onClick={() => { setEditing(l); setEditName(l.name); }}>Umbenennen</Button>{' '}
                      <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${l.name}`} onClick={() => setDeleting(l)}>Löschen</Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
