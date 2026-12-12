import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Button, Card, Chip, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { errorCode } from '../api/errors';
import { defaultSchoolYear } from '../shared/schoolYear';
import { Page } from '../shared/page/Page';
import {
  birthDateText,
  decisionOptions,
  decodeCsv,
  describeImportFailure,
  IMPORT_FIELDS,
  IMPORT_STATUS,
  IMPORT_TIMEOUT_MS,
  mappingProblem,
  needsDecision,
  rowHint,
  type ColumnMapping,
  type ImportColumns,
  type ImportDecisions,
  type ImportField,
  type ImportPreview,
  type ImportResult,
  type ImportStatus
} from './csvImport';

const URI = '/api/students/imports';
const STATUS_ORDER: ImportStatus[] = ['new', 'changed', 'unchanged', 'duplicate', 'error'];

interface Props {
  apiClient: AxiosInstance;
  onBack: () => void;
}

/**
 * CSV-Import der Schüler/innen (Ticket #21; Glossar: Schülerimport) in drei Schritten: Datei wählen und Spalten zuordnen,
 * Probelauf mit Entscheidungen zu unklaren Zeilen, Übernahme. Die Datei bleibt im Speicher des Browsers und geht bei jedem
 * Schritt mit; jede Änderung an Datei oder Angaben verwirft den Probelauf.
 */
export default function StudentImport({ apiClient, onBack }: Props) {
  const [content, setContent] = useState('');
  const [file, setFile] = useState<ImportColumns | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({ first_name: null, last_name: null, birth_date: null, class: null });
  const [schoolYearId, setSchoolYearId] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [changesOn, setChangesOn] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [decisions, setDecisions] = useState<ImportDecisions>({});
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [result, setResult] = useState<ImportResult['import'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discardPreview = () => {
    setPreview(null);
    setDecisions({});
    setError(null);
  };

  const attempt = async (fallback: string, work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(describeImportFailure(err, fallback));
      if (errorCode(err) === 'import_outdated') {
        setPreview(null);
        setDecisions({});
      }
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    discardPreview();
    setFile(null);
    if (chosen === undefined) {
      return;
    }
    await attempt('Die Datei konnte nicht gelesen werden. Bitte versuchen Sie es erneut.', async () => {
      const text = decodeCsv(new Uint8Array(await chosen.arrayBuffer()));
      const { data } = await apiClient.post<ImportColumns>(`${URI}/inspect`, { content: text }, { timeout: IMPORT_TIMEOUT_MS });
      setContent(text);
      setFile(data);
      setMapping(data.suggested_mapping);
      setSchoolYearId(defaultSchoolYear(data.school_years)?.id ?? '');
    });
  };

  const body = () => ({
    content,
    mapping,
    ...(mapping.class === null ? {} : { school_year_id: schoolYearId, starts_on: startsOn === '' ? null : startsOn, changes_on: changesOn === '' ? null : changesOn })
  });

  const problem = mappingProblem(mapping) ?? (mapping.class !== null && schoolYearId === '' ? 'Bitte wählen Sie das Schuljahr der Klassen.' : undefined);

  const check = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) {
      return;
    }
    discardPreview();
    await attempt('Die Datei konnte nicht geprüft werden. Bitte versuchen Sie es erneut.', async () => {
      const { data } = await apiClient.post<ImportPreview>(`${URI}/preview`, body(), { timeout: IMPORT_TIMEOUT_MS });
      setPreview(data);
      setOnlyOpen(data.rows.some(needsDecision));
    });
  };

  const commit = async () => {
    if (preview === null) {
      return;
    }
    await attempt('Der Import konnte nicht übernommen werden. Bitte versuchen Sie es erneut; doppelt übernommen wird nichts.', async () => {
      const { data } = await apiClient.post<ImportResult>(`${URI}/${preview.import.id}/commit`, { ...body(), decisions }, { timeout: IMPORT_TIMEOUT_MS });
      setResult(data.import);
    });
  };

  const decide = (line: number, value: string) =>
    setDecisions((current) => {
      const { [line]: _previous, ...rest } = current;
      return value === '' ? rest : { ...rest, [line]: value };
    });

  if (result !== null) {
    return (
      <Page title="Schüler/innen importieren" description="Kontrollierter CSV-Stammdatenimport · Vorschau vor dem Übernehmen">
        <Card className="pw-card">
          <p role="status">
            Import übernommen: {result.created} neu angelegt, {result.changed} geändert, {result.unchanged} unverändert, {result.skipped} übersprungen.
          </p>
          <Button onClick={onBack}>Zur Liste</Button>
        </Card>
      </Page>
    );
  }

  const open = preview === null ? [] : preview.rows.filter((row) => needsDecision(row) && decisions[row.line] === undefined);
  const rows = preview === null ? [] : preview.rows.filter((row) => !onlyOpen || needsDecision(row));
  const columnOptions = [{ value: '', label: 'Keine Spalte' }, ...(file?.columns ?? []).map((name, index) => ({ value: String(index), label: name === '' ? `Spalte ${index + 1}` : name }))];

  return (
    <Page title="Schüler/innen importieren" description="Kontrollierter CSV-Stammdatenimport · Vorschau vor dem Übernehmen" before={<p><Button variant="secondary" disabled={busy} onClick={onBack}>Zurück zur Liste</Button></p>}>
      <Card className="pw-card">
        <h2>1. Datei</h2>
        <FormField label="CSV-Datei" htmlFor="import-file">
          <input id="import-file" type="file" accept=".csv,text/csv,.txt" disabled={busy} onChange={(event) => void chooseFile(event)} />
        </FormField>
        <p>
          Die erste Zeile enthält die Spaltenüberschriften. Wer in der Datei fehlt, bleibt unverändert; der Import löscht und deaktiviert niemanden. Bis zur
          Freigabe durch die Schule bitte nur erfundene Daten verwenden.
        </p>
      </Card>
      {file !== null && (
        <Card className="pw-card">
          <form aria-label="Spalten zuordnen" onSubmit={(event) => void check(event)}>
            <h2>2. Spalten zuordnen</h2>
            <p>{file.row_count === 1 ? '1 Zeile' : `${file.row_count} Zeilen`} mit Daten gefunden.</p>
            {IMPORT_FIELDS.map(({ field, label, required }) => (
              <FormField key={field} label={required ? label : `${label} (optional)`} htmlFor={`import-column-${field}`}>
                <Select
                  id={`import-column-${field}`}
                  value={mapping[field] === null ? '' : String(mapping[field])}
                  disabled={busy}
                  onChange={(event) => {
                    discardPreview();
                    setColumn(field, event.target.value);
                  }}
                  options={columnOptions}
                />
              </FormField>
            ))}
            {mapping.class !== null && (
              <>
                <FormField label="Schuljahr der Klassen" htmlFor="import-school-year">
                  <Select
                    id="import-school-year"
                    value={schoolYearId}
                    disabled={busy}
                    onChange={(event) => {
                      discardPreview();
                      setSchoolYearId(event.target.value);
                    }}
                    options={[{ value: '', label: 'Bitte wählen' }, ...file.school_years.map((year) => ({ value: year.id, label: year.name }))]}
                  />
                </FormField>
                <FormField label="Neue in der Klasse ab (leer: Schuljahresbeginn)" htmlFor="import-starts-on">
                  <TextInput
                    id="import-starts-on"
                    type="date"
                    value={startsOn}
                    disabled={busy}
                    onChange={(event) => {
                      discardPreview();
                      setStartsOn(event.target.value);
                    }}
                  />
                </FormField>
                <FormField label="Klassenwechsel zum (leer: heute)" htmlFor="import-changes-on">
                  <TextInput
                    id="import-changes-on"
                    type="date"
                    value={changesOn}
                    disabled={busy}
                    onChange={(event) => {
                      discardPreview();
                      setChangesOn(event.target.value);
                    }}
                  />
                </FormField>
              </>
            )}
            <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
            <Button type="submit" disabled={busy || problem !== undefined}>Datei prüfen</Button>
          </form>
        </Card>
      )}
      {busy && <p role="status">Bitte warten …</p>}
      {error && <p role="alert">{error}</p>}
      {preview !== null && (
        <Card className="pw-card">
          <h2>3. Vorschau</h2>
          {preview.import.already_imported && <p>Hinweis: Genau diese Datei wurde schon einmal übernommen.</p>}
          <p aria-label="Zusammenfassung">
            {STATUS_ORDER.map((status) => `${preview.rows.filter((row) => row.status === status).length} ${IMPORT_STATUS[status].label}`).join(', ')}
          </p>
          <FormField label="Anzeigen" htmlFor="import-filter">
            <Select
              id="import-filter"
              value={onlyOpen ? 'open' : 'all'}
              onChange={(event) => setOnlyOpen(event.target.value === 'open')}
              options={[
                { value: 'all', label: 'Alle Zeilen' },
                { value: 'open', label: 'Nur Dublettenverdacht und Fehler' }
              ]}
            />
          </FormField>
          {rows.length === 0 ? (
            <p>Keine Zeilen mit Dublettenverdacht oder Fehler.</p>
          ) : (
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Zeile</th>
                  <th scope="col">Name</th>
                  <th scope="col">Geburtsdatum</th>
                  <th scope="col">Klasse</th>
                  <th scope="col">Ergebnis</th>
                  <th scope="col">Hinweis</th>
                  <th scope="col">Entscheidung</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const options = decisionOptions(row);
                  return (
                    <tr key={row.line}>
                      <th scope="row" data-label="Zeile">{row.line}</th>
                      <td data-label="Name">{`${row.last_name}, ${row.first_name}`}</td>
                      <td data-label="Geburtsdatum">{birthDateText(row.birth_date)}</td>
                      <td data-label="Klasse">{row.class_name ?? '–'}</td>
                      <td data-label="Ergebnis">
                        <Chip variant={IMPORT_STATUS[row.status].variant}>{IMPORT_STATUS[row.status].label}</Chip>
                      </td>
                      <td data-label="Hinweis">{rowHint(row, decisions[row.line]) || '–'}</td>
                      <td data-label="Entscheidung" className="cell-stacked">
                        {options.length === 0 ? (
                          '–'
                        ) : (
                          <Select
                            aria-label={`Entscheidung zu Zeile ${row.line}`}
                            value={decisions[row.line] ?? ''}
                            disabled={busy}
                            onChange={(event) => decide(row.line, event.target.value)}
                            options={options}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {open.length > 0 && (
            <p>
              {open.length === 1 ? 'Eine Zeile ist' : `${open.length} Zeilen sind`} noch zu klären.{' '}
              <Button variant="secondary" disabled={busy} onClick={() => setDecisions((current) => ({ ...current, ...Object.fromEntries(open.map((row) => [row.line, 'skip'])) }))}>
                Alle offenen überspringen
              </Button>
            </p>
          )}
          <Button disabled={busy || open.length > 0} onClick={() => void commit()}>Import übernehmen</Button>
        </Card>
      )}
    </Page>
  );

  function setColumn(field: ImportField, value: string) {
    setMapping((current) => ({ ...current, [field]: value === '' ? null : Number(value) }));
  }
}
