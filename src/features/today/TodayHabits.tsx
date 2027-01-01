import {
  Activity,
  BookOpen,
  Check,
  ChevronRight,
  Droplet,
  Moon,
  Sparkles,
  Target,
} from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import type { Habit } from '../../../shared/types';
import { useI18n } from '../../lib/i18n';
import { tapHabitById } from '../goals/habits';
import { habitColor, habitProgress, habitStreak, habitTarget } from '../habit-utils';
import { TodayRing } from './TodayRing';
import { daysText } from './words';

const ICONS = {
  sparkles: Sparkles,
  book: BookOpen,
  activity: Activity,
  droplet: Droplet,
  moon: Moon,
  target: Target,
};

function HabitButton({ habit, today }: { habit: Habit; today: string }) {
  const { language, t: tr } = useI18n();
  const [tapped, setTapped] = useState(false);
  const target = habitTarget(habit);
  const count = habitProgress(habit, today);
  const done = count >= target;
  const streak = habitStreak(habit, today);
  const Icon = done ? Check : ICONS[habit.icon ?? 'sparkles'];
  const note =
    target > 1
      ? tr('{count} из {target}', { count, target })
      : streak
        ? daysText(streak, language)
        : '';
  return (
    <button
      type="button"
      className={`today-habit${done ? ' is-done' : ''}${tapped ? ' is-tapped' : ''}`}
      style={{ '--habit': habitColor(habit) } as CSSProperties}
      aria-pressed={done}
      aria-label={[habit.title, note].filter(Boolean).join(', ')}
      title={habit.title}
      onClick={() => {
        setTapped(true);
        tapHabitById(habit.id);
      }}
      onAnimationEnd={() => setTapped(false)}
    >
      <span className="today-habit-dot">
        <TodayRing part={Math.min(1, count / target)} stroke={3.5} />
        <Icon size={23} strokeWidth={done ? 2.8 : 1.9} aria-hidden="true" />
      </span>
      <span className="today-habit-name">{habit.title}</span>
      <small>{note}</small>
    </button>
  );
}

interface TodayHabitsProps {
  habits: Habit[];
  hasHabits: boolean;
  state: 'loading' | 'failed' | 'ready';
  today: string;
  onOpen: () => void;
  onRetry: () => void;
}
export function TodayHabits({
  habits,
  hasHabits,
  state,
  today,
  onOpen,
  onRetry,
}: TodayHabitsProps) {
  const { t: tr } = useI18n();
  const note = (text: string, action?: string, run?: () => void) => (
    <p className="today-note" role={state === 'ready' ? undefined : 'status'}>
      {text}{' '}
      {action ? (
        <button type="button" className="today-link" onClick={run}>
          {action}
        </button>
      ) : null}
    </p>
  );
  const body = () => {
    if (state === 'loading') return note(tr('Загружаем…'));
    if (state === 'failed')
      return note(tr('Не удалось загрузить привычки.'), tr('Повторить'), onRetry);
    if (!hasHabits)
      return note(tr('Начни с одной маленькой привычки.'), tr('Добавить привычку'), onOpen);
    if (!habits.length) return note(tr('Сегодня выходной от привычек.'));
    return (
      <div className="today-habits">
        {habits.map((habit) => (
          <HabitButton key={habit.id} habit={habit} today={today} />
        ))}
      </div>
    );
  };
  return (
    <section className="panel today-card" aria-labelledby="today-habits-title">
      <div className="today-card-head">
        <h2 id="today-habits-title">{tr('Привычки')}</h2>
        <button
          type="button"
          className="today-link"
          onClick={onOpen}
          aria-label={tr('Все привычки')}
        >
          {tr('Все')} <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
      {body()}
    </section>
  );
}
