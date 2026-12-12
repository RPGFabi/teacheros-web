import { Button, Chip, DataTable, type DataTableColumn } from '@hoelzle/react-ui';
import { formatDay } from '../shared/format';
import { statusLabel, statusVariant, type SchoolYear } from '../shared/schoolYear';
import { Hint, LoadError } from '../shared/page/Page';

interface Props {
  /** `null`, solange die Liste noch laedt. */
  years: SchoolYear[] | null;
  loadError: boolean;
  /** Recht `school_years.manage`: nur dann gibt es die Spalte „Aktionen“. */
  canManage: boolean;
  busy: boolean;
  onReload: () => void;
  onOpen: (year: SchoolYear) => void;
  onEdit: (year: SchoolYear) => void;
  onDelete: (year: SchoolYear) => void;
}

/** Die Schuljahre nach Beginn mit Status (Baustein DataTable, auf dem Smartphone eine Karte je Schuljahr). */
export default function SchoolYearList({ years, loadError, canManage, busy, onReload, onOpen, onEdit, onDelete }: Props) {
  if (loadError) {
    return <LoadError message="Die Schuljahre konnten nicht geladen werden." onRetry={onReload} />;
  }
  if (years === null) {
    return <Hint>Schuljahre werden geladen …</Hint>;
  }
  if (years.length === 0) {
    return <Hint>Es gibt noch kein Schuljahr.</Hint>;
  }
  const columns: DataTableColumn<SchoolYear>[] = [
    {
      key: 'name',
      header: 'Schuljahr',
      rowHeader: true,
      label: '',
      cell: (year) => (
        <button type="button" className="link-button" onClick={() => onOpen(year)}>
          {year.name}
        </button>
      )
    },
    { key: 'starts', header: 'Beginn', cell: (year) => formatDay(year.starts_on) },
    { key: 'ends', header: 'Ende', cell: (year) => formatDay(year.ends_on) },
    { key: 'status', header: 'Status', cell: (year) => <Chip variant={statusVariant(year.status)}>{statusLabel(year.status)}</Chip> }
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      header: 'Aktionen',
      cell: (year) => (
        <span className="pw-actions">
          <Button variant="secondary" disabled={busy} aria-label={`Bearbeiten: ${year.name}`} onClick={() => onEdit(year)}>
            Bearbeiten
          </Button>
          <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${year.name}`} onClick={() => onDelete(year)}>
            Löschen
          </Button>
        </span>
      )
    });
  }
  return <DataTable className="pw-table" caption="Liste der Schuljahre" hideCaption columns={columns} rows={years} getRowKey={(year) => year.id} />;
}
