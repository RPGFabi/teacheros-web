import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeClient, type FakeCall } from '../test/fakeHttp';
import StudentImport from './StudentImport';
import { changeText, decodeCsv, describeImportFailure, mappingProblem, type ImportRow } from './csvImport';

const CSV = 'Vorname;Nachname;Geburtsdatum;Klasse\nDora;Neu;;7a\n';
const MAPPING = { first_name: 0, last_name: 1, birth_date: 2, class: 3 };
const YEAR = { id: 'y1', name: '2026/27', starts_on: '2026-09-01', ends_on: '2027-07-31', status: 'running' };

const row = (line: number, status: ImportRow['status'], extra: Partial<ImportRow> = {}): ImportRow => ({
  line,
  status,
  first_name: `Vor${line}`,
  last_name: `Nach${line}`,
  birth_date: null,
  class_name: '7a',
  message: null,
  student_id: null,
  changes: [],
  candidates: [],
  ...extra
});

const CANDIDATE = { id: 's9', first_name: 'Vor4', last_name: 'Nach4', birth_date: null, status: 'active' as const, changes: [{ type: 'birth_date_added' as const, to: '2014-01-05' }] };

type Routes = Parameters<typeof fakeClient>[0];

function setup(rows: ImportRow[], extra: Routes = {}) {
  const onBack = vi.fn();
  const { client, calls } = fakeClient({
    'POST /api/students/imports/inspect': { data: { columns: ['Vorname', 'Nachname', 'Geburtsdatum', 'Klasse'], row_count: rows.length, suggested_mapping: MAPPING, school_years: [YEAR] } },
    'POST /api/students/imports/preview': { data: { import: { id: 'i1', already_imported: false }, rows } },
    'POST /api/students/imports/i1/commit': { data: { import: { id: 'i1', created: 1, changed: 1, unchanged: 0, skipped: 1 } } },
    ...extra
  });
  render(<StudentImport apiClient={client} onBack={onBack} />);
  return { onBack, to: (path: string): FakeCall[] => calls.filter((c) => c.url === `/api/students/imports/${path}`) };
}

async function checkFile() {
  await userEvent.upload(screen.getByLabelText('CSV-Datei'), new File([CSV], 'klasse.csv', { type: 'text/csv' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Datei prüfen' }));
  await screen.findByRole('heading', { name: '3. Vorschau' });
}

describe('Schuelerimport: Ablauf', () => {
  it('schlaegt die Spalten vor, zeigt die Vorschau und uebernimmt', async () => {
    const { to, onBack } = setup([row(2, 'new'), row(3, 'changed', { changes: [{ type: 'class_changed', from: '7a', to: '7b', on: '2026-12-11' }] })]);
    await checkFile();

    expect(to('inspect')[0].data).toEqual({ content: CSV });
    expect(to('preview')[0].data).toEqual({ content: CSV, mapping: MAPPING, school_year_id: 'y1', starts_on: null, changes_on: null });
    expect(screen.getByLabelText('Zusammenfassung')).toHaveTextContent('1 neu, 1 geändert, 0 unverändert, 0 Dublettenverdacht, 0 Fehler');
    expect(screen.getByText('Klassenwechsel 7a → 7b ab 11.12.2026')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Import übernehmen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('1 neu angelegt, 1 geändert, 0 unverändert, 1 übersprungen');
    expect(to('i1/commit')[0].data).toMatchObject({ content: CSV, mapping: MAPPING, decisions: {} });
    await userEvent.click(screen.getByRole('button', { name: 'Zur Liste' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('verlangt fuer Dublettenverdacht und Fehler eine Entscheidung', async () => {
    const { to } = setup([row(2, 'new'), row(4, 'duplicate', { message: 'Verdacht.', candidates: [CANDIDATE] }), row(5, 'error', { message: 'Kaputt.', birth_date: 'gestern' })]);
    await checkFile();

    // Zuerst nur, was zu klaeren ist.
    expect(screen.getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['4', '5']);
    expect(screen.getByText('gestern')).toBeInTheDocument();
    const commit = screen.getByRole('button', { name: 'Import übernehmen' });
    expect(commit).toBeDisabled();

    const choice = screen.getByLabelText('Entscheidung zu Zeile 4');
    expect(within(choice).getAllByRole('option').map((o) => o.textContent)).toEqual(['Bitte wählen', 'Ist Nach4, Vor4 (ohne Geburtsdatum)', 'Neu anlegen', 'Überspringen']);
    await userEvent.selectOptions(choice, 's9');
    expect(screen.getByText('Verdacht. Änderung: Geburtsdatum 05.01.2014 nachtragen')).toBeInTheDocument();
    expect(commit).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Alle offenen überspringen' }));
    expect(commit).toBeEnabled();

    await userEvent.click(commit);
    await waitFor(() => expect(to('i1/commit')).toHaveLength(1));
    expect(to('i1/commit')[0].data).toMatchObject({ decisions: { 4: 's9', 5: 'skip' } });
  });

  it('verwirft die Vorschau, wenn sich die Zuordnung aendert, und schickt ohne Klasse kein Schuljahr', async () => {
    const { to } = setup([row(2, 'new')]);
    await checkFile();

    await userEvent.selectOptions(screen.getByLabelText('Klasse (optional)'), '');
    expect(screen.queryByRole('heading', { name: '3. Vorschau' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Schuljahr der Klassen')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Datei prüfen' }));
    await screen.findByRole('heading', { name: '3. Vorschau' });
    expect(to('preview')[1].data).toEqual({ content: CSV, mapping: { ...MAPPING, class: null } });
  });

  it('zeigt die Meldung der API und behaelt Vorschau und Entscheidungen', async () => {
    setup([row(2, 'new')], { 'POST /api/students/imports/i1/commit': { status: 409, data: { code: 'import_rows_failed', error: 'Zeile 2: geht nicht.' } } });
    await checkFile();
    await userEvent.click(screen.getByRole('button', { name: 'Import übernehmen' }));

    expect(await screen.findByText('Zeile 2: geht nicht.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '3. Vorschau' })).toBeInTheDocument();
  });

  it('verlangt nach einer Aenderung am Bestand einen neuen Probelauf', async () => {
    setup([row(2, 'new')], { 'POST /api/students/imports/i1/commit': { status: 409, data: { code: 'import_outdated', error: 'Bitte neu prüfen.' } } });
    await checkFile();
    await userEvent.click(screen.getByRole('button', { name: 'Import übernehmen' }));

    expect(await screen.findByText('Bitte neu prüfen.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '3. Vorschau' })).not.toBeInTheDocument();
  });

  it('zeigt, warum eine Datei nicht lesbar ist', async () => {
    setup([], { 'POST /api/students/imports/inspect': { status: 422, data: { code: 'import_file_invalid', error: 'Die Datei enthält keine Zeilen.' } } });
    await userEvent.upload(screen.getByLabelText('CSV-Datei'), new File(['x'], 'x.csv', { type: 'text/csv' }));

    expect(await screen.findByText('Die Datei enthält keine Zeilen.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Datei prüfen' })).not.toBeInTheDocument();
  });
});

describe('Schuelerimport: Hilfen', () => {
  it('liest UTF-8 und, wenn es keines ist, Windows-1252', () => {
    expect(decodeCsv(new TextEncoder().encode('Jörg'))).toBe('Jörg');
    expect(decodeCsv(new Uint8Array([0x4a, 0xf6, 0x72, 0x67]))).toBe('Jörg');
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x4a, 0x00, 0xf6, 0x00]))).toBe('Jö');
  });

  it('prueft die Zuordnung', () => {
    expect(mappingProblem({ ...MAPPING, last_name: null })).toBeDefined();
    expect(mappingProblem({ ...MAPPING, class: 0 })).toBeDefined();
    expect(mappingProblem({ ...MAPPING, birth_date: null, class: null })).toBeUndefined();
  });

  it('nennt den Beginn ohne Tag Schuljahresbeginn', () => {
    expect(changeText({ type: 'class_joined', to: '7a', on: null })).toBe('Klasse 7a ab Schuljahresbeginn');
  });

  it('faellt ohne Antwort der API auf den allgemeinen Text zurueck', () => {
    expect(describeImportFailure(new Error('Network'), 'Allgemein')).toBe('Allgemein');
    expect(describeImportFailure({ response: { data: { code: 'forbidden', error: 'Forbidden' } } }, 'Allgemein')).toContain('Recht');
  });
});
