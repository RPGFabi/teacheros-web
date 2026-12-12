import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, Chip, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import { useResource } from '../shared/useResource';
import AccountPicker from './AccountPicker';
import {
  areaFormProblem,
  describeInventoryFailure,
  KIND_LABEL,
  MAX_AREA_NAME_LENGTH,
  SCOPE_LABEL,
  SCOPES,
  type AccountRef,
  type Area,
  type AreaKind,
  type InventoryAction,
  type Scope
} from './inventory';
import type { InventoryContext } from './sections';

const SCOPE_OPTIONS = SCOPES.map((s) => ({ value: s, label: SCOPE_LABEL[s] }));

/**
 * Abschnitt „Inventarbereiche“ (Ticket #86, Glossar: Inventarbereich, Bereichsverantwortliche/r): die Bereiche mit Sichtbarkeit,
 * Entnahmerecht und Verantwortlichen. Mit `inventory.manage` legt die Verwaltung Bereiche an (auch die eine Bücherverwaltung),
 * stellt Sichtbarkeit und Entnahmerecht ein (alle Lehrkräfte, ausgewählte Konten, nur Verantwortliche), setzt Verantwortliche und
 * ausgewählte Konten und löscht leere Bereiche. Das Entnahmerecht ist nie weiter als die Sichtbarkeit. Die Verwaltung sieht alle
 * Bereiche; den Inhalt sieht und pflegt sie nur, wo sie selbst verantwortlich ist (sie kann sich selbst einsetzen).
 */
export default function AreasSection({ apiClient, areas, canManage, reloadAreas }: InventoryContext) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AreaKind>('general');
  const [visibility, setVisibility] = useState<Scope>('teachers');
  const [withdrawal, setWithdrawal] = useState<Scope>('teachers');
  const [editing, setEditing] = useState<Area | null>(null);
  const [deleting, setDeleting] = useState<Area | null>(null);

  const fetchAccounts = useCallback(
    async () => (canManage ? (await apiClient.get<{ accounts: AccountRef[] }>('/api/inventory/accounts')).data.accounts : []),
    [apiClient, canManage]
  );
  const { data: accounts } = useResource<AccountRef[]>(fetchAccounts);

  // Schreibzugriffe laden danach die Bereiche des Portals neu, auch nach einem Fehler.
  const fetchNothing = useCallback(async () => null, []);
  const { busy, notice, error, run: runRaw } = useResource<null, InventoryAction>(fetchNothing, describeInventoryFailure);
  const run = async (action: InventoryAction, write: () => Promise<string>) => {
    const ok = await runRaw(action, write);
    await reloadAreas();
    return ok;
  };

  const problem = areaFormProblem(name, visibility, withdrawal);
  const hint = name !== '' ? problem : undefined;
  const current = editing ? (areas.find((a) => a.id === editing.id) ?? null) : null;

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) return;
    const ok = await run('area_create', async () => {
      await apiClient.post('/api/inventory/areas', { name: name.trim(), kind, visibility, withdrawal });
      return `Inventarbereich ${name.trim()} angelegt.`;
    });
    if (ok) {
      setName('');
      setKind('general');
      setVisibility('teachers');
      setWithdrawal('teachers');
    }
  };

  const post = (action: InventoryAction, area: Area, path: string, success: string, body?: object) =>
    run(action, async () => {
      await apiClient.post(`/api/inventory/areas/${area.id}/${path}`, body);
      return success;
    });

  return (
    <>
      {canManage && (
        <Card>
          <form aria-label="Inventarbereich anlegen" onSubmit={(event) => void create(event)}>
            <h2>Inventarbereich anlegen</h2>
            <FormField label="Name" htmlFor="area-create-name">
              <TextInput id="area-create-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Chemie" />
            </FormField>
            <FormField label="Art" htmlFor="area-create-kind">
              <Select
                id="area-create-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as AreaKind)}
                options={[
                  { value: 'general', label: KIND_LABEL.general },
                  { value: 'books', label: KIND_LABEL.books }
                ]}
              />
            </FormField>
            <FormField label="Wer sieht den Bereich?" htmlFor="area-create-visibility">
              <Select id="area-create-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as Scope)} options={SCOPE_OPTIONS} />
            </FormField>
            <FormField label="Wer darf entnehmen?" htmlFor="area-create-withdrawal">
              <Select id="area-create-withdrawal" value={withdrawal} onChange={(e) => setWithdrawal(e.target.value as Scope)} options={SCOPE_OPTIONS} />
            </FormField>
            <p>
              Die Art lässt sich später nicht ändern. Die Bücherverwaltung gibt es höchstens einmal je Schule. Verantwortliche setzen Sie nach dem Anlegen.
              Wer entnehmen darf, muss den Bereich auch sehen dürfen.
            </p>
            <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
            <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
          </form>
        </Card>
      )}
      {canManage && current && (
        <AreaEditCard
          key={current.id}
          area={current}
          accounts={accounts ?? []}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSettings={(body) => post('area_update', current, 'update', `Inventarbereich ${current.name} gespeichert.`, body)}
          onResponsibles={(ids) => post('area_accounts', current, 'responsibles', `Verantwortliche von ${current.name} gespeichert.`, { account_ids: ids })}
          onSelected={(ids) => post('area_accounts', current, 'selected-accounts', `Ausgewählte Konten von ${current.name} gespeichert.`, { account_ids: ids })}
        />
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Inventarbereich ${deleting?.name ?? ''} löschen?`}
        description="Der Bereich wird endgültig gelöscht. Das geht nur, solange nichts darin liegt (Lagerorte, Einzelstücke, Bestände)."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) void post('area_delete', target, 'delete', `Inventarbereich ${target.name} gelöscht.`);
        }}
        onCancel={() => setDeleting(null)}
      />
      <Card>
        {areas.length === 0 && <p>{canManage ? 'Es gibt noch keinen Inventarbereich.' : 'Es gibt keinen Inventarbereich, den Sie sehen.'}</p>}
        {areas.length > 0 && (
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Sichtbar für</th>
                <th scope="col">Entnahme für</th>
                <th scope="col">Verantwortliche</th>
                {canManage && <th scope="col">Aktionen</th>}
              </tr>
            </thead>
            <tbody>
              {areas.map((a) => (
                <tr key={a.id}>
                  <th scope="row">
                    {a.name}
                    {a.kind === 'books' && (
                      <>
                        {' '}
                        <Chip variant="neutral">Bücherverwaltung</Chip>
                      </>
                    )}
                  </th>
                  <td data-label="Sichtbar für">{SCOPE_LABEL[a.visibility]}</td>
                  <td data-label="Entnahme für">{SCOPE_LABEL[a.withdrawal]}</td>
                  <td data-label="Verantwortliche">{a.responsibles.length === 0 ? '–' : a.responsibles.map((r) => r.login_name).join(', ')}</td>
                  {canManage && (
                    <td data-label="Aktionen">
                      <Button variant="secondary" disabled={busy} aria-label={`Bearbeiten: ${a.name}`} onClick={() => setEditing(a)}>Bearbeiten</Button>{' '}
                      <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${a.name}`} onClick={() => setDeleting(a)}>Löschen</Button>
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

function AreaEditCard({
  area,
  accounts,
  busy,
  onSettings,
  onResponsibles,
  onSelected,
  onCancel
}: {
  area: Area;
  accounts: AccountRef[];
  busy: boolean;
  onSettings: (body: object) => Promise<boolean>;
  onResponsibles: (ids: string[]) => Promise<boolean>;
  onSelected: (ids: string[]) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(area.name);
  const [visibility, setVisibility] = useState<Scope>(area.visibility);
  const [withdrawal, setWithdrawal] = useState<Scope>(area.withdrawal);
  const problem = areaFormProblem(name, visibility, withdrawal);
  const changed = name.trim() !== area.name || visibility !== area.visibility || withdrawal !== area.withdrawal;

  return (
    <Card>
      <h2>Inventarbereich {area.name} bearbeiten</h2>
      <form
        aria-label="Inventarbereich bearbeiten"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined && changed) void onSettings({ name: name.trim(), visibility, withdrawal });
        }}
      >
        <FormField label="Name" htmlFor="area-edit-name">
          <TextInput id="area-edit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_AREA_NAME_LENGTH * 2} />
        </FormField>
        <FormField label="Wer sieht den Bereich?" htmlFor="area-edit-visibility">
          <Select id="area-edit-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as Scope)} options={SCOPE_OPTIONS} />
        </FormField>
        <FormField label="Wer darf entnehmen?" htmlFor="area-edit-withdrawal">
          <Select id="area-edit-withdrawal" value={withdrawal} onChange={(e) => setWithdrawal(e.target.value as Scope)} options={SCOPE_OPTIONS} />
        </FormField>
        <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined || !changed}>Einstellungen speichern</Button>
      </form>
      <AccountPicker legend="Verantwortliche" selectable={accounts} current={area.responsibles} busy={busy} onSave={(ids) => void onResponsibles(ids)} />
      <AccountPicker legend="Ausgewählte Konten" selectable={accounts} current={area.selected_accounts ?? []} busy={busy} onSave={(ids) => void onSelected(ids)} />
      <p>Ausgewählte Konten gelten, wo Sichtbarkeit oder Entnahmerecht „Ausgewählte Konten“ heißt. Sie können sich auch selbst als verantwortlich eintragen.</p>
      <Button type="button" variant="secondary" onClick={onCancel}>Schließen</Button>
    </Card>
  );
}
