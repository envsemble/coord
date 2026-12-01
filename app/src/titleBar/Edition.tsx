// Beside the title bar's logo, the build's edition: Coord's name, and Nightly or Dev after it, muted;
// a stable release is just Coord. The title bar and the logo are the same in every edition. Coord
// Dev's name is also its menu (copy the real data again, remove the dev plugin; main/dev.ts), which
// can show the other editions to compare.
import { Button, Menu } from '@envsemble/envui';
import { isNightlyVersion, type AppCommand } from '../../shared/contract';
import type { WindowInfo } from '../types';

export type Edition = 'stable' | 'nightly' | 'dev';
const editionNames: Record<Edition, string> = { stable: 'Stable', nightly: 'Nightly', dev: 'Dev' };

/** The edition a build is: Coord Dev (on a copy of the data), a nightly build, or a stable release. */
export const editionOf = (info: Pick<WindowInfo, 'dev' | 'version'>): Edition => info.dev ? 'dev' : isNightlyVersion(info.version) ? 'nightly' : 'stable';

/**
 * Coord's name and the edition shown. In Coord Dev it is the button of the Dev menu, which also
 * chooses the edition shown, to compare them; elsewhere the build's own edition, as text.
 */
export function EditionMark({ info, shown, onShow, run }: {
  info: Pick<WindowInfo, 'dev' | 'version'>; shown: Edition; onShow(edition: Edition): void; run(command: AppCommand): void;
}) {
  // The word after Coord's name: none for a stable release.
  const label = shown === 'stable' ? null : editionNames[shown];
  const name = <span className="edition-name"><span className="edition-word">Coord</span>{label && <> <span className="edition-label">{label}</span></>}</span>;
  if (!info.dev) return <span className="edition" data-edition={shown}>{name}</span>;
  return <Menu.Root aria-label="Coord Dev" align="start"
    trigger={<Button variant="ghost" size="sm" className="edition-button" data-edition={shown}>{name}</Button>}>
    <Menu.Item onClick={() => run('devCopyRealData')}>Copy My Real Data Again…</Menu.Item>
    <Menu.Item onClick={() => run('devRemovePlugin')}>Remove the Dev Plugin…</Menu.Item>
    <Menu.Separator />
    <Menu.RadioGroup label="Show As" value={shown} onValueChange={value => onShow(value as Edition)}>
      {(Object.keys(editionNames) as Edition[]).map(edition => <Menu.RadioItem key={edition} value={edition}>{editionNames[edition]}</Menu.RadioItem>)}
    </Menu.RadioGroup>
  </Menu.Root>;
}
