import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { isLoaded, loadGoals, watchGoals } from './goals/store';
import { setToday, watchHabits } from './goals/habits';
import { mountGoals, type GoalsView } from './goals/mount';
import '../styles/goals.css';

interface GoalsPageProps {
  theme: 'light' | 'dark';
  today: string;
  onToggleTheme: (trigger: Element) => void;
  onNotify: (message: string, error?: boolean, undo?: () => Promise<void>) => void;
}

/** The section draws itself: React only owns its frame, the theme and the messages. */
export function GoalsPage({ theme, today, onToggleTheme, onNotify }: GoalsPageProps) {
  const { language, t: tr } = useI18n();
  const [ready, setReady] = useState(isLoaded);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<GoalsView | null>(null);
  const latest = useRef({ theme, onToggleTheme, onNotify });
  useLayoutEffect(() => {
    latest.current = { theme, onToggleTheme, onNotify };
  });

  useEffect(() => {
    const life = new AbortController();
    const stopWatching = watchGoals((message) => latest.current.onNotify(message, true));
    loadGoals(life.signal)
      .then(() => {
        if (!life.signal.aborted) setReady(isLoaded());
      })
      .catch((failure: unknown) => {
        if (life.signal.aborted || isLoaded()) return;
        setError(failure instanceof Error ? failure.message : tr('Не удалось загрузить цели.'));
      });
    return () => {
      life.abort();
      stopWatching();
    };
  }, [attempt, tr]);

  useLayoutEffect(() => {
    if (!ready || !host.current) return;
    const mounted = mountGoals(host.current, {
      theme: latest.current.theme,
      toggleTheme: (trigger) => latest.current.onToggleTheme(trigger),
      tell: (text, undo) =>
        latest.current.onNotify(text, false, async () => {
          undo();
          latest.current.onNotify(tr('Действие отменено'));
        }),
    });
    view.current = mounted;
    return () => {
      mounted.destroy();
      view.current = null;
    };
  }, [ready, language, tr]);
  useLayoutEffect(() => view.current?.setTheme(theme), [theme]);
  useLayoutEffect(() => setToday(today), [today]);
  useEffect(() => watchHabits((message) => latest.current.onNotify(message, true)), []);

  if (ready) return <div className="goals-host" ref={host} />;
  return (
    <div className="goals-host goals-loading" role={error ? 'alert' : 'status'}>
      {error ? (
        <>
          <p>{error}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setError('');
              setAttempt((n) => n + 1);
            }}
          >
            <RefreshCw size={17} /> {tr('Попробовать снова')}
          </button>
        </>
      ) : (
        <LoaderCircle size={24} className="spinning" aria-label={tr('Загружаем цели')} />
      )}
    </div>
  );
}
