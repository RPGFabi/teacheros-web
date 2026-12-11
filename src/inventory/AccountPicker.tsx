import { useState } from 'react';
import { Button, Checkbox } from '@hoelzle/react-ui';
import type { AccountRef } from './inventory';

/**
 * Konten ankreuzen und speichern (Verantwortliche oder ausgewählte Konten eines Bereichs). `selectable` sind die wählbaren
 * Konten der API (nicht deaktiviert); wer schon eingetragen ist, aber nicht mehr wählbar, bleibt als Eintrag sichtbar.
 * Beim Wechsel des Bereichs neu mounten (`key`).
 */
export default function AccountPicker({ legend, selectable, current, busy, onSave }: { legend: string; selectable: AccountRef[]; current: AccountRef[]; busy: boolean; onSave: (ids: string[]) => void }) {
  const [ids, setIds] = useState<string[]>(current.map((a) => a.id));
  const options = [...selectable, ...current.filter((c) => !selectable.some((s) => s.id === c.id))];
  const toggle = (id: string) => setIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const changed = ids.length !== current.length || ids.some((id) => !current.some((c) => c.id === id));

  return (
    <fieldset>
      <legend>{legend}</legend>
      {options.length === 0 && <p>Es gibt keine wählbaren Konten.</p>}
      {options.map((a) => (
        <Checkbox key={a.id} label={a.login_name || a.id} checked={ids.includes(a.id)} onChange={() => toggle(a.id)} />
      ))}
      <Button type="button" disabled={busy || !changed} onClick={() => onSave(ids)}>{legend} speichern</Button>
    </fieldset>
  );
}
