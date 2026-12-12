import { Button, Card } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { operationLabels, type useOutbox } from './useOutbox';
import './operations.css';

type Resource = ReturnType<typeof useOutbox>;
const date = (value: string | null) => value === null ? 'Noch nicht erfolgt'
  : new Date(value).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });

export default function OutboxPage({ resource, apiClient }: { resource: Resource; apiClient: AxiosInstance }) {
  const data = resource.data;
  return (
    <main className="content">
      <h1>Betriebshinweise</h1>
      <p>Hier sehen Sie offene Abgleiche mit dem Anmeldedienst. Sicherheitssperren bleiben bis zur bestätigten Behebung bestehen.</p>
      <Button disabled={resource.busy} onClick={() => { void resource.reload(); }}>Aktualisieren</Button>
      {resource.loadError && <p role="alert">Die Betriebshinweise konnten nicht geladen werden. Bitte aktualisieren Sie die Ansicht.</p>}
      {resource.error && <p role="alert">{resource.error}</p>}
      {resource.notice && <p role="status">{resource.notice}</p>}
      {data === null && !resource.loadError && <p role="status">Betriebshinweise werden geladen …</p>}
      {data?.worker_failed && <p role="alert">Der automatische Abgleich wurde nicht erfolgreich beendet. Bitte informieren Sie den technischen Betrieb.</p>}
      {data?.mail_delivery_failed && <p role="alert">Die Sammelwarnung konnte nicht per E-Mail übergeben werden. Bitte informieren Sie den technischen Betrieb.</p>}
      {data && <p>Letzter abgeschlossener automatischer Abgleich: {date(data.worker.last_finished_at)}</p>}
      {data?.events.length === 0 && <Card><p role="status">Alle Abgleiche sind erledigt.</p></Card>}
      <div className="outbox-events">
        {data?.events.map((event) => (
          <Card key={event.account_id + ':' + event.operation}>
            <h2>{operationLabels[event.operation]}</h2>
            <p>{event.account_name ?? 'Betroffenes Konto'}</p>
            <p><strong>{event.paused ? 'Bitte prüfen – automatische Versuche pausiert' : 'Automatischer Abgleich ausstehend'}</strong></p>
            <dl className="outbox-times">
              <dt>Erster Fehlschlag</dt><dd>{date(event.first_failed_at)}</dd>
              <dt>Letzter Versuch</dt><dd>{date(event.last_attempt_at)}</dd>
              <dt>Nächster Versuch</dt><dd>{event.paused ? 'Nach ausdrücklichem erneutem Versuch' : date(event.next_attempt_at)}</dd>
              <dt>Fehlgeschlagene Versuche</dt><dd>{event.attempts}</dd>
            </dl>
            {event.rejection_code && <p>Fehlercode: <code>{event.rejection_code}</code></p>}
            {event.retry_allowed && (
              <Button disabled={resource.busy} onClick={() => {
                void resource.run('retry', async () => {
                  await apiClient.post('/api/operations/outbox/' + encodeURIComponent(event.account_id) + '/' + event.operation + '/retry');
                  return 'Der Abgleich wurde erneut versucht.';
                });
              }}>Abgleich erneut versuchen</Button>
            )}
          </Card>
        ))}
      </div>
    </main>
  );
}
