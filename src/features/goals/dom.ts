// Small DOM helpers of the section. Everything lives in one frame inside a shadow root, so the
// styles of the two looks cannot meet the styles of the app.
import { ICONS } from './icons';

type Handler<E extends Event> = (event: E & { currentTarget: HTMLElement }) => void;
interface Attrs {
  onclick?: Handler<MouseEvent>;
  onsubmit?: Handler<SubmitEvent>;
  onkeydown?: Handler<KeyboardEvent>;
  onblur?: Handler<FocusEvent>;
  [name: string]: unknown;
}
type Kid = Node | string | null | undefined | false;
type Kids = (Kid | Kid[])[];

export const targetOf = (event: Event): Element => event.target as Element;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...kids: Kids
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (typeof value === 'function')
      element.addEventListener(name.slice(2), value as EventListener);
    else if (name === 'style') element.style.cssText = String(value);
    else if (value !== false && value != null) element.setAttribute(name, String(value));
  }
  element.append(
    ...kids.flat().filter((kid): kid is Node | string => kid != null && kid !== false),
  );
  return element;
}
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | null | undefined> = {},
  ...kids: (Node | string | Node[])[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs))
    if (value != null) element.setAttribute(name, String(value));
  element.append(...kids.flat());
  return element;
}
export const icon = (name: string): SVGSVGElement =>
  svg(
    'svg',
    {
      viewBox: '0 0 24 24',
      class: 'i',
      'aria-hidden': 'true',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.8,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    svg('path', { d: ICONS[name] }),
  );
/** First match that is known to exist. */
export function pick<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Goals: no ${selector}`);
  return found;
}

// ---- the look that is on screen ----
let frame: HTMLElement = document.createElement('div');
let life = new AbortController();
/** Start a look in this frame; the returned function removes all its listeners. */
export function startLook(next: HTMLElement): () => void {
  life.abort();
  frame = next;
  const mine = (life = new AbortController());
  return () => mine.abort();
}
export const getFrame = (): HTMLElement => frame;
export const signal = (): AbortSignal => life.signal;
export const isPhone = (): boolean => frame.clientWidth <= 760;
export const activeElement = (): Element | null =>
  (frame.getRootNode() as ShadowRoot).activeElement ?? null;
/** Position of a pointer inside the frame. */
export function inFrame(event: { clientX: number; clientY: number }): { x: number; y: number } {
  const box = frame.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}
export function observeSize(element: Element, onResize: () => void): () => void {
  const observer = new ResizeObserver(onResize);
  observer.observe(element);
  const stop = () => observer.disconnect();
  life.signal.addEventListener('abort', stop);
  return () => {
    life.signal.removeEventListener('abort', stop);
    stop();
  };
}
const sizesItself = (): boolean => CSS.supports('field-sizing', 'content');
/** Older Safari and Firefox do not grow a textarea with its text. */
export function fitHeight(field: HTMLTextAreaElement): void {
  if (sizesItself() || !field.offsetWidth) return;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}
export function later(run: () => void, delay: number): number {
  const mine = life.signal;
  return window.setTimeout(() => {
    if (!mine.aborted) run();
  }, delay);
}
export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
