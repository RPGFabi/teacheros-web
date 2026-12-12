import { useCallback } from 'react';
import { Button, Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { useResource } from '../shared/useResource';
import LoanTable from './LoanTable';
import type { Copy } from './books';
import type { Loan } from './loans';

/** Die Ausleihhistorie eines Exemplars (Ticket #89): wer es wann hatte, mit Klasse heute und den Schäden der Rückgabe. */
export default function CopyLoanHistory({ apiClient, copy, onClose }: { apiClient: AxiosInstance; copy: Pick<Copy, 'id' | 'number'>; onClose: () => void }) {
  const fetchLoans = useCallback(async () => (await apiClient.get<{ loans: Loan[] }>(`/api/inventory/books/copies/${encodeURIComponent(copy.id)}/loans`)).data, [apiClient, copy.id]);
  const { data, loadError, reload } = useResource<{ loans: Loan[] }>(fetchLoans);
  return (
    <Card>
      <section aria-label={`Ausleihhistorie ${copy.number}`}>
        <h3>Ausleihen von Exemplar {copy.number}</h3>
        {loadError && (
          <>
            <p role="alert">Die Ausleihen konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Ausleihen werden geladen …</p>}
        {!loadError && data !== null && data.loans.length === 0 && <p>Dieses Exemplar wurde noch nie ausgeliehen, oder Sie dürfen die Ausleihen nicht sehen.</p>}
        {!loadError && data !== null && data.loans.length > 0 && <LoanTable loans={data.loans} label={`Ausleihen von ${copy.number}`} showStudent />}
        <Button variant="secondary" onClick={onClose}>Schließen</Button>
      </section>
    </Card>
  );
}
