import { Button, DataTable, type DataTableColumn } from '@hoelzle/react-ui';
import { SYNC_PENDING_LABEL, statusLabel } from '../account/status';
import { formatDate } from '../shared';
import { personName, type PersonRef } from './persons';
import type { AccountViewerRights } from './viewerRights';

export interface AccountRow {
  id: string;
  email: string | null;
  login_name: string;
  status: 'invited' | 'active' | 'inactive' | string;
  /** ISO 8601 (UTC) oder null, wenn das Konto nie eingeladen wurde. */
  invited_at: string | null;
  /** ISO 8601 (UTC): seit wann das Konto deaktiviert ist; sonst null (Ticket #41). */
  inactive_since?: string | null;
  /** „Abgleich offen“: die Deaktivierung ist dem Anmeldedienst noch nicht gemeldet (Ticket #42). */
  login_sync_pending?: boolean;
  /** „Reset unvollständig“: ein Passwort-Reset ist gestartet, aber vom Anmeldedienst nicht bestätigt (Ticket #30). */
  password_reset_pending?: boolean;
  /** Die Person des Kontos (Ticket #99); null beim Schuladmin. */
  person?: PersonRef | null;
}

interface Props {
  accounts: AccountRow[];
  rights: Pick<AccountViewerRights, 'invite' | 'viewAccess'>;
  busy: boolean;
  onOpen: (account: AccountRow) => void;
  onReinvite: (account: AccountRow) => void;
}

/** Die Kontenliste (Ticket #26): je Konto der Name seiner Person (Ticket #99; „–“ beim Schuladmin), Status und, je nach Rechten, „Rollen und Rechte“ und „Erneut einladen“. */
export default function AccountList({ accounts, rights, busy, onOpen, onReinvite }: Props) {
  const hasActions = rights.invite || rights.viewAccess;
  const columns: DataTableColumn<AccountRow>[] = [
    { key: 'name', header: 'Name', cell: (account) => personName(account.person) },
    { key: 'email', header: 'E-Mail', cell: (account) => account.email ?? '–' },
    { key: 'login', header: 'Anmeldename', cell: (account) => account.login_name },
    {
      key: 'status',
      header: 'Status',
      cell: (account) => (
        <>
          {statusLabel(account.status, account.inactive_since)}
          {account.login_sync_pending && (
            <>
              {' '}
              <small title="Die Deaktivierung ist dem Anmeldedienst noch nicht gemeldet.">{SYNC_PENDING_LABEL}</small>
            </>
          )}
          {account.password_reset_pending && (
            <>
              {' '}
              <small title="Der Passwort-Reset ist vom Anmeldedienst nicht bestätigt; der Zugang bleibt gesperrt.">Reset unvollständig</small>
            </>
          )}
        </>
      )
    },
    { key: 'invited', header: 'Eingeladen am', cell: (account) => formatDate(account.invited_at) }
  ];
  if (hasActions) {
    columns.push({
      key: 'actions',
      header: 'Aktion',
      cell: (account) => (
        <span className="pw-actions">
          {rights.viewAccess && (
            <Button variant="secondary" aria-label={`Rollen und Rechte: ${account.email ?? account.login_name}`} onClick={() => onOpen(account)}>
              Rollen und Rechte
            </Button>
          )}
          {rights.invite && account.status === 'invited' && (
            <Button
              variant="secondary"
              disabled={busy}
              aria-label={`Erneut einladen: ${account.email ?? account.login_name}`}
              onClick={() => onReinvite(account)}
            >
              Erneut einladen
            </Button>
          )}
        </span>
      )
    });
  }
  return <DataTable className="pw-table" caption="Liste der Konten" hideCaption columns={columns} rows={accounts} getRowKey={(account) => account.id} />;
}
