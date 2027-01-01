// Puts one of the two looks on the page and swaps them in place.
import { getLanguage } from '../../lib/i18n';
import { onChange } from './model';
import { onHabits } from './habits';
import { h, reducedMotion, startLook } from './dom';
import type { Look, LookHost, LookName, Place } from './look';
import { mountFocus } from './focus';
import { mountOrbit } from './orbit';
import baseCss from './base.css?inline';
import habitCss from './habit.css?inline';
import focusCss from './focus/style.css?inline';
import focusMapCss from './focus/map.css?inline';
import focusModesCss from './focus/map-modes.css?inline';
import focusGraphCss from './focus/graph.css?inline';
import focusListsCss from './focus/lists.css?inline';
import orbitCss from './orbit/style.css?inline';
import orbitSceneCss from './orbit/scene.css?inline';
import orbitPanelCss from './orbit/panel.css?inline';

type Theme = 'light' | 'dark';
const PLACE_KEY = 'ritm.goals.place.v1';
const LEAVE_MS = 150;
const ENTER_MS = 320;
const CSS_OF: Record<LookName, string> = {
  focus: [
    focusCss,
    focusMapCss,
    focusModesCss,
    focusGraphCss,
    focusListsCss,
    habitCss,
    baseCss,
  ].join('\n'),
  orbit: [orbitCss, orbitSceneCss, orbitPanelCss, habitCss, baseCss].join('\n'),
};
const MOUNT: Record<LookName, (host: LookHost) => Look> = { focus: mountFocus, orbit: mountOrbit };

/** Look and section survive a reload, what was in focus lives until then. */
let place: Place = { look: 'focus', section: 'map', key: null, ...savedPlace() };

function savedPlace(): Partial<Place> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PLACE_KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    const { look, section } = saved as Record<string, unknown>;
    return {
      ...(look === 'orbit' || look === 'focus' ? { look } : {}),
      ...(section === 'graph' || section === 'map' || section === 'goals' || section === 'wishes'
        ? { section }
        : {}),
    };
  } catch {
    return {}; // preferences are optional
  }
}
function savePlace(): void {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify({ look: place.look, section: place.section }));
  } catch {
    /* storage may be unavailable */
  }
}

export interface GoalsView {
  setTheme: (theme: Theme) => void;
  destroy: () => void;
}
interface GoalsHost {
  theme: Theme;
  toggleTheme: (trigger: Element) => void;
  tell: LookHost['tell'];
}

export function mountGoals(element: HTMLElement, host: GoalsHost): GoalsView {
  const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
  const style = h('style');
  let theme = host.theme;
  let frame = h('div');
  let look: Look | null = null;
  let stop = () => {};
  let leaving = 0;
  const lookHost: LookHost = {
    ...host,
    place: () => place,
    moved(patch) {
      place = { ...place, ...patch };
      savePlace();
    },
    switchLook(next) {
      if (leaving) return;
      frame.inert = true;
      frame.classList.add('is-leaving');
      leaving = window.setTimeout(
        () => {
          leaving = 0;
          place = { ...place, look: next };
          savePlace();
          show();
          frame.querySelector<HTMLElement>(`[data-look='${next}']`)?.focus({ preventScroll: true });
          if (!reducedMotion())
            frame.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: ENTER_MS,
              easing: 'ease-out',
            });
        },
        reducedMotion() ? 0 : LEAVE_MS,
      );
    },
  };
  function show() {
    stop();
    frame = h('div', {
      class: 'app',
      'data-theme': theme,
      'data-look': place.look,
      lang: getLanguage(),
    });
    style.textContent = CSS_OF[place.look];
    root.replaceChildren(style, frame);
    stop = startLook(frame);
    look = MOUNT[place.look](lookHost);
  }
  show();
  const unsubscribe = onChange(() => look?.sync());
  const stopMarks = onHabits(() => look?.marks());
  return {
    setTheme(next) {
      theme = next;
      if (frame.dataset.theme === next) return;
      frame.dataset.theme = next;
      look?.repaint?.();
    },
    destroy() {
      window.clearTimeout(leaving);
      unsubscribe();
      stopMarks();
      stop();
      look = null;
      root.replaceChildren();
    },
  };
}
