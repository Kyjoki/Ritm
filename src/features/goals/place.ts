// What is open in the section. Look and section survive a reload, what was in focus lives until then.
import type { Place } from './look';
import { id } from './model';

const PLACE_KEY = 'ritm.goals.place.v1';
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
export const getPlace = (): Place => place;
export function movePlace(patch: Partial<Place>): void {
  place = { ...place, ...patch };
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify({ look: place.look, section: place.section }));
  } catch {
    /* storage may be unavailable */
  }
}
/** The section opens on this goal the next time it is shown. */
export const placeOnGoal = (name: string): void =>
  movePlace({ section: 'goals', key: `g:${id(name)}` });
