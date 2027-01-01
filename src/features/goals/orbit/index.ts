// «Орбита»: the map is the page, everything else floats over it.
import { S, findAction, tr } from '../model';
import { getFrame, h, icon, isPhone, later, observeSize, signal, targetOf } from '../dom';
import { lookSwitch, themeButton, type Look, type LookHost, type Section } from '../look';
import { createScene } from './scene';
import { createPanel } from './panel';
import { liquidGlass } from './glass';
import { bodyKey, iconButton, type Go } from './parts';
import type { Mode } from './lines';
import type { Free } from './camera';

const MODE: Record<Section, Mode> = {
  graph: 'graph',
  map: 'table',
  goals: 'goals',
  wishes: 'wishes',
};
const PANEL_W = 340,
  EDGE = 16,
  TOP = 84;
const PHONE_TOP = 126;
/** Height of the closed sheet on a phone; the same number stands in panel.css. */
const SHEET_PEEK = 188;
const isMap = (section: Section) => section === 'graph' || section === 'map';

/** Segmented control with one thumb that travels between the options. */
function segmented<T extends string>(
  label: string,
  items: { value: T; icon?: string; text: string }[],
  pick: (value: T) => void,
) {
  const buttons = items.map((item) =>
    h(
      'button',
      {
        type: 'button',
        'data-value': item.value,
        title: item.text,
        onclick: () => pick(item.value),
      },
      item.icon ? icon(item.icon) : null,
      h('span', {}, item.text),
    ),
  );
  const thumb = h('i', { class: 'thumb', 'aria-hidden': 'true' });
  const el = h(
    'div',
    { class: 'segmented glass bends', role: 'group', 'aria-label': label },
    thumb,
    buttons,
  );
  let value: T | null = null;
  const measure = () => {
    const on = buttons.find((b) => b.dataset.value === value);
    if (!on?.offsetWidth) return;
    // The thumb keeps its layout box; clip-path opens exactly the chosen part of it.
    const right = el.clientWidth - on.offsetLeft - on.offsetWidth;
    thumb.style.clipPath = `inset(4px ${right}px 4px ${on.offsetLeft}px round 999px)`;
  };
  observeSize(el, measure);
  return {
    el,
    set(next: T) {
      value = next;
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === next)));
      measure();
    },
  };
}

export function mountOrbit(host: LookHost): Look {
  const frame = getFrame();
  const first = host.place();
  let section = first.section,
    selected = first.key;
  let lastMap: Section = section === 'map' ? 'map' : 'graph';

  function free(): Free {
    const W = frame.clientWidth,
      H = frame.clientHeight;
    if (!isPhone()) {
      const l = EDGE,
        r = W - PANEL_W - EDGE * 2;
      return {
        cx: (l + r) / 2,
        cy: (TOP + H - EDGE) / 2,
        w: Math.max(240, r - l),
        h: Math.max(240, H - TOP - EDGE),
      };
    }
    const sheet = frame.classList.contains('sheet-open') ? H * 0.52 : SHEET_PEEK;
    const bottom = H - sheet - 14;
    return {
      cx: W / 2,
      cy: (PHONE_TOP + bottom) / 2,
      w: Math.max(240, W - 16),
      h: Math.max(120, bottom - PHONE_TOP),
    };
  }

  /** The one way to change what is in focus; `to` also changes the section. */
  const go: Go = (key, to) => {
    let next = key === 'core' ? null : key,
      target: Section = to ?? section;
    if (!isMap(section) && !to) {
      if (next?.startsWith('d:')) next = null;
      if (next?.startsWith('w:')) target = 'wishes';
      if (next?.startsWith('g:')) target = 'goals';
    }
    selected = next;
    if (target !== section) return open(target);
    if (next && isPhone()) frame.classList.add('sheet-open');
    show();
  };
  const sections = segmented(
    tr('Раздел целей'),
    [
      { value: 'maps', text: tr('Карта') },
      { value: 'goals', text: tr('Цели') },
      { value: 'wishes', text: tr('Желания') },
    ],
    (value) => open(value === 'maps' ? lastMap : (value as Section)),
  );
  const views = segmented<'map' | 'graph'>(
    tr('Вид карты'),
    [
      { value: 'map', icon: 'grid', text: tr('Таблица') },
      { value: 'graph', icon: 'graph', text: tr('Граф') },
    ],
    (value) => open(value),
  );
  views.el.classList.add('views');
  const zoom = h(
    'div',
    { class: 'zoom glass bends' },
    iconButton('minus', tr('Отдалить'), () => scene.zoom(0.75)),
    iconButton('fit', tr('Показать всё'), () => scene.home()),
    iconButton('plus', tr('Приблизить'), () => scene.zoom(1.33)),
  );
  const bar = h(
    'header',
    { class: 'bar' },
    h('h1', {}, tr('Цели')),
    lookSwitch('orbit', host),
    sections.el,
    h('span', { class: 'gap' }),
    zoom,
    views.el,
    h('div', { class: 'bar-prefs glass' }, themeButton('icon-button', host)),
  );
  const stage = h('div', {
    class: 'stage',
    onclick: (e) => {
      if (!targetOf(e).closest('button, input, textarea')) go(null);
    },
  });
  frame.append(stage, bar);
  const scene = createScene({
    stage,
    free,
    isSmall: isPhone,
    onSelect(key, byKeyboard) {
      go(key);
      if (byKeyboard) panel.focus();
    },
  });
  const panel = createPanel({ go, tell: host.tell, scene, onSheet: () => scene.refocus() });
  frame.append(panel.el);

  function show() {
    host.moved({ section, key: selected && 'da'.includes(selected[0]) ? selected : null });
    panel.show(section, selected);
    scene.select(selected);
  }
  function open(next: Section) {
    section = next;
    if (isMap(next)) lastMap = next;
    const fits = isMap(next) ? 'da' : next[0]; // what can stay in focus in this section
    if (selected && !fits.includes(selected[0])) selected = null;
    frame.dataset.route = next;
    frame.classList.toggle('sheet-open', !isMap(next) || !!selected);
    sections.set(isMap(next) ? 'maps' : next);
    if (isMap(next)) views.set(next as 'map' | 'graph');
    views.el.inert = !isMap(next);
    zoom.inert = next === 'map';
    scene.setMode(MODE[next]);
    show();
  }
  const exists = (key: string) =>
    key[0] === 'd' ||
    (key[0] === 'a' && !!findAction(key.slice(2))) ||
    (key[0] === 'g' && S.goals.some((g) => bodyKey('g', g.n) === key));

  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !selected || e.defaultPrevented) return;
      if ((e.composedPath()[0] as Element).closest?.('input, textarea, dialog, [role="dialog"]'))
        return;
      go(null);
    },
    { signal: signal() },
  );
  const glass = liquidGlass();
  frame.querySelectorAll<HTMLElement>('.bends').forEach(glass.watch);
  open(section);
  let resizing = 0,
    size = `${frame.clientWidth}x${frame.clientHeight}`;
  observeSize(frame, () => {
    const now = `${frame.clientWidth}x${frame.clientHeight}`;
    if (now === size || !frame.clientWidth) return;
    size = now;
    clearTimeout(resizing);
    resizing = later(() => scene.resize(), 120);
  });
  later(() => frame.classList.add('is-ready'), 60);
  return {
    sync() {
      scene.sync();
      if (selected && !exists(selected)) go(null);
      panel.refresh();
    },
    marks() {
      scene.marks();
      panel.refresh();
    },
    repaint: () => scene.repaint(),
  };
}
