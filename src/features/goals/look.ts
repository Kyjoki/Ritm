// «Орбита» and «Фокус» show the same data. Switching keeps the section and whatever was in focus.
import { h, icon } from './dom';
import { tr } from './model';

export type LookName = 'orbit' | 'focus';
export type Section = 'graph' | 'map' | 'goals' | 'wishes';
/** What is open now; `key` is `d:3`, `a:<id>` or null for the whole map. */
export interface Place {
  look: LookName;
  section: Section;
  key: string | null;
}
export interface LookHost {
  place: () => Place;
  /** The look reports every move, so that the other one can open in the same place. */
  moved: (patch: Partial<Place>) => void;
  switchLook: (look: LookName) => void;
  toggleTheme: (trigger: Element) => void;
  tell: (text: string, undo: () => void) => void;
}
export interface Look {
  /** Data changed. */
  sync: () => void;
  /** Marks of the habits changed. */
  marks: () => void;
  /** The theme changed. */
  repaint?: () => void;
}

export function lookSwitch(current: LookName, host: LookHost): HTMLElement {
  const names: Record<LookName, string> = { orbit: tr('Орбита'), focus: tr('Фокус') };
  return h(
    'div',
    { class: 'looks glass', role: 'group', 'aria-label': tr('Вид раздела') },
    (['orbit', 'focus'] as const).map((look) =>
      h(
        'button',
        {
          type: 'button',
          'data-look': look,
          title: names[look],
          'aria-pressed': String(look === current),
          onclick: () => {
            if (look !== current) host.switchLook(look);
          },
        },
        icon(look === 'orbit' ? 'orbit' : 'lens'),
        h('span', {}, names[look]),
      ),
    ),
  );
}
export const themeButton = (cls: string, host: LookHost): HTMLElement =>
  h(
    'button',
    {
      type: 'button',
      class: `${cls} theme-button`,
      'aria-label': tr('Сменить тему'),
      title: tr('Сменить тему'),
      onclick: (e) => host.toggleTheme(e.currentTarget),
    },
    icon('sun'),
    icon('moon'),
  );
