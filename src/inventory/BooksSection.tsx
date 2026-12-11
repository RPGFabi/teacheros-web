import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, ConfirmDialog, FormField, TextInput } from '@hoelzle/react-ui';
import { useResource } from '../shared/useResource';
import BookTitleDetail from './BookTitleDetail';
import CopyImportPanel from './CopyImportPanel';
import Pager from './Pager';
import { describeBooksFailure, MAX_BOOK_TITLE_LENGTH, titleFormProblem, type BookTitle, type BooksAction } from './books';
import { PER_PAGE, type Area, type Paged } from './inventory';
import type { InventoryContext } from './sections';

/** Die Bücherverwaltung des Kontexts: der eine Bereich der Art `books`, den das Konto sieht (oder `undefined`). */
export function booksArea(areas: Area[]): Area | undefined {
  return areas.find((a) => a.kind === 'books');
}

/**
 * Abschnitt „Bücher“ (Ticket #88, Glossar: Buchtitel, Exemplar, Bücherverwaltung): die Buchtitel der Bücherverwaltung mit der Zahl
 * ihrer Exemplare, Suche (Titel, ISBN) und Seiten. Wer die Bücherverwaltung verantwortet (`access.manage_content`), legt Buchtitel
 * an, benennt sie um, löscht sie, solange es keine Exemplare gibt, und übernimmt vorhandene Exemplare per CSV. Ein Buchtitel
 * öffnet seine Exemplare ({@link BookTitleDetail}): viele auf einmal erzeugen, Strichcodes vorhandener Bücher scannen,
 * Etikettenbogen drucken. Entschieden wird in der API, hier wird nur danach ausgeblendet.
 */
export default function BooksSection({ apiClient, areas }: InventoryContext) {
  const books = booksArea(areas);
  const canManage = books?.access.manage_content ?? false;
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<BookTitle | null>(null);
  const [deleting, setDeleting] = useState<BookTitle | null>(null);

  const fetchTitles = useCallback(async () => {
    const params: Record<string, unknown> = { page, per_page: PER_PAGE };
    if (query !== '') params.q = query;
    return (await apiClient.get<{ titles: BookTitle[] } & Paged>('/api/inventory/books/titles', { params })).data;
  }, [apiClient, query, page]);
  const { data, loadError, reload, busy, notice, error, run } = useResource<{ titles: BookTitle[] } & Paged, BooksAction>(fetchTitles, describeBooksFailure);

  if (books === undefined) {
    return <Card><p>Es gibt keine Bücherverwaltung, die Sie sehen dürfen.</p></Card>;
  }
  if (openId !== null) {
    return <BookTitleDetail apiClient={apiClient} titleId={openId} canManage={canManage} onBack={() => { setOpenId(null); void reload(); }} />;
  }

  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  return (
    <>
      {canManage && <TitleCreateForm apiClient={apiClient} busy={busy} run={run} />}
      {canManage && editing && (
        <TitleEditForm
          key={editing.id}
          title={editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={async (body) => {
            const ok = await run('title_update', async () => {
              await apiClient.post(`/api/inventory/books/titles/${editing.id}/update`, body);
              return `Buchtitel ${String(body.title)} gespeichert.`;
            });
            if (ok) setEditing(null);
          }}
        />
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Buchtitel „${deleting?.title ?? ''}“ löschen?`}
        description="Der Buchtitel wird endgültig gelöscht. Das geht nur, solange es keine Exemplare dazu gibt."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) {
            void run('title_delete', async () => {
              await apiClient.post(`/api/inventory/books/titles/${target.id}/delete`);
              return `Buchtitel ${target.title} gelöscht.`;
            });
          }
        }}
        onCancel={() => setDeleting(null)}
      />
      <Card>
        <form aria-label="Buchtitel suchen" onSubmit={search}>
          <FormField label="Suche" htmlFor="title-search">
            <TextInput id="title-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Titel oder ISBN" />
          </FormField>
          <Button type="submit">Suchen</Button>
        </form>
        {loadError && (
          <>
            <p role="alert">Die Buchtitel konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Buchtitel werden geladen …</p>}
        {!loadError && data !== null && data.titles.length === 0 && <p>Es gibt keine passenden Buchtitel.</p>}
        {!loadError && data !== null && data.titles.length > 0 && (
          <>
            <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Buchtitel" onPage={setPage} />
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Titel</th>
                  <th scope="col">ISBN</th>
                  <th scope="col">Exemplare</th>
                  <th scope="col">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {data.titles.map((title) => (
                  <tr key={title.id}>
                    <th scope="row">{title.title}</th>
                    <td data-label="ISBN">{title.isbn ?? '–'}</td>
                    <td data-label="Exemplare">
                      {title.copies.present} vorhanden
                      {title.copies.discarded > 0 && <small>, {title.copies.discarded} ausgetragen</small>}
                    </td>
                    <td data-label="Aktionen">
                      <Button variant="secondary" aria-label={`Exemplare öffnen: ${title.title}`} onClick={() => setOpenId(title.id)}>Exemplare</Button>
                      {canManage && (
                        <>
                          {' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Bearbeiten: ${title.title}`} onClick={() => setEditing(title)}>Bearbeiten</Button>{' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${title.title}`} onClick={() => setDeleting(title)}>Löschen</Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Card>
      {canManage && <CopyImportPanel apiClient={apiClient} onImported={() => void reload()} />}
    </>
  );
}

type Run = (action: BooksAction, write: () => Promise<string>) => Promise<boolean>;

function TitleCreateForm({ apiClient, busy, run }: { apiClient: InventoryContext['apiClient']; busy: boolean; run: Run }) {
  const [title, setTitle] = useState('');
  const [isbn, setIsbn] = useState('');
  const problem = titleFormProblem(title, isbn);
  const hint = title !== '' || isbn !== '' ? problem : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined) return;
    const ok = await run('title_create', async () => {
      await apiClient.post('/api/inventory/books/titles', { title: title.trim(), isbn: isbn.trim() === '' ? null : isbn.trim() });
      return `Buchtitel ${title.trim()} angelegt.`;
    });
    if (ok) {
      setTitle('');
      setIsbn('');
    }
  };

  return (
    <Card>
      <form aria-label="Buchtitel anlegen" onSubmit={(event) => void submit(event)}>
        <h2>Buchtitel anlegen</h2>
        <FormField label="Titel" htmlFor="title-create-title">
          <TextInput id="title-create-title" value={title} maxLength={MAX_BOOK_TITLE_LENGTH * 2} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Mathe 7" />
        </FormField>
        <FormField label="ISBN (optional)" htmlFor="title-create-isbn">
          <TextInput id="title-create-isbn" value={isbn} onChange={(e) => setIsbn(e.target.value)} placeholder="z. B. 978-3-16-148410-0" />
        </FormField>
        <p>Die ISBN gehört zum Buchtitel, nicht zum einzelnen Exemplar. Die Exemplare legen Sie danach beim Buchtitel an.</p>
        <p aria-live="polite">{hint !== undefined && <span role="alert">{hint}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Anlegen</Button>
      </form>
    </Card>
  );
}

function TitleEditForm({ title, busy, onSave, onCancel }: { title: BookTitle; busy: boolean; onSave: (body: { title: string; isbn: string | null }) => void; onCancel: () => void }) {
  const [name, setName] = useState(title.title);
  const [isbn, setIsbn] = useState(title.isbn ?? '');
  const problem = titleFormProblem(name, isbn);

  return (
    <Card>
      <form
        aria-label="Buchtitel bearbeiten"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) onSave({ title: name.trim(), isbn: isbn.trim() === '' ? null : isbn.trim() });
        }}
      >
        <h2>Buchtitel {title.title} bearbeiten</h2>
        <p>Die Exemplare heißen wie der Buchtitel; eine Umbenennung gilt für alle.</p>
        <FormField label="Titel" htmlFor="title-edit-title">
          <TextInput id="title-edit-title" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="ISBN (optional)" htmlFor="title-edit-isbn">
          <TextInput id="title-edit-isbn" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
        </FormField>
        <p aria-live="polite">{problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Speichern</Button>{' '}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
      </form>
    </Card>
  );
}
