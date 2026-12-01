// A plan's sections as the reader draws them, each with a digest of its text, so the plan page can
// tell which changed since the user last read it. A section is a heading and what follows it up to
// the next heading of any level; it is named by its heading's id (reader/headings.ts gives them). A
// request folded by the reader (rehypeFoldRequests) is looked into, so its own sections count too.
import type { HeadingNode } from '../reader/headings';
import { digest } from './marks';

/** Where the reader's plugin leaves the digests of the document it last drew. */
export interface SectionDigests { digests: Record<string, string> | null }

const isHeading = (node: HeadingNode) => node.type === 'element' && /^h[1-6]$/.test(node.tagName ?? '');
const text = (node: HeadingNode): string => node.type === 'text' ? node.value ?? '' : (node.children ?? []).map(text).join(' ');

/** The digest of each section of a document's tree, by its heading's id; what comes before the first heading is no section. */
export function sectionDigests(tree: HeadingNode): Record<string, string> {
  const sections: { id: string; text: string[] }[] = [];
  const walk = (nodes: HeadingNode[]) => {
    for (const node of nodes) {
      // A folded request is a section of the tree holding its heading and text.
      if (node.type === 'element' && node.tagName === 'section') { walk(node.children ?? []); continue; }
      if (isHeading(node) && typeof node.properties?.id === 'string') sections.push({ id: node.properties.id, text: [] });
      sections.at(-1)?.text.push(text(node));
    }
  };
  walk(tree.children ?? []);
  return Object.fromEntries(sections.map(section => [section.id, digest(section.text.join(' ').replace(/\s+/g, ' ').trim())]));
}

/** A rehype plugin that leaves the digests of the document's sections in `collected` as it draws. */
export function rehypeSectionDigests(options: { collected: SectionDigests }) {
  return (tree: HeadingNode) => { options.collected.digests = sectionDigests(tree); };
}
