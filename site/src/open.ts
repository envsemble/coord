// The page that hands a link to the app (open.html, served at /open): it reads what the address
// names after the `#` (`coord/0032-2`), which never reaches a server, writes Coord's own link afresh
// from it (`coord://open/coord/0032-2`, the link the installed app is registered for) and goes
// there. Nothing but a project's name and a work item's number becomes part of that link (the rules
// are the app's own). The page cannot tell whether the app answered, so it never says that it did.
import { linkOfFragment } from '../../packages/coord/src/planning/work/links.ts';
import { visitorPlatform } from './releases.ts';
import { shownName } from './shown.ts';

const part = (id: string) => document.getElementById(id)!;
// Coord has builds for Windows and Linux. Elsewhere (a phone, a Mac) no app can answer a link, and
// some browsers there answer one with an error of their own: the page asks nothing and says where
// the link opens.
const visitor = visitorPlatform({ userAgent: navigator.userAgent, platform: navigator.platform });
const here = visitor === 'windows' || visitor === 'linux';

/** Shows what the address names, and asks the app for it at once. */
function read() {
  const found = linkOfFragment(location.hash);
  part('found').hidden = !found;
  part('get').hidden = !found;
  part('none').hidden = !!found;
  // As people name it, coord#0032-2; a project that is not one plain word is not repeated.
  const name = found && shownName(found.name);
  document.title = found && name === found.name ? name + ' · Open in Coord' : 'Open in Coord';
  if (!found) return;
  part('name').textContent = name;
  part('here').hidden = !here;
  part('elsewhere').hidden = here;
  if (!here) return;
  (part('open') as HTMLAnchorElement).href = found.link;
  // At once; the button is for a browser that asks first, or when it did nothing.
  location.href = found.link;
}

read();
// Another link pasted into the same tab changes only what follows the `#`.
addEventListener('hashchange', read);
