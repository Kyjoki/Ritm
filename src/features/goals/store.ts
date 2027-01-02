// Keeps the map on the server: changes are sent at once, one request at a time.
import type { GoalsMap, GoalsSnapshot } from '../../../shared/types';
import { api, ApiError } from '../../lib/api';
import { onPersist, onRefuse, replaceMap, tr } from './model';

const RETRY_MS = 15_000;
const UNSENT_KEY = 'ritm.goals.unsent.v1';
let snapshot: GoalsSnapshot | null = null;
let waiting: GoalsMap | null = null;
let inFlight: GoalsMap | null = null;
let retry = 0;
/** The owner already knows that changes wait for the connection. */
let warned = false;
/** Maps that were sent but got no answer: the server may have saved them. */
const unsure = new Set<string>();
let complain: (message: string) => void = () => {};

export const isLoaded = (): boolean => snapshot !== null;

/** The same text for equal maps; the database does not keep the order of the keys. */
const printOf = (map: GoalsMap): string =>
  JSON.stringify([
    map.core,
    map.dirs,
    map.acts.map((row) => row.map((a) => a?.n ?? null)),
    Object.entries(map.also).sort(([a], [b]) => (a < b ? -1 : 1)),
    Object.entries(map.links ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)),
    map.goals.map((g) => [g.n, g.d, g.p, g.due ?? null, g.acts ?? []]),
    map.wishes,
  ]);
/** An answer cut short on its way counts as no answer. */
function whole(answer: GoalsSnapshot | null): GoalsSnapshot {
  if (typeof answer?.revision === 'number') return answer;
  throw new ApiError(tr('Не удалось загрузить цели.'), 0, 'NETWORK');
}

/** Changes that are not on the server yet survive a reload of the page. */
function rememberUnsent(): void {
  const map = waiting ?? inFlight;
  try {
    if (map && snapshot)
      localStorage.setItem(UNSENT_KEY, JSON.stringify({ map, revision: snapshot.revision }));
    else localStorage.removeItem(UNSENT_KEY);
  } catch {
    // Without storage the changes live as long as the page does.
  }
}
function takeUnsent(): GoalsSnapshot | null {
  try {
    const kept = JSON.parse(localStorage.getItem(UNSENT_KEY) ?? 'null') as GoalsSnapshot | null;
    localStorage.removeItem(UNSENT_KEY);
    return kept;
  } catch {
    return null;
  }
}

function show(next: GoalsSnapshot): void {
  const first = !snapshot;
  if (snapshot && next.revision <= snapshot.revision) return;
  snapshot = next;
  const unsent = first ? takeUnsent() : null;
  // An older page kept its changes without the links to habits.
  const kept = unsent && { ...unsent, map: { links: next.map.links ?? {}, ...unsent.map } };
  if (!kept || printOf(kept.map) === printOf(next.map)) return replaceMap(next.map);
  if (kept.revision !== next.revision) {
    complain(tr('Цели изменились на другом устройстве. Показана свежая версия.'));
    return replaceMap(next.map);
  }
  replaceMap(kept.map);
  waiting = kept.map;
  rememberUnsent();
  void send();
}
/** Ask the server for the map; changes that are still on their way win over the answer. */
export async function loadGoals(signal?: AbortSignal): Promise<void> {
  if (waiting || inFlight) return send();
  const next = whole(await api.goals(signal));
  if (!waiting && !inFlight) show(next);
}
async function send(): Promise<void> {
  if (inFlight || !waiting || !snapshot) return;
  const map = waiting;
  inFlight = map;
  waiting = null;
  window.clearTimeout(retry);
  retry = 0;
  try {
    snapshot = whole(await api.saveGoals(map, snapshot.revision));
    warned = false;
    unsure.clear();
  } catch (error) {
    await recover(map, error);
  } finally {
    inFlight = null;
    rememberUnsent();
  }
  // A change made during the request goes next, unless the request has just failed.
  if (waiting && !retry) await send();
}
async function recover(map: GoalsMap, error: unknown): Promise<void> {
  if (error instanceof ApiError && [400, 409, 413].includes(error.status)) {
    try {
      const fresh = whole(await api.goals());
      const own = error.status === 409 && unsure.has(printOf(fresh.map));
      unsure.clear();
      snapshot = fresh;
      if (own) {
        // The "other version" is our own change whose answer got lost: go on from it.
        waiting ??= map;
        return;
      }
      // The server keeps another version: show it instead of overwriting.
      waiting = null;
      complain(error.message);
      replaceMap(fresh.map);
      return;
    } catch {
      // No answer either: the change stays here and is sent again below.
    }
  } else unsure.add(printOf(map));
  // A lost session already sends the owner to the login page.
  if (!warned && !(error instanceof ApiError && error.status === 401))
    complain(tr('Нет связи. Изменения сохранятся, когда она появится.'));
  warned = true;
  waiting ??= map;
  retry = window.setTimeout(() => void send(), RETRY_MS);
}
onPersist((map) => {
  waiting = map;
  rememberUnsent();
  if (!retry) void send();
});
onRefuse((message) => complain(message));

/** Keep the map fresh while the section is open. */
export function watchGoals(onProblem: (message: string) => void): () => void {
  complain = onProblem;
  const life = new AbortController();
  const refresh = () => {
    if (document.hidden) return;
    void loadGoals(life.signal).catch(() => undefined); // the map on screen stays usable
  };
  const options = { signal: life.signal };
  window.addEventListener('focus', refresh, options);
  window.addEventListener('online', refresh, options);
  document.addEventListener('visibilitychange', refresh, options);
  return () => life.abort();
}
