// Colours and icons both looks use, so that the same thing looks the same in each.
export const HUES = [
  '#e8638c',
  '#4f8ff0',
  '#8a6cf0',
  '#22afbd',
  '#3fae78',
  '#dd9032',
  '#ee7350',
  '#c069de',
];
export const DIR_ICONS = ['heart', 'book', 'case', 'chat', 'coin', 'home', 'people', 'moon'];
export const hue = (d: number): string => (d < 0 ? '#a67df0' : HUES[d]);
export const dirIcon = (d: number): string => (d < 0 ? 'star' : DIR_ICONS[d]);

const BY_WORD: [RegExp, string][] = [
  [/силов|strength|gym|зал/, 'dumbbell'],
  [/сон|sleep/, 'bed'],
  [/вод|water/, 'drop'],
  [/прогул|walk|бег|run/, 'walk'],
  [/растяж|stretch|йог|yoga/, 'stretch'],
  [/трат|spend/, 'receipt'],
  [/конспект|notes|писа|write/, 'pen'],
  [/задач|exercis|task/, 'tasks'],
  [/чита|read|книг|book|лекц|lectur/, 'book'],
  [/фокус|focus/, 'clock'],
  [/почт|inbox|mail/, 'mail'],
  [/план|plan/, 'calendar'],
  [/слов|word/, 'cards'],
  [/вслух|aloud|speak/, 'mic'],
  [/отлож|aside|накоп|save/, 'save'],
  [/порядок|tidy/, 'star'],
  [/убор|clean/, 'broom'],
  [/телефона|phone-free/, 'quiet'],
  [/звон|call/, 'phone'],
  [/встреч|friend|друг/, 'cup'],
  [/хобби|hobby|рис|draw/, 'brush'],
];
/** Icon that fits the words of an action, or the icon of its direction. */
export function iconFor(name: string, dir: number): string {
  const low = name.toLowerCase();
  return BY_WORD.find(([re]) => re.test(low))?.[1] ?? DIR_ICONS[dir];
}
