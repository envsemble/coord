// Settings › Appearance: the app's theme, the operating system's, light or dark, as three tiles side
// by side, each a picture of Coord's window in that theme with its name under it; the tile chosen is
// ringed. Each picture is drawn in envUI's own theme for it (a nested Theme), so it shows the real
// colours; System shows light and dark side by side. The tiles are one group of pressed buttons; the
// arrow keys move between them. Main keeps the choice for every window and applies it as Electron's
// native theme; envUI follows it through prefers-color-scheme.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Card, Theme, type ColorScheme } from '@envsemble/envui';
import { themePreferences, type ThemePreference } from '../../shared/contract';
import { api } from '../api';

const labels: Record<ThemePreference, string> = { system: 'System', light: 'Light', dark: 'Dark' };

/** The theme to choose, read when Settings shows it (another window may have changed it). */
export function ThemeChoice() {
  const [preference, setPreference] = useState<ThemePreference | null>(null);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    api.theme().then(value => { if (live) setPreference(value); }, () => { if (live) setPreference('system'); });
    return () => { live = false; };
  }, []);
  const choose = (next: ThemePreference) => {
    const previous = preference;
    setPreference(next);
    api.setTheme(next).catch(() => setPreference(previous));
  };
  // Left and right move between the tiles, as in a toolbar.
  const move = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const tiles = [...group.current?.querySelectorAll<HTMLButtonElement>('button.theme-tile') ?? []];
    const at = tiles.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    tiles[(at + (event.key === 'ArrowRight' ? 1 : tiles.length - 1)) % tiles.length]?.focus();
  };
  return <div ref={group} role="group" aria-label="Theme" className="theme-choice" onKeyDown={move}>
    {themePreferences.map(value => <Card key={value} background="default" padding={0} className="theme-tile" data-theme-option={value}
      aria-pressed={preference === value} onClick={() => choose(value)}>
      <span className="theme-preview" aria-hidden="true">{value === 'system' ? <><Window scheme="light" /><Window scheme="dark" /></> : <Window scheme={value} />}</span>
      <span className="theme-tile-name">{labels[value]}</span>
    </Card>)}
  </div>;
}

/**
 * A small picture of Coord's window in one scheme: the title bar with its tabs and search, over a
 * page with its heading and plans, each with its progress.
 */
function Window({ scheme }: { scheme: ColorScheme }) {
  return <Theme theme={scheme} className="theme-preview-window" render={<span />}>
    <span className="theme-preview-bar"><span className="theme-preview-logo" /><span className="is-tab" /><span /><span /><span className="theme-preview-search" /></span>
    <span className="theme-preview-page">
      <span className="theme-preview-title" />
      {[70, 45, 85].map(done => <span key={done} className="theme-preview-row"><span className="theme-preview-name" /><span className="theme-preview-progress"><span style={{ inlineSize: done + '%' }} /></span></span>)}
    </span>
  </Theme>;
}
