import { useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from '@hoelzle/react-auth';
import type { AxiosInstance } from 'axios';
import App from './App';
import LoginPage from './auth/LoginPage';
import { lockNotice } from './auth/lockNotice';
import { useSessionEndGuard } from './auth/useSessionEndGuard';
import InvitationPage from './invitation/InvitationPage';
import PasswordResetPage from './invitation/PasswordResetPage';
import { apiClient as defaultApiClient, authClient as defaultAuthClient } from './api/clients';
import { portalFromHash } from './app/routes';
import { readInventoryLink, type InventoryLink } from './inventory/qr';

function Gate({
  apiClient,
  authClient,
  notice,
  inventoryLink,
  onInventoryLinkDone
}: {
  apiClient: AxiosInstance;
  authClient: AxiosInstance;
  notice?: string;
  inventoryLink: InventoryLink | null;
  onInventoryLinkDone: () => void;
}) {
  const { isAuthReady, isAuthenticated, logout } = useAuth();
  // Hinweis, warum die laufende Sitzung beendet wurde (nur bei Sperre; bei widerrufener Sitzung keiner).
  const [sessionNotice, setSessionNotice] = useState<string | undefined>();
  useSessionEndGuard(apiClient, (end) => {
    setSessionNotice(end.kind === 'account_inactive' ? lockNotice(end.reason) : undefined);
    void logout();
  });
  // Wer sich wieder angemeldet hat, soll den alten Hinweis nicht bei der naechsten Abmeldung sehen.
  useEffect(() => {
    if (isAuthenticated) setSessionNotice(undefined);
  }, [isAuthenticated]);

  if (!isAuthReady) return <p className="content">Wird geladen …</p>;
  if (!isAuthenticated) return <LoginPage notice={sessionNotice ?? notice} />;
  return (
    <App
      apiClient={apiClient}
      authClient={authClient}
      // Ein gescannter QR-Code des Inventars (Ticket #87) landet nach der Anmeldung direkt im Inventar.
      initialPortal={inventoryLink ? 'inventory' : portalFromHash(window.location.hash)}
      onLogout={() => { void logout(); }}
      inventoryLink={inventoryLink}
      onInventoryLinkDone={onInventoryLinkDone}
      onReauthenticate={(text) => {
        // Nach der MFA-Einrichtung (Ticket #15): neu anmelden, damit das Token den zweiten Faktor traegt.
        setSessionNotice(text);
        void logout();
      }}
    />
  );
}

export default function Root({
  authClient = defaultAuthClient,
  apiClient = defaultApiClient
}: {
  authClient?: AxiosInstance;
  apiClient?: AxiosInstance;
}) {
  // Die Einladungsseite ist oeffentlich: /einladung?token=... (Mail) oder ?code=... (QR-Code der Einladungskarte).
  const [invitation, setInvitation] = useState(() => readInvitation(window.location));
  const [accepted, setAccepted] = useState(false);
  // Die Reset-Seite ist oeffentlich: /passwort-zuruecksetzen?code=... (QR-Code der Reset-Karte, Ticket #30).
  const [passwordReset, setPasswordReset] = useState(() => readPasswordReset(window.location));
  // QR-Code eines Bestands oder Einzelstuecks (/inventar/bestand/<Kennung>, /inventar/stueck/<Nummer>): nur eine Kennung, kein Recht.
  const [inventoryLink, setInventoryLink] = useState(() => readInventoryLink(window.location));
  // Der AuthProvider verlangt eine stabile Referenz fuer die Clients, die das Token erhalten.
  const clients = useMemo(() => [apiClient, authClient] as const, [apiClient, authClient]);
  if (invitation) {
    return (
      <InvitationPage
        authClient={authClient}
        token={invitation.token}
        code={invitation.code}
        onAccepted={() => {
          window.history.replaceState(null, '', '/');
          setInvitation(null);
          setAccepted(true);
        }}
      />
    );
  }

  if (passwordReset) {
    return (
      <PasswordResetPage
        authClient={authClient}
        code={passwordReset.code}
        onDone={() => {
          window.history.replaceState(null, '', '/');
          setPasswordReset(null);
          setAccepted(true);
        }}
      />
    );
  }

  return (
    <AuthProvider authClient={authClient} apiClients={clients} sessionHintKey="teacheros_has_session">
      <Gate
        apiClient={apiClient}
        authClient={authClient}
        notice={accepted ? 'Ihr Passwort ist gesetzt. Bitte melden Sie sich jetzt an.' : undefined}
        inventoryLink={inventoryLink}
        onInventoryLinkDone={() => {
          window.history.replaceState(null, '', '/');
          setInventoryLink(null);
        }}
      />
    </AuthProvider>
  );
}

function readInvitation(location: Pick<Location, 'pathname' | 'search'>): { token?: string; code?: string } | null {
  if (location.pathname.replace(/\/+$/, '') !== '/einladung') return null;
  const params = new URLSearchParams(location.search);
  return { token: params.get('token') ?? undefined, code: params.get('code') ?? undefined };
}

function readPasswordReset(location: Pick<Location, 'pathname' | 'search'>): { code?: string } | null {
  if (location.pathname.replace(/\/+$/, '') !== '/passwort-zuruecksetzen') return null;
  return { code: new URLSearchParams(location.search).get('code') ?? undefined };
}
