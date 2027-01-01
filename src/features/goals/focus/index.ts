// «Фокус»: one direction at a time, large and calm.
import { S, findAction, spotOf, tr } from '../model';
import { getFrame, h, icon, signal } from '../dom';
import { hue } from '../palette';
import { lookSwitch, themeButton, type Look, type LookHost, type Section } from '../look';
import { createTable } from './table';
import { createGraph, type Landing } from './graph';
import { createGoals, createWishes } from './lists';
import { openEditor, type Anchor, type Target } from './editor';
import { lensFilter, morph, play, segment, trackHighlight } from './ui';

/** Direction that owns a key (`d:3`, `a:<id>`), -1 for the centre. */
const ownerOf = (key: string | null): number =>
  key?.[0] === 'd'
    ? Number(key.replace(/\D/g, ''))
    : key?.[0] === 'a'
      ? spotOf(key.slice(2)).d
      : -1;
const toGraphKey = (key: string | null) => key?.replace('d:', 'd') ?? 'core';
const fromGraphKey = (key: string) => (key === 'core' ? null : key.replace(/^d(?=\d)/, 'd:'));

/** Two layers of light that cross-fade when the direction changes. */
function createMood(frame: HTMLElement) {
  const layers = [0, 1].map(() => h('div', { class: 'mood', 'aria-hidden': 'true' }));
  let lit = 0;
  return {
    layers,
    set(d: number) {
      if (layers[lit].style.getPropertyValue('--tint') === hue(d)) return;
      lit = 1 - lit;
      layers[lit].style.setProperty('--tint', hue(d));
      layers.forEach((layer, i) => layer.classList.toggle('on', i === lit));
      frame.style.setProperty('--tint', hue(d));
    },
  };
}

export function mountFocus(host: LookHost): Look {
  const frame = getFrame(),
    first = host.place(),
    mood = createMood(frame);
  let section: Section | null = null,
    lastMap: Section = first.section === 'graph' ? 'graph' : 'map';
  const report = () => {
    if (!section) return;
    const key =
      section === 'graph' ? fromGraphKey(graph.focus) : table.focus < 0 ? null : `d:${table.focus}`;
    host.moved({ section, key });
  };
  const edit = (target: Target, anchor: Anchor) =>
    openEditor(target, anchor, { tell: host.tell, renamed: (from, to) => graph.renamed(from, to) });

  const table = createTable({
    openEditor: edit,
    openGoals: () => show('goals'),
    focus: ownerOf(first.key),
    onFocus(d) {
      mood.set(d);
      report();
    },
    onZoom: () => syncHeader(),
    tell: host.tell,
  });
  const graph = createGraph({
    onFocus(key) {
      table.setFocus(ownerOf(fromGraphKey(key)), { quiet: true });
      report();
    },
    openEditor(key, anchor) {
      edit(key[0] === 'a' ? { action: key.slice(2) } : { dir: ownerOf(fromGraphKey(key)) }, anchor);
    },
  });
  const pages = segment(
    tr('Раздел целей'),
    [
      { key: 'map', text: tr('Карта') },
      { key: 'goals', text: tr('Цели') },
      { key: 'wishes', text: tr('Желания') },
    ],
    (key: 'map' | 'goals' | 'wishes') => show(key === 'map' ? lastMap : key),
  );
  const kinds = segment(
    tr('Вид карты'),
    [
      { key: 'map', icon: 'grid', text: tr('Таблица') },
      { key: 'graph', icon: 'graph', text: tr('Граф') },
    ],
    (key: 'map' | 'graph') => show(key),
  );
  const goals = createGoals({
    openEditor: edit,
    openDirection(d) {
      table.setOut(false);
      table.setFocus(d, { quiet: true });
      show('map');
    },
  });
  const wishes = createWishes({
    target: () => pages.button('goals'),
    arrived: () =>
      play(pages.button('goals'), [{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], {
        duration: 420,
        fill: 'none',
      }),
    tell: host.tell,
  });
  const views = { map: table, graph, goals, wishes };
  const whole = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn glass whole',
      'aria-label': tr('Вся карта'),
      title: tr('Вся карта'),
      onclick: () => table.setOut(!table.out),
    },
    icon('fit'),
  );
  const main = h(
    'div',
    { class: 'main' },
    h(
      'header',
      { class: 'top' },
      h('h1', {}, tr('Цели')),
      lookSwitch('focus', host),
      pages.el,
      h('div', { class: 'top-tools' }, kinds.el, whole, themeButton('icon-btn glass', host)),
    ),
    Object.values(views).map((view) => view.el),
  );
  frame.append(...mood.layers, lensFilter(74, 15), main);

  function syncHeader() {
    const onMap = section === 'map' || section === 'graph';
    pages.sync(onMap || !section ? 'map' : (section as 'goals' | 'wishes'), {
      goals: S.goals.length,
      wishes: S.wishes.length,
    });
    kinds.sync(section === 'graph' ? 'graph' : 'map');
    kinds.el.classList.toggle('is-away', !onMap);
    kinds.el.inert = !onMap;
    whole.classList.toggle('is-away', section !== 'map');
    whole.inert = section !== 'map';
    whole.setAttribute('aria-pressed', String(table.out));
  }
  function openGraph(isFirst: boolean, squares: Map<string, Landing> | null) {
    const { focus, out } = table;
    const key = isFirst ? toGraphKey(first.key) : out || focus < 0 ? 'core' : `d${focus}`;
    const landed = graph.enter(key, squares);
    mood.set(ownerOf(fromGraphKey(graph.focus)));
    if (squares)
      morph(
        [...landed].map(([k, to]) => ({
          from: squares.get(k)!.rect,
          to,
          color: squares.get(k)!.color,
        })),
        true,
      );
  }
  function openTable(dots: Map<string, DOMRect> | null) {
    table.sync();
    mood.set(table.focus);
    table.enter();
    if (dots) {
      const pairs = [...table.rects()].flatMap(([k, { rect, color }]) => {
        const from = dots.get(k);
        return from ? [{ from, to: rect, color }] : [];
      });
      morph(pairs, false);
    }
    if (!table.out) table.enterSquares(dots ? 300 : 0);
  }
  function show(next: Section) {
    const before = section;
    if (before === next) return;
    const squares = before === 'map' ? table.rects() : null,
      dots = before === 'graph' ? graph.rects() : null;
    section = next;
    if (next === 'map' || next === 'graph') lastMap = next;
    for (const [key, view] of Object.entries(views))
      view.el.toggleAttribute('hidden', key !== next);
    frame.dataset.route = next;
    main.scrollTop = 0;
    syncHeader();
    if (next === 'graph') openGraph(before === null, squares);
    else if (next === 'map') openTable(dots);
    else {
      const page = next === 'goals' ? goals : wishes;
      page.sync();
      mood.set(-1);
      page.enter();
    }
    report();
  }

  addEventListener(
    'keydown',
    (e) => {
      if (section !== 'map' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.composedPath()[0];
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, dialog, [role="dialog"]')
      )
        return;
      if (target instanceof Element && target !== document.body && !frame.contains(target)) return;
      if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown'
      ) {
        e.preventDefault();
        table.move(e.key);
      }
      if (e.key === 'Escape' && !table.out) table.setOut(true);
      if (e.key === 'Enter' && table.out && target === document.body) table.setOut(false);
    },
    { signal: signal() },
  );
  trackHighlight();
  if (first.key?.[0] === 'a' && !findAction(first.key.slice(2))) host.moved({ key: null });
  show(first.section);
  return {
    sync() {
      syncHeader();
      table.sync();
      graph.sync();
      goals.sync();
      wishes.sync();
    },
    marks() {
      table.marks();
      graph.marks();
    },
  };
}
