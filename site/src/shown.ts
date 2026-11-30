// What the page repeats of a link to work: a rule without the page, so that it can be tested.

/** A work's name the page shows as written: a project of one word (letters, digits, dots and dashes) and its number. */
const plain = /^[\p{L}\p{N}._-]{1,40}#[0-9]{4,9}-[0-9]{1,4}$/u;

/** The name the page shows for a link: `coord#0032-2` as written, or only its number (`#0032-2`)
 *  when the project's name is anything but one plain word. A planning folder may be named with
 *  spaces, and a link is written by anyone: the page never shows a sentence of theirs under Coord's
 *  name. Words joined by dashes still pass, as folders are named so (`coord-part-ids`): they read
 *  as a name, not as the page speaking. The link itself opens the same work either way. */
export function shownName(name: string): string {
  return plain.test(name) ? name : name.slice(name.lastIndexOf('#'));
}
