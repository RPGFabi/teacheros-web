import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Button, Card, Chip, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import CopyAdoptPanel from './CopyAdoptPanel';
import CopyLoanHistory from './CopyLoanHistory';
import LabelSheet, { type LabelData } from './LabelSheet';
import Pager from './Pager';
import { copiesQuantityProblem, describeBooksFailure, MAX_COPIES_AT_ONCE, newRequestId, type BookTitle, type BooksAction, type Copy } from './books';
import { MAX_REASON_LENGTH, PER_PAGE, requiredTextProblem, type Paged } from './inventory';

type StatusFilter = 'present' | 'discarded' | 'all';

const ORIGIN_LABEL: Record<Copy['origin'], string> = { generated: 'neu erzeugt', imported: 'per CSV übernommen', scanned: 'gescannt' };

const labelOf = (copy: Copy): LabelData => ({ number: copy.number, title: copy.title.title });

/**
 * Ein Buchtitel mit seinen Exemplaren (Ticket #88, Glossar: Exemplar). Alle sehen die Exemplare mit Nummer, Lagerort und Status und
 * können den Etikettenbogen der angezeigten Exemplare drucken. Wer die Bücherverwaltung verantwortet, erzeugt viele Exemplare auf
 * einmal (eine Handlung mit fortlaufenden Nummern; ein Doppelklick erzeugt nichts doppelt), bietet danach den Etikettenbogen genau
 * dieser Exemplare an, übernimmt vorhandene Bücher per Scan ({@link CopyAdoptPanel}) und trägt Exemplare aus, holt sie zurück
 * oder löscht sie, solange sie nie benutzt wurden (die Endpunkte der Einzelstücke).
 */
export default function BookTitleDetail({ apiClient, titleId, canManage, onBack }: { apiClient: AxiosInstance; titleId: string; canManage: boolean; onBack: () => void }) {
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('present');
  const [page, setPage] = useState(1);
  const [discarding, setDiscarding] = useState<Copy | null>(null);
  const [deleting, setDeleting] = useState<Copy | null>(null);
  const [labels, setLabels] = useState<LabelData[] | null>(null);
  const [history, setHistory] = useState<Copy | null>(null);
  const [created, setCreated] = useState<Copy[] | null>(null);

  const fetchTitle = useCallback(async () => (await apiClient.get<{ title: BookTitle }>(`/api/inventory/books/titles/${titleId}`)).data.title, [apiClient, titleId]);
  const { data: title, loadError: titleError, reload: reloadTitle } = useResource<BookTitle>(fetchTitle);

  const fetchCopies = useCallback(async () => {
    const params: Record<string, unknown> = { title_id: titleId, status, page, per_page: PER_PAGE };
    if (query !== '') params.q = query;
    return (await apiClient.get<{ copies: Copy[] } & Paged>('/api/inventory/books/copies', { params })).data;
  }, [apiClient, titleId, query, status, page]);
  const { data, loadError, reload, busy, notice, error, run: runRaw } = useResource<{ copies: Copy[] } & Paged, BooksAction>(fetchCopies, describeBooksFailure);
  const run: typeof runRaw = async (action, write) => {
    const ok = await runRaw(action, write);
    await reloadTitle();
    return ok;
  };
  const refresh = () => {
    void reload();
    void reloadTitle();
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(searchText.trim());
  };

  const act = (action: BooksAction, copy: Copy, path: string, success: string, body?: object) =>
    run(action, async () => {
      await apiClient.post(`/api/inventory/items/${copy.id}/${path}`, body);
      return success;
    });

  return (
    <>
      <p>
        <Button variant="secondary" onClick={onBack}>Zurück zu den Buchtiteln</Button>
      </p>
      {titleError && <p role="alert">Der Buchtitel konnte nicht geladen werden oder es gibt ihn nicht mehr.</p>}
      {title && (
        <Card>
          <h2>{title.title}</h2>
          <p>
            {title.isbn !== null ? `ISBN ${title.isbn}. ` : 'Ohne ISBN. '}
            {title.copies.present} Exemplare vorhanden
            {title.copies.discarded > 0 && `, ${title.copies.discarded} ausgetragen`}.
          </p>
        </Card>
      )}
      {canManage && title && (
        <CopiesCreateForm
          key={title.id}
          apiClient={apiClient}
          title={title}
          onCreated={(copies) => {
            setCreated(copies);
            setPage(1);
            setStatus('present');
            refresh();
          }}
        />
      )}
      {created !== null && (
        <Card>
          <section aria-label="Neue Exemplare">
            <p role="status">
              {created.length} {created.length === 1 ? 'Exemplar' : 'Exemplare'} mit den Nummern {created[0].number} bis {created[created.length - 1].number}.
            </p>
            <Button onClick={() => setLabels(created.map(labelOf))}>Etikettenbogen für diese {created.length} Exemplare</Button>{' '}
            <Button variant="secondary" onClick={() => setCreated(null)}>Ausblenden</Button>
          </section>
        </Card>
      )}
      {canManage && <CopyAdoptPanel apiClient={apiClient} titleId={titleId} onAdopted={refresh} />}
      {discarding && (
        <DiscardForm
          key={discarding.id}
          copy={discarding}
          busy={busy}
          onCancel={() => setDiscarding(null)}
          onSave={async (body) => {
            if (await act('discard', discarding, 'discard', `Exemplar ${discarding.number} ausgetragen.`, body)) setDiscarding(null);
          }}
        />
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={`Exemplar ${deleting?.number ?? ''} löschen?`}
        description="Das Exemplar wird endgültig gelöscht. Seine Nummer wird nie wieder vergeben. Wurde es schon benutzt, lässt es sich nur austragen."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) void act('delete', target, 'delete', `Exemplar ${target.number} gelöscht.`);
        }}
        onCancel={() => setDeleting(null)}
      />
      <Card>
        <form aria-label="Exemplare suchen" onSubmit={search}>
          <FormField label="Suche" htmlFor="copy-search">
            <TextInput id="copy-search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Nummer" />
          </FormField>
          <FormField label="Status" htmlFor="copy-status-filter">
            <Select
              id="copy-status-filter"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value as StatusFilter);
              }}
              options={[
                { value: 'present', label: 'Vorhanden' },
                { value: 'discarded', label: 'Ausgetragen' },
                { value: 'all', label: 'Alle' }
              ]}
            />
          </FormField>
          <Button type="submit">Suchen</Button>
        </form>
        {loadError && (
          <>
            <p role="alert">Die Exemplare konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Exemplare werden geladen …</p>}
        {!loadError && data !== null && data.copies.length === 0 && <p>Es gibt keine passenden Exemplare.</p>}
        {!loadError && data !== null && data.copies.length > 0 && (
          <>
            <Pager page={data.page} total={data.total} perPage={data.per_page} noun="Exemplare" onPage={setPage} />
            <p>
              <Button variant="secondary" onClick={() => setLabels(data.copies.map(labelOf))}>Etikettenbogen dieser Seite ({data.copies.length})</Button>
            </p>
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Nummer</th>
                  <th scope="col">Lagerort</th>
                  <th scope="col">Herkunft</th>
                  <th scope="col">Status</th>
                  <th scope="col">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {data.copies.map((copy) => (
                  <tr key={copy.id}>
                    <th scope="row">{copy.number}</th>
                    <td data-label="Lagerort">{copy.location?.name ?? '–'}</td>
                    <td data-label="Herkunft">{ORIGIN_LABEL[copy.origin]}</td>
                    <td data-label="Status">
                      {copy.status === 'discarded' ? (
                        <>
                          <Chip variant="neutral">Ausgetragen</Chip>{' '}
                          <small>am {formatDay(copy.discarded_on ?? '')}: {copy.discard_reason}</small>
                        </>
                      ) : (
                        'Vorhanden'
                      )}
                    </td>
                    <td data-label="Aktionen">
                      <Button variant="secondary" aria-label={`Etikett drucken: ${copy.number}`} onClick={() => setLabels([labelOf(copy)])}>Etikett</Button>
                      {canManage && (
                        <>
                          {' '}
                          <Button variant="secondary" aria-label={`Ausleihhistorie: ${copy.number}`} onClick={() => setHistory(copy)}>Ausleihen</Button>
                        </>
                      )}
                      {canManage && (
                        <>
                          {' '}
                          {copy.status === 'discarded' ? (
                            <Button variant="secondary" disabled={busy} aria-label={`Zurückholen: ${copy.number}`} onClick={() => void act('restore', copy, 'restore', `Exemplar ${copy.number} zurückgeholt.`)}>Zurückholen</Button>
                          ) : (
                            <Button variant="secondary" disabled={busy} aria-label={`Austragen: ${copy.number}`} onClick={() => setDiscarding(copy)}>Austragen</Button>
                          )}{' '}
                          <Button variant="secondary" disabled={busy} aria-label={`Löschen: ${copy.number}`} onClick={() => setDeleting(copy)}>Löschen</Button>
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
      {history !== null && <CopyLoanHistory key={history.id} apiClient={apiClient} copy={history} onClose={() => setHistory(null)} />}
      {labels !== null && <LabelSheet labels={labels} onClose={() => setLabels(null)} />}
    </>
  );
}

/**
 * Viele Exemplare auf einmal erzeugen. Die Kennung der Anfrage entsteht mit dem Formular und gilt für jeden Versuch, bis einer
 * gelang: ein Doppelklick oder ein erneutes Senden nach einem Netzfehler erzeugt nichts doppelt (die API antwortet mit denselben
 * Exemplaren). Während der Anfrage ist der Knopf gesperrt.
 */
function CopiesCreateForm({ apiClient, title, onCreated }: { apiClient: AxiosInstance; title: BookTitle; onCreated: (copies: Copy[]) => void }) {
  const [quantity, setQuantity] = useState('30');
  const [requestId, setRequestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const problem = copiesQuantityProblem(quantity);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem !== undefined || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiClient.post<{ copies: Copy[]; replayed: boolean }>(`/api/inventory/books/titles/${title.id}/copies`, { quantity: Number(quantity.trim()), request_id: requestId });
      setRequestId(newRequestId());
      onCreated(data.copies);
    } catch (err) {
      setError(describeBooksFailure(err, 'copies_create'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Card>
      <form aria-label="Exemplare erzeugen" onSubmit={(event) => void submit(event)}>
        <h2>Neue Exemplare erzeugen</h2>
        <FormField label={`Anzahl (höchstens ${MAX_COPIES_AT_ONCE})`} htmlFor="copies-quantity">
          <TextInput id="copies-quantity" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </FormField>
        <p>Die Nummern vergibt das Inventar fortlaufend aus der gemeinsamen Reihe. Danach können Sie den Etikettenbogen dieser Exemplare drucken.</p>
        <p aria-live="polite">{quantity !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
        {error && <p role="alert">{error}</p>}
        <Button type="submit" disabled={busy || problem !== undefined}>Exemplare erzeugen</Button>
      </form>
    </Card>
  );
}

function DiscardForm({ copy, busy, onSave, onCancel }: { copy: Copy; busy: boolean; onSave: (body: object) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const problem = requiredTextProblem(reason, 'einen Grund', MAX_REASON_LENGTH);
  return (
    <Card>
      <form
        aria-label="Exemplar austragen"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) onSave({ reason: reason.trim() });
        }}
      >
        <h2>Exemplar {copy.number} austragen</h2>
        <p>Ausgetragen bleibt es mit seiner Historie auffindbar und lässt sich zurückholen. Seine Nummer wird nie neu vergeben.</p>
        <FormField label="Grund" htmlFor="copy-discard-reason">
          <TextInput id="copy-discard-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="z. B. verloren, defekt" />
        </FormField>
        <p aria-live="polite">{reason !== '' && problem !== undefined && <span role="alert">{problem}</span>}</p>
        <Button type="submit" disabled={busy || problem !== undefined}>Austragen</Button>{' '}
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Abbrechen</Button>
      </form>
    </Card>
  );
}
