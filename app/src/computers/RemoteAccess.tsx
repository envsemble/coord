// Settings › Remote access: let your other devices use this computer's projects. Off by default. One
// panel says whether the computer can be reached, and how: the switch that turns it on, with where it
// listens, and the network and port it is reached on. Below it, the paired devices, each revoked on
// its own, and Pair a device…, which opens a dialog: name the device and choose whether it may manage
// access, then a five-minute one-time pairing link shown with its QR code. A paired device gets the
// whole computer; the pairing link may also grant it Manage access, so it can pair and revoke devices
// itself. In a window on another computer, the section manages that computer's pairings, when this
// app was granted Manage access there; only Coord on that computer changes how it is reached.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Badge, Button, Card, Code, Column, ConfirmButton, DescriptionList, Dialog, Disclosure, Graphic, List, Select, Spinner, Switch, Text, TextField } from '@envsemble/envui';
import type { AccessSettings, AccessState, ComputerRef, PairedDevice, PairingLinkView } from '../types';
import { api } from '../api';
import { absoluteDate, relativeDate } from '../ui/format';
import { CopyButton } from '../ui/CopyButton';
import { AddIcon } from '../ui/icons';

const platforms: Record<string, string> = { win32: 'Windows', linux: 'Linux', darwin: 'macOS', android: 'Android', ios: 'iOS' };

const cancelled = (failure: unknown) => (failure as { code?: string }).code === 'cancelled';

/**
 * One part of remote access, each a section of Settings of its own (the search finds them apart):
 * network, how the computer is reached; devices, the devices paired with it and pairing one more.
 */
export function RemoteAccess({ computer, part }: { computer: ComputerRef; part: 'network' | 'devices' }) {
  const here = computer.hostId === null;
  const [state, setState] = useState<AccessState | null>(null);
  const [devices, setDevices] = useState<PairedDevice[] | null>(null);
  const [pairing, setPairing] = useState(false);
  const [port, setPort] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refused, setRefused] = useState('');
  const [portError, setPortError] = useState('');

  const refreshDevices = () => { api.devices(computer.hostId).then(setDevices).catch(() => setDevices([])); };
  useEffect(() => {
    api.accessState(computer.hostId).then(next => { setState(next); setPort(String(next.settings.network.port)); refreshDevices(); }).catch(failure => {
      // Another computer that did not grant this one Manage access.
      if ((failure as { code?: string }).code === 'forbidden') setRefused((failure as Error).message); else setError((failure as Error).message);
    });
    return api.onAccessChanged(change => { if (change.hostId === computer.hostId) { setState(change.state); refreshDevices(); } });
  }, [computer.hostId]);

  const apply = async (change: (settings: AccessSettings) => AccessSettings) => {
    // One change at a time (Enter and then leaving the port field would otherwise apply it twice).
    if (!state || busy) return;
    setBusy(true); setError('');
    try {
      const next = await api.updateAccess(change(structuredClone(state.settings)));
      setState(next);
      setPort(String(next.settings.network.port));
    } catch (failure) {
      if (!cancelled(failure)) setError((failure as Error).message);
      else setPort(String(state.settings.network.port));
    }
    finally { setBusy(false); }
  };
  const settings = state?.settings;
  // Settings that cannot be changed here: another process manages them, or they cannot be read.
  const managed = Boolean(state?.managedBy) || Boolean(state?.problem);
  // Tailscale when this computer has it; otherwise only this machine, until the owner picks a network deliberately.
  const address = settings?.network.address ?? state?.addresses.find(entry => entry.kind === 'tailscale')?.address ?? '127.0.0.1';
  const chosen = state?.addresses.find(entry => entry.address === (here ? address : state.status.address));
  const listening = Boolean(state?.status.listening);

  const revokeDevice = async (deviceId: string) => {
    try { await api.revokeDevice(computer.hostId, deviceId); refreshDevices(); }
    catch (failure) { if (!cancelled(failure)) setError((failure as Error).message); }
  };
  // The port as committed (Enter, or leaving the field); one out of range stays in the field to correct.
  const savePort = (text: string) => {
    const value = Number(text);
    setPortError('');
    if (!settings || value === settings.network.port) return;
    // A change already applying takes this one too late: the field keeps it, for Enter to try again.
    if (busy) return false;
    if (!Number.isInteger(value) || value < 1024 || value > 65535) { setPortError('Choose a port from 1024 to 65535.'); return false; }
    void apply(next => ({ ...next, network: { ...next.network, port: value } }));
  };

  const title = here ? 'Remote access' : 'Remote access to ' + computer.name;
  const description = here ? 'Work on this computer’s projects from your other devices, such as your laptop.'
    : `Pair your devices with ${computer.name}, and revoke the ones that should no longer reach it. Only Coord on ${computer.name} changes how it is reached.`;
  if (refused || !state) return part === 'devices' ? null : <Card background="default" headingLevel={3} title={title} description={<Small>{description}</Small>} render={<section id="settings-remote-access" aria-label={title} />}>
    {refused ? <Alert tone="warning" announce>{refused}</Alert> : error ? <Alert tone="danger" announce>{error}</Alert> : <Spinner label="Loading remote access" />}
  </Card>;
  // Listening on this computer's own address reaches no other device: on, but for this computer only.
  const loopback = here && listening && state.addresses.find(entry => entry.address === state.status.address)?.kind === 'loopback';
  // The network another device can reach it on, offered where only this computer can: Tailscale first.
  const reachable = state.addresses.find(entry => entry.kind === 'tailscale') ?? state.addresses.find(entry => entry.kind === 'lan') ?? null;
  const useReachable = reachable && here && !managed ? () => void apply(next => ({ ...next, network: { ...next.network, address: reachable.address } })) : null;
  const status = <span className="access-status" data-state={listening ? (loopback ? 'local' : 'on') : state.status.error ? 'error' : 'off'} role="status">
    {listening ? (here ? 'On · listening on ' : `On · ${computer.name} listens on `) + `${state.status.address}:${state.status.port}`
      : state.status.error ?? (here ? 'Off · paired devices can’t connect' : `Off on ${computer.name}`)}
  </span>;
  if (part === 'network') return <Column gap={4} className="access" render={<section id="settings-remote-access" aria-label={title} />}>
    {state.problem ? <Alert tone="danger" announce>{state.problem}</Alert>
      : state.managedBy && <Alert tone="warning">Remote access on this computer is managed by {state.managedBy}. Quit it, and Coord takes over here within a few seconds.</Alert>}

    <Card background="default" className="access-panel" headingLevel={3} title={title} description={<Small>{description}</Small>}
      headerEnd={here && <Switch aria-label="Allow remote access" checked={settings!.network.enabled} disabled={busy || managed}
        onCheckedChange={enabled => void apply(next => ({ ...next, network: { ...next.network, enabled, address: next.network.address ?? address } }))} />}>
      <Column gap={5}>
        {loopback ? <Alert tone="warning" actionsPlacement="end"
          actions={useReachable && <Button size="sm" variant="secondary" disabled={busy} onClick={useReachable}>Use {reachable!.label}</Button>}>{status}. Only this computer can connect.</Alert> : status}
        {here && <DescriptionList.Root controls layout="auto" className="access-network" aria-label="How this computer is reached">
          <DescriptionList.Item label="Network">
            <Column gap={2} className="access-control">
              <Select className="access-address filled-field" size="sm" aria-label="Network" value={address ?? ''} disabled={busy || managed}
                onValueChange={value => { if (value) void apply(next => ({ ...next, network: { ...next.network, address: value } })); }}
                items={state.addresses.map(entry => ({ value: entry.address, label: `${entry.label} — ${entry.address}` }))} />
              {chosen?.kind !== 'loopback' && <Text variant="caption" emphasis="muted">{chosen?.kind === 'lan' ? 'A local network: the connection is not encrypted. Prefer Tailscale.'
                : 'Tailscale encrypts the connection end to end, wherever your devices are.'}</Text>}
            </Column>
          </DescriptionList.Item>
          <DescriptionList.Item label="Port">
            <Column gap={2}>
              <TextField variant="ghost" className="access-port filled-field" size="sm" aria-label="Port" inputMode="numeric" value={port} disabled={busy || managed}
                onValueChange={value => setPort(value.replace(/[^0-9]/g, '').slice(0, 5))} onValueCommitted={savePort} error={portError || undefined} />
              <Text variant="caption" emphasis="muted">From 1024 to 65535.</Text>
            </Column>
          </DescriptionList.Item>
        </DescriptionList.Root>}
      </Column>
    </Card>
    {error && <Alert tone="danger" announce>{error}</Alert>}
  </Column>;
  return <Column gap={4}>
    <Card background="default" className="access-devices" headingLevel={3} title="Paired devices"
      description={devices?.length ? <Small>{here ? 'The devices that can use this computer. Pair only your own.' : `The devices that can use ${computer.name}.`}</Small> : undefined}
      render={<section id="settings-paired-devices" aria-label="Paired devices" />}
      headerEnd={<Button id="settings-pair-device" size="sm" variant="secondary" start={<AddIcon />} disabled={!listening || managed} onClick={() => setPairing(true)}>Pair a device…</Button>}>
      {devices === null ? <Spinner label="Loading paired devices" /> : devices.length ? <List.Root className="device-list" aria-label="Paired devices">{devices.map(device => <List.Item key={device.deviceId}
        label={<span className="row-title"><strong>{device.name}</strong>{device.scopes.includes('access:manage') && <Badge tone="neutral">Manage access</Badge>}{device.connected && <Badge tone="success">Connected</Badge>}</span>}
        description={`${platforms[device.platform] ?? device.platform} · paired ${absoluteDate(device.pairedAt)}${device.lastSeenAt && !device.connected ? ' · last seen ' + relativeDate(device.lastSeenAt) : ''}`}
        end={<ConfirmButton variant="text" confirmLabel="Revoke access" disabled={managed} onConfirm={() => void revokeDevice(device.deviceId)}>Revoke…</ConfirmButton>} />)}
      </List.Root> : <Text variant="body-sm" emphasis="muted" className="settings-body-text">{!listening ? (here
        ? settings!.network.enabled ? 'None yet. This computer is not listening yet (its status is above); devices can pair once it listens.' : 'None yet. Turn on remote access above to pair one.'
        : `None yet. Remote access is off on ${computer.name}: devices can pair once Coord there turns it on.`)
        : 'None yet. Pair your laptop, or another computer of yours, to work on these projects from it.'}</Text>}
    </Card>
    {error && <Alert tone="danger" announce>{error}</Alert>}
    {pairing && <PairDialog computer={computer} listening={listening} network={chosen?.kind ?? null} devices={devices} useReachable={useReachable && { label: reachable!.label, run: useReachable }} onClose={() => setPairing(false)} />}
  </Column>;
}

/**
 * Pair a device…: name the device and choose whether it may manage access, then the one-time link,
 * with its QR code, what it grants and how long it has left; once a device pairs with it, that it
 * did. Remote access turning off ends the link, and the dialog closes.
 */
function PairDialog({ computer, listening, network, devices, useReachable, onClose }: { computer: ComputerRef; listening: boolean; network: string | null; devices: PairedDevice[] | null; useReachable: { label: string; run(): void } | null; onClose(): void }) {
  const here = computer.hostId === null;
  const [link, setLink] = useState<PairingLinkView | null>(null);
  const [label, setLabel] = useState('');
  const [manageAccess, setManageAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  // The devices paired when the link was made: one more is the device that used it.
  const [before, setBefore] = useState<Set<string> | null>(null);
  const paired = link && before && devices?.find(device => !before.has(device.deviceId));
  useEffect(() => {
    if (!link || paired) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [link, paired]);
  // Remote access turning off ends every pairing link: the dialog closes with it.
  // Unless the network is changing at its own request (Use Tailscale), when the address moves for a moment.
  const switching = useRef(false);
  useEffect(() => { if (listening) switching.current = false; else if (!switching.current) onClose(); }, [listening]);
  const remaining = link ? Math.max(0, Date.parse(link.expiresAt) - now) : 0;
  const create = async () => {
    setBusy(true); setError('');
    try {
      const created = await api.createPairing(computer.hostId, null, { label: label.trim() || null, manageAccess });
      setBefore(new Set((devices ?? []).map(device => device.deviceId)));
      setLink(created); setNow(Date.now());
    }
    catch (failure) { if (!cancelled(failure)) setError((failure as Error).message); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!link) return;
    await api.revokePairing(computer.hostId, link.code).catch(() => undefined);
    setLink(null);
  };
  const close = (open: boolean) => { if (!open && !busy) onClose(); };
  if (paired) return <Dialog open onOpenChange={close} className="pair-dialog" title="Device paired" closeLabel="Done">
    <Text><strong>{paired.name}</strong> can now work on {here ? 'this computer' : computer.name}’s projects{paired.scopes.includes('access:manage') ? ', and manage its access' : ''}. It shows under the devices that can use {here ? 'this computer' : computer.name}, where you can revoke it.</Text>
  </Dialog>;
  if (link && remaining > 0) return <Dialog open onOpenChange={close} className="pair-dialog" title="Pair a device"
    description={network === 'loopback' ? 'Treat this link like a password.'
      : 'On the other device, open Coord’s Settings › Computers, choose Connect to another computer… and paste this link. Treat it like a password.'}
    closeLabel="Done" actionsStart={<Button variant="text" tone="danger" onClick={() => void revoke()}>Revoke link</Button>}
    actions={network === 'loopback' && useReachable ? <Button variant="primary" onClick={() => { switching.current = true; useReachable.run(); void revoke(); }}>Use {useReachable.label}</Button>
      : link.url && <CopyButton text={link.url} label="Copy link" variant="primary" />}>
    <Column gap={4}>
      {network === 'loopback' && <Alert tone="warning">This link works only on this computer.{useReachable ? ` Switch to ${useReachable.label} for a link your other devices can use.` : ''}</Alert>}
      <Text variant="body-sm" render={<p className="pairing-grant" />}>{link.label ? <strong>{link.label}</strong> : 'The device'} can use {here ? 'this computer' : computer.name}{link.manageAccess ? ' and manage its access' : ''}.</Text>
      {link.url && <TextField variant="ghost" label="Pairing link" className="pairing-link filled-field" value={link.url} readOnly spellCheck={false}
        description={<>Waiting for the device · expires in <Text variant="body-sm" tabularNumbers render={<span />}>{Math.floor(remaining / 60000)}:{String(Math.floor(remaining / 1000) % 60).padStart(2, '0')}</Text> · works once</>} />}
      <Disclosure title="Other ways to pair">
        <Column gap={3}>
          <div className="row-actions"><Text variant="body-sm" render={<span />}>The address and this code:</Text><Code className="pairing-code">{link.code}</Code><CopyButton text={link.code} label="Copy code" /></div>
          {link.qrSvg && <div className="pairing-qr-row"><span className="pairing-qr"><Graphic src={'data:image/svg+xml;utf8,' + encodeURIComponent(link.qrSvg)} alt="QR code of the pairing link" size="fill" aspect={1} fit="contain" /></span></div>}
        </Column>
      </Disclosure>
    </Column>
  </Dialog>;
  return <Dialog open onOpenChange={close} pending={busy} className="pair-dialog" title="Pair a device"
    description={here ? 'Create a one-time link for one of your own devices. It works for five minutes.' : `Create a one-time link to ${computer.name} for one of your own devices. It works for five minutes.`}
    closeLabel="Cancel" actions={<Button type="submit" form="pair-form" variant="primary" pending={busy}>Create pairing link</Button>}>
    <form id="pair-form" className="dialog-form" onSubmit={event => { event.preventDefault(); void create(); }}>
      {network === 'loopback' && <Alert tone="warning" actionsPlacement="end"
        actions={useReachable && <Button size="sm" variant="secondary" onClick={() => { switching.current = true; useReachable.run(); }}>Use {useReachable.label}</Button>}>A link made now works only on this computer.</Alert>}
      {link && <Alert tone="info">That pairing link expired. Create another.</Alert>}
      <TextField variant="ghost" className="filled-field" label="Device name (optional)" value={label} maxLength={80} onValueChange={setLabel} placeholder="e.g. Work laptop" spellCheck={false} autoComplete="off" disabled={busy} />
      <fieldset className="pairing-permissions">
        <legend className="field-legend">Permissions</legend>
        <Text variant="body-sm" emphasis="muted">Every paired device can work on {here ? 'this computer' : computer.name}’s projects and create new ones.</Text>
        <Switch label="Manage access" description="Create pairing links, and list and revoke paired devices."
          checked={manageAccess} disabled={busy} onCheckedChange={setManageAccess} />
      </fieldset>
      {network === 'lan' && <Alert tone="warning">This link works over a local network, where the connection is not encrypted. Someone on that network who captures the device’s traffic could use {here ? 'this computer' : computer.name} as that device until you revoke it. Prefer Tailscale.</Alert>}
      {error && <Alert tone="danger" announce>{error}</Alert>}
    </form>
  </Dialog>;
}

/** A card's description, in the size of the page's other sentences. */
function Small({ children }: { children: ReactNode }) {
  return <Text variant="body-sm" emphasis="muted" render={<span />}>{children}</Text>;
}
