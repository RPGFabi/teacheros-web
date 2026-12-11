import { Button } from '@hoelzle/react-ui';

/** Seitenwechsel der Inventarlisten: „Seite x von y“ mit Vorherige/Nächste Seite; bei einer Seite nur die Anzahl. */
export default function Pager({ page, total, perPage, noun, onPage }: { page: number; total: number; perPage: number; noun: string; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <>
      <p>{pages > 1 ? `Seite ${page} von ${pages} (${total} ${noun})` : `${total} ${noun}`}</p>
      {pages > 1 && (
        <p>
          <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(Math.max(1, page - 1))}>Vorherige Seite</Button>{' '}
          <Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Nächste Seite</Button>
        </p>
      )}
    </>
  );
}
