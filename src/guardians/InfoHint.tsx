import { Tooltip } from '@hoelzle/react-ui';

/** Ein „?“ neben einem Schalter, das per Tooltip (Hover und Fokus) erklärt, was er bewirkt (Ticket 100: Einsicht und Kontakt). */
export default function InfoHint({ title, text }: { title: string; text: string }) {
  return (
    <Tooltip title={title} description={text}>
      <button type="button" className="info-hint" aria-label={`Erklärung: ${title}`}>
        ?
      </button>
    </Tooltip>
  );
}
