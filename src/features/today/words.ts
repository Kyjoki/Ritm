import { translate, type Language } from '../../lib/i18n';
import { formatDate } from '../../lib/date';
import { addDays } from '../calendar-utils';

const rules = new Intl.PluralRules('ru');
function counted(count: number, language: Language, one: string, few: string, many: string) {
  // English needs only two forms; the Russian text is the key of both.
  const form = language === 'en' ? (count === 1 ? 'one' : 'many') : rules.select(count);
  const source = form === 'one' ? one : form === 'few' ? few : many;
  return translate(language, source, { count });
}
export const leftText = (count: number, language: Language): string =>
  counted(
    count,
    language,
    'Осталось {count} дело',
    'Осталось {count} дела',
    'Осталось {count} дел',
  );
export const doneText = (count: number, language: Language): string =>
  counted(count, language, '{count} дело за день', '{count} дела за день', '{count} дел за день');
export const daysText = (count: number, language: Language): string =>
  counted(count, language, '{count} день', '{count} дня', '{count} дней');
/** Only the word, for a number that stands on its own line. */
export const daysWord = (count: number, language: Language): string =>
  counted(count, language, 'день', 'дня', 'дней');
export function sinceText(date: string, today: string, language: Language): string {
  return date === addDays(today, -1)
    ? translate(language, 'Со вчера')
    : translate(language, 'С {date}', {
        date: formatDate(date, { day: 'numeric', month: 'long' }, language),
      });
}
