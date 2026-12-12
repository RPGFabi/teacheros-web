import { useCallback, useEffect } from 'react';
import type { AxiosInstance } from 'axios';
import { useResource } from '../shared/useResource';
import { errorCode } from '../api/errors';

export type Operation = 'disable_login' | 'revoke_sessions' | 'reset_totp' | 'mfa_requirement';
export interface OutboxEvent {
  account_id: string;
  account_name: string | null;
  operation: Operation;
  attempts: number;
  paused: boolean;
  rejection_code: string | null;
  first_failed_at: string | null;
  last_attempt_at: string | null;
  next_attempt_at: string | null;
  retry_allowed: boolean;
}
export interface OutboxStatus {
  warning: boolean;
  events: OutboxEvent[];
  worker: { last_started_at: string | null; last_finished_at: string | null };
  worker_failed: boolean;
  mail_delivery_failed: boolean;
}
const EMPTY: OutboxStatus = {
  warning: false, events: [], worker: { last_started_at: null, last_finished_at: null },
  worker_failed: false, mail_delivery_failed: false
};

export function useOutbox(apiClient: AxiosInstance, enabled: boolean) {
  const fetch = useCallback(async () => enabled
    ? (await apiClient.get<{ outbox: OutboxStatus }>('/api/operations/outbox')).data.outbox
    : EMPTY, [apiClient, enabled]);
  const resource = useResource<OutboxStatus, 'retry'>(fetch, (error) =>
    errorCode(error) === 'auth_unavailable'
      ? 'Der Anmeldedienst ist weiterhin nicht erreichbar. Der Aufruf bleibt offen.'
      : 'Der Abgleich konnte nicht abgeschlossen werden. Bitte prüfen Sie den aktuellen Hinweis.');
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => { void resource.reload(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, resource.reload]);
  return resource;
}

export const operationLabels: Record<Operation, string> = {
  disable_login: 'Deaktivierung',
  revoke_sessions: 'Sitzungswiderruf',
  reset_totp: 'TOTP-Zurücksetzung',
  mfa_requirement: 'MFA-Pflicht'
};
