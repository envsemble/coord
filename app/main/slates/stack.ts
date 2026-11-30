// The modules of Coord's stack an exported slate can carry, by the entry of out/slate-stack each is
// built into (slateStack.ts), and the entry a slate's import is in.

/** Each entry of the stack and the module it holds. */
export const stackEntries: Record<string, string> = {
  react: 'react', 'react-jsx-runtime': 'react/jsx-runtime', 'react-dom': 'react-dom', 'react-dom-client': 'react-dom/client',
  envui: '@envsemble/envui', 'envui-code': '@envsemble/envui/code', 'envui-markdown': '@envsemble/envui/markdown', 'envui-messages': '@envsemble/envui/messages',
  'coord-diagrams': '@envsemble/coord-diagrams/react',
};
/** The file the stack lists each entry's style sheets in. */
export const stackManifest = 'manifest.json';
export interface StackManifest { styles: Record<string, string[]> }

/**
 * Where a slate's import is in the stack: an entry, whose default export is the module; an icon of
 * envUI's, a named export of the `icons` entry; the runtime's own `@envsemble/coord-slate`; or null
 * for what an exported slate can't carry (envUI's diff, with every language it highlights).
 */
export function stackPlace(specifier: string): { entry: string } | { icon: string } | { runtime: true } | null {
  if (specifier === '@envsemble/coord-slate' || specifier === '@envsemble/coord-page') return { runtime: true };
  if (specifier === 'react/jsx-dev-runtime') return { entry: 'react-jsx-runtime' };
  const icon = /^@envsemble\/envui\/icons\/([A-Za-z0-9]+)$/.exec(specifier);
  if (icon) return { icon: 'Icon' + icon[1] };
  const entry = Object.entries(stackEntries).find(([, module]) => module === specifier)?.[0];
  return entry ? { entry } : null;
}
