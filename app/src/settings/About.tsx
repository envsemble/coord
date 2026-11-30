// Settings › About: what the Help menu held. The versions Coord runs on and its home, with the logs a
// step away and the details a bug report needs copied in one; Coord's mark, version and updates are
// UpdatesSection's, at the top of the same card.
import { useEffect, useState } from 'react';
import { Button, DescriptionList } from '@envsemble/envui';
import type { AboutInfo } from '../../shared/contract';
import { api, CoordError } from '../api';
import { FolderOpenIcon } from '../ui/icons';
import { CopyButton } from '../ui/CopyButton';

/** Coord's versions and home, read when Settings shows them; null until main answers. */
export function useAbout() {
  const [about, setAbout] = useState<AboutInfo | null>(null);
  useEffect(() => {
    let live = true;
    api.about().then(next => { if (live) setAbout(next); }, () => undefined);
    return () => { live = false; };
  }, []);
  return about;
}

const versionsOf = (about: AboutInfo): [string, string][] => [['Electron', about.electron], ['Chromium', about.chromium], ['Node.js', about.node], ['System', about.system]];

/** The About card's actions: the logs, and the details a bug report needs. */
export function AboutActions({ about, onError }: { about: AboutInfo | null; onError(message: string): void }) {
  const openLogs = () => { api.command('openLogs').catch(error => { if ((error as CoordError).code !== 'cancelled') onError((error as Error).message); }); };
  const details = about ? ['Coord ' + about.version, ...versionsOf(about).map(([name, value]) => name + ' ' + value)].join('\n') : '';
  return <span className="row-actions">
    <Button size="sm" variant="secondary" start={<FolderOpenIcon />} onClick={openLogs}>Open logs</Button>
    {about && <CopyButton text={details} label="Copy system info" size="sm" />}
  </span>;
}

/** What Coord runs on, and its home. */
export function AboutFacts({ about }: { about: AboutInfo | null }) {
  if (!about) return null;
  return <DescriptionList.Root className="about-facts" aria-label="About Coord">
    {versionsOf(about).map(([name, value]) => <DescriptionList.Item key={name} label={name}>{value}</DescriptionList.Item>)}
    <DescriptionList.Item label="Coord home"><bdi>{about.dataFolder}</bdi></DescriptionList.Item>
  </DescriptionList.Root>;
}
