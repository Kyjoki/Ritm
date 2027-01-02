// Puts one of the two looks on the page and swaps them in place.
import { getLanguage } from '../../lib/i18n';
import { onChange } from './model';
import { onHabits } from './habits';
import { h, reducedMotion, startLook } from './dom';
import type { Look, LookHost, LookName } from './look';
import { getPlace, movePlace } from './place';
import { mountFocus } from './focus';
import { mountOrbit } from './orbit';
import baseCss from './base.css?inline';
import habitCss from './habit.css?inline';
import dueCss from './due.css?inline';
import tieCss from './tie.css?inline';
import focusCss from './focus/style.css?inline';
import focusMapCss from './focus/map.css?inline';
import focusModesCss from './focus/map-modes.css?inline';
import focusGraphCss from './focus/graph.css?inline';
import focusListsCss from './focus/lists.css?inline';
import orbitCss from './orbit/style.css?inline';
import orbitSceneCss from './orbit/scene.css?inline';
import orbitPanelCss from './orbit/panel.css?inline';

type Theme = 'light' | 'dark';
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
    dueCss,
    tieCss,
    baseCss,
  ].join('\n'),
  orbit: [orbitCss, orbitSceneCss, orbitPanelCss, habitCss, dueCss, tieCss, baseCss].join('\n'),
};
const MOUNT: Record<LookName, (host: LookHost) => Look> = { focus: mountFocus, orbit: mountOrbit };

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
    place: getPlace,
    moved: movePlace,
    switchLook(next) {
      if (leaving) return;
      frame.inert = true;
      frame.classList.add('is-leaving');
      leaving = window.setTimeout(
        () => {
          leaving = 0;
          movePlace({ look: next });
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
      'data-look': getPlace().look,
      lang: getLanguage(),
    });
    style.textContent = CSS_OF[getPlace().look];
    root.replaceChildren(style, frame);
    stop = startLook(frame);
    look = MOUNT[getPlace().look](lookHost);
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
