import { useEffect, useRef, type ReactNode } from 'react';
import { startHeroField } from './heroField.ts';

/**
 * The hero: what Coord is and its downloads, over a field of the logo's cubes that moves as water does
 * (field.ts, drawn by heroField.ts). The canvas is behind everything and takes no events; without WebGL
 * it stays hidden, and the page is as it would be without it.
 */
export function HeroField({ children }: { children: ReactNode }) {
  const hero = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => startHeroField(canvas.current!, hero.current!), []);
  return <div className="hero" ref={hero}>
    <canvas className="hero-field" ref={canvas} aria-hidden="true" />
    {children}
  </div>;
}
