// Connect to another computer…, in Settings › Remote access: pair with another computer's Coord from its pairing link (or its
// address and code). That computer is then one of the computers this app works on: its projects
// show in a window that chooses it in the computer menu.
import { useState } from 'react';
import { Alert, Button, Dialog, TextField, Text } from '@envsemble/envui';
import { ComputerIcon } from '../ui/icons';
import type { Computer } from '../types';
import { api } from '../api';

export function ConnectDialog({ onClose }: { onClose(): void }) {
  const [link, setLink] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [paired, setPaired] = useState<Computer | null>(null);
  // A pasted link carries its code; an address alone needs the code typed.
  const needsCode = link.trim() !== '' && !/#token=/.test(link);
  const connect = async () => {
    setBusy(true); setError('');
    try { setPaired(await api.pairComputer(link.trim(), needsCode ? code.trim() || null : null)); }
    catch (failure) { if ((failure as { code?: string }).code !== 'cancelled') setError((failure as Error).message); }
    finally { setBusy(false); }
  };
  const close = (open: boolean) => { if (!open && !busy) onClose(); };
  if (paired) return <Paired computer={paired} onClose={onClose} />;
  return <Dialog open onOpenChange={close} pending={busy} className="connect-dialog" title="Connect to another computer"
    description="Paste the link from Pair a device… on the other computer, or type its address and code."
    closeLabel="Cancel" actions={<Button variant="primary" type="submit" form="connect-form" pending={busy} disabled={!link.trim() || (needsCode && !code.trim())}>Connect</Button>}>
    <form id="connect-form" className="dialog-form" onSubmit={event => { event.preventDefault(); void connect(); }}>
      <TextField variant="ghost" className="filled-field" label="Pairing link or address" value={link} onValueChange={setLink} placeholder="http://100.64.1.2:7346/pair#token=…" autoFocus spellCheck={false} autoComplete="off" disabled={busy}
        />
      {needsCode && <TextField variant="ghost" className="filled-field" label="Pairing code" value={code} onValueChange={setCode} placeholder="XXXX-XXXX-XXXX-XXXX" spellCheck={false} autoComplete="off" disabled={busy} />}
      {error && <Alert tone="danger" announce>{error}</Alert>}
    </form>
  </Dialog>;
}

/** Paired: show that computer's projects in this window, or later from the computer menu. */
function Paired({ computer, onClose }: { computer: Computer; onClose(): void }) {
  const [error, setError] = useState('');
  const show = () => { api.switchComputer(computer.hostId, false).then(onClose, failure => setError((failure as Error).message)); };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }} className="connect-dialog" title="Connect to another computer"
    actions={<Button variant="primary" start={<ComputerIcon />} onClick={show}>Show {computer.name}</Button>}>
    <Text>Paired with <strong>{computer.name}</strong>. Choose it in the computer menu to work on its projects.</Text>
    {error && <Alert tone="danger" announce>{error}</Alert>}
  </Dialog>;
}
