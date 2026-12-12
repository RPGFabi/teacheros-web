import type { ReactNode } from 'react';
import { Button, ErrorState, SectionHeader } from '@hoelzle/react-ui';
import './page.css';

interface PageProps {
  title: string;
  /** Untertitel unter der Überschrift wie in den Verwaltungs-Frames („Konten und Berechtigungen · …“). */
  description?: string;
  /** Seitenaktionen rechts neben dem Titel (auf dem Smartphone darunter). */
  actions?: ReactNode;
  /** Steht über dem Titel, etwa „Zurück zur Liste“. */
  before?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/**
 * Rahmen einer Verwaltungsseite nach den Pultwerk-Frames (Ticket #116): Titel als h1 mit Untertitel, darunter die
 * Abschnitte im gleichen Abstand. Die Brotkrumen kommen aus dem App-Rahmen.
 */
export function Page({ title, description, actions, before, className, children }: PageProps) {
  return (
    <main className={['content', 'pw-page', className].filter(Boolean).join(' ')}>
      {before}
      <PageTitle title={title} description={description} actions={actions} />
      {children}
    </main>
  );
}

/** Nur der Seitenkopf, für Ansichten, deren Titel erst nach dem Laden feststeht (innerhalb von `main.pw-page`). */
export function PageTitle({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <SectionHeader className="pw-page__header" titleAs="h1" title={title} description={description} actions={actions} />;
}

/** Ein Abschnitt einer Seite mit h2; `actions` stehen rechts neben der Überschrift. */
export function PageSection({ title, description, actions, children, label }: { title: string; description?: string; actions?: ReactNode; children?: ReactNode; label?: string }) {
  return (
    <section className="pw-section" aria-label={label}>
      <SectionHeader className="pw-section__header" as="div" titleAs="h2" title={title} description={description} actions={actions} />
      {children}
    </section>
  );
}

/** Ladefehler mit „Erneut laden“ (Baustein ErrorState, als Meldung angesagt). */
export function LoadError({ message, onRetry, buttonType }: { message: ReactNode; onRetry: () => void; buttonType?: 'button' }) {
  return (
    <ErrorState
      className="pw-load-error"
      title={message}
      action={<Button type={buttonType} variant="secondary" onClick={onRetry}>Erneut laden</Button>}
    />
  );
}

/** Ladehinweis und leere Listen: gedämpfter Text statt eigener Meldung, damit Statusmeldungen eindeutig bleiben. */
export function Hint({ children }: { children: ReactNode }) {
  return <p className="pw-hint">{children}</p>;
}
