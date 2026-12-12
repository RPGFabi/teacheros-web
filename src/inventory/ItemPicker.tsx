import { useState, type FormEvent } from 'react';
import { Button, FormField, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import type { Item, Paged } from './inventory';

const RESULTS = 10;

/** Ein vorhandenes Einzelstück suchen (Name, Nummer, Beschreibung) und auswählen, z. B. für eine Schadensmeldung ohne QR-Code. */
export default function ItemPicker({ apiClient, label, onPick }: { apiClient: AxiosInstance; label: string; onPick: (item: Item) => void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    setFailed(false);
    try {
      setFound((await apiClient.get<{ items: Item[] } & Paged>('/api/inventory/items', { params: { q: text.trim(), status: 'present', per_page: RESULTS } })).data.items);
    } catch {
      setFound(null);
      setFailed(true);
    }
  };

  return (
    <form aria-label={label} onSubmit={(event) => void search(event)}>
      <FormField label="Nummer oder Name" htmlFor="item-picker-text">
        <TextInput id="item-picker-text" value={text} onChange={(e) => setText(e.target.value)} />
      </FormField>
      <Button type="submit">Einzelstück suchen</Button>
      {failed && <p role="alert">Die Suche ist fehlgeschlagen. Bitte versuchen Sie es erneut.</p>}
      {found !== null && found.length === 0 && <p>Es gibt kein passendes Einzelstück.</p>}
      {found !== null && found.length > 0 && (
        <ul>
          {found.map((item) => (
            <li key={item.id}>
              {item.number} {item.name}
              {item.area && <small> ({item.area.name})</small>}{' '}
              <Button type="button" variant="secondary" aria-label={`Auswählen: ${item.number}`} onClick={() => onPick(item)}>Auswählen</Button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
