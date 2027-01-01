import { getLanguage } from '../../lib/i18n';

type Forms = [one: string, few: string, many: string];
/** Word form for a number: 1 действие, 2 действия, 5 действий. */
function plural(n: number, ru: Forms, en: [string, string]): string {
  if (getLanguage() === 'en') return en[n === 1 ? 0 : 1];
  const rule = new Intl.PluralRules('ru').select(n);
  return ru[rule === 'one' ? 0 : rule === 'few' ? 1 : 2];
}
export const actionsWord = (n: number): string =>
  plural(n, ['действие', 'действия', 'действий'], ['action', 'actions']);
export const streakWord = (n: number): string =>
  `${n} ${plural(n, ['день подряд', 'дня подряд', 'дней подряд'], ['day in a row', 'days in a row'])}`;
export const dayWord = (n: number): string =>
  `${n} ${plural(n, ['день', 'дня', 'дней'], ['day', 'days'])}`;
export const linksWord = (n: number): string =>
  plural(n, ['связь', 'связи', 'связей'], ['link', 'links']);
