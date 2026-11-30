// Running a slate's build, wherever it runs: in its frame in Coord (frame.tsx), or in an exported
// copy (exportRuntime.tsx). The build is one CommonJS module whose imports of the stack are
// require calls, answered by `require`.
import * as React from 'react';
import { Alert } from '@envsemble/envui';

export type Module = Record<string, unknown>;

/** The component a slate's build exports, evaluated with `require` answering its imports of the stack. */
export function evaluateSlate(code: string, require: (specifier: string) => Module, name: string): React.ComponentType {
  const module = { exports: {} as Module };
  new Function('require', 'module', 'exports', code + '\n//# sourceURL=coord-slate/' + encodeURIComponent(name) + '.js')(require, module, module.exports);
  const Component = (module.exports.default ?? module.exports.Slate ?? module.exports.Page) as React.ComponentType | undefined;
  if (typeof Component !== 'function') throw new Error('A slate exports its component as the default: export default function Slate() { … }.');
  return Component;
}

/** The slate, or why it failed: a failure is shown in its place, and told (`onError`). */
export class SlateBoundary extends React.Component<{ build: number; onError?(message: string): void; children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { this.props.onError?.(error.message); }
  componentDidUpdate(previous: { build: number }) { if (previous.build !== this.props.build && this.state.error) this.setState({ error: null }); }
  render() { return this.state.error ? <SlateFailed message={this.state.error.message} /> : this.props.children; }
}

/** Why a slate failed as it ran, in its place. */
export function SlateFailed({ message }: { message: string }) {
  return <div className="slate-failed"><Alert tone="danger" title="This slate failed">{message}</Alert></div>;
}
