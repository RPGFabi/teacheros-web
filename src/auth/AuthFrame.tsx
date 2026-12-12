import type { ReactNode } from 'react';
import { Page } from '../shared/page/Page';

/** Anmeldung und MFA-Einrichtung (Ticket #116): Bildmarke und eine zentrierte Karte, ohne App-Rahmen. */
export default function AuthFrame({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="pw-auth">
      <Page
        className="login"
        title={title}
        description={description}
        before={
          <span className="pw-auth__brand">
            <span className="pw-auth__mark"><img src="/design/book.svg" alt="" width="19" height="16" /></span>
            <span>Pultwerk</span>
          </span>
        }
      >
        {children}
      </Page>
    </div>
  );
}
