export type Theme = 'light' | 'dark' | 'system';
export type Language = 'ru' | 'en';
export type Priority = 'low' | 'normal' | 'high';
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';
export type TaskKind = 'task' | 'event';

export type HabitIcon = 'sparkles' | 'book' | 'activity' | 'droplet' | 'moon' | 'target';

export interface HabitInput {
  title: string;
  icon?: HabitIcon;
  /** Days of the week, Sunday = 0. Omitted means every day for older habits. */
  weekdays?: number[];
  /** Null or omitted means one tap completes the day. */
  target?: number | null;
  unit?: string;
  archived?: boolean;
}
export interface Habit extends HabitInput {
  id: string;
  startDate: string;
  completedDates: string[];
  /** Progress is stored by local calendar date; legacy completedDates remain valid. */
  progressByDate?: Record<string, number>;
  /** Effective weekday/archive history. The latest period from or before a day applies. */
  periods?: { from: string; weekdays: number[]; archived: boolean }[];
  /** Milestone thresholds earned at least once. */
  achievements?: number[];
  createdAt: string;
  updatedAt: string;
}

/** Finance amounts use integer hundredths for the four supported currencies. */
export type FinanceCurrency = 'KZT' | 'USD' | 'EUR' | 'RUB';
export type FinanceEntryInput =
  | {
      type: 'transfer';
      amountMinor: number;
      currency: FinanceCurrency;
      date: string;
      fromAccountId: string;
      toAccountId: string;
      note: string;
    }
  | {
      type: 'account';
      valueMinor: number;
      currency: FinanceCurrency;
      asOf: string;
      note: string;
    }
  | {
      type: 'income';
      amountMinor: number;
      currency: FinanceCurrency;
      date: string;
      category: string;
      /** Account or deposit of the same currency; absent means the main account. */
      accountId?: string;
      note: string;
    }
  | {
      type: 'expense';
      amountMinor: number;
      currency: FinanceCurrency;
      date: string;
      category: string;
      /** Account or deposit of the same currency; absent means the main account. */
      accountId?: string;
      note: string;
    }
  | {
      type: 'deposit';
      name: string;
      valueMinor: number;
      currency: FinanceCurrency;
      asOf: string;
      note: string;
    }
  | {
      type: 'stock';
      name: string;
      valueMinor: number;
      currency: FinanceCurrency;
      asOf: string;
      note: string;
      exchange?: 'KASE' | 'AIX';
      ticker?: string;
      quantity?: number;
      unitPriceMinor?: number;
      purchasePriceMinor?: number;
    };
export type FinanceEntry = FinanceEntryInput & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export interface TaskInput {
  title: string;
  description: string;
  date: string | null;
  time: string | null;
  duration: number;
  priority: Priority;
  repeat: Repeat;
  kind: TaskKind;
  completed: boolean;
  calendarEntry?: boolean;
  colorId?: string | null;
}
export interface Task extends TaskInput {
  id: string;
  completedDates: string[];
  createdAt: string;
  updatedAt: string;
}
export interface Settings {
  displayName: string;
  email: string;
  theme: Theme;
  sidebar: 'dark' | 'light';
  language: Language;
  timeZone: string;
  notifications: boolean;
  dailyBriefing: boolean;
  workDayStart: string;
  workDayEnd: string;
}
export interface ScheduleTime {
  date: string | null;
  time: string | null;
  duration: number;
}
export interface ScheduleProposal {
  id: string;
  taskId: string;
  title: string;
  before: ScheduleTime;
  after: ScheduleTime;
  reason: string;
  status: 'pending' | 'applied' | 'rejected' | 'undone';
  taskUpdatedAt: string;
}
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  proposals: ScheduleProposal[];
  steps: string[];
  ideaReview?: IdeaReviewReport;
}
export type ChatMode = 'assistant' | 'idea_review';
export type IdeaExpertId = 'value' | 'feasibility' | 'resources' | 'risks';
export type IdeaVerdict = 'promising' | 'needs_testing' | 'weak';
export interface IdeaExpertOpinion {
  verdict: IdeaVerdict;
  summary: string;
  strengths: string[];
  concerns: string[];
  assumptions: string[];
  firstTest: string;
}
export interface IdeaExpertReview extends IdeaExpertOpinion {
  id: IdeaExpertId;
}
export interface IdeaReviewSynthesis {
  verdict: IdeaVerdict;
  summary: string;
  agreements: string[];
  disagreements: string[];
  questions: string[];
  nextSteps: string[];
}
export interface IdeaReviewReport {
  version: 1;
  model: string;
  experts: IdeaExpertReview[];
  synthesis: IdeaReviewSynthesis;
  discussion?: {
    round: number;
    parentMessageId: string;
    rootMessageId: string;
    changes: string[];
    verdictChanges: { id: IdeaExpertId; before: IdeaVerdict; after: IdeaVerdict }[];
  };
}
export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}
export interface AiStatus {
  configured: boolean;
  model: string;
  source: 'environment' | 'saved' | 'none';
}
export interface Bootstrap {
  tasks: Task[];
  settings: Settings;
  conversations: Conversation[];
  aiStatus: AiStatus;
}
export interface ProposalResult {
  tasks: Task[];
  conversation: Conversation;
}
export interface ApiErrorBody {
  error: string;
  code?: string;
  retryAfterSeconds?: number;
}

export interface GoogleCalendarStatus {
  configured: boolean;
  status: 'unconfigured' | 'disconnected' | 'connected' | 'reauth_required';
  mode: 'readwrite';
  calendarId: 'primary';
  lastFetchedAt: string | null;
  extendedColors?: boolean;
  tasksEnabled?: boolean;
}
export interface GoogleOAuthSetup {
  configured: boolean;
  source: 'environment' | 'saved' | 'none';
  clientId: string;
  hasClientSecret: boolean;
  redirectUri: string | null;
}
export interface GoogleOAuthSetupInput {
  clientId: string;
  clientSecret?: string;
}
export interface GoogleCalendarEvent {
  id: string;
  source: 'google';
  calendarId: 'primary';
  title: string;
  description: string;
  etag: string;
  start: { date?: string; dateTime?: string };
  end: { date?: string; dateTime?: string };
  timeZone: string;
  allDay: boolean;
  busy: boolean;
  readOnly: boolean;
  colorId?: string;
  recurring?: boolean;
  readOnlyReason?: string;
  taskLink?: boolean;
  taskUnavailableReason?: string;
  googleTask?: GoogleTaskCompletion;
}
export interface GoogleTaskCompletion {
  taskListId: string;
  id: string;
  etag: string;
  status: 'needsAction' | 'completed';
  completed?: string;
  connectionId: string;
}
export interface GoogleTasksStatus {
  status: 'enabled' | 'permission_required' | 'unavailable' | 'partial';
  message?: string;
}
export interface GoogleCalendarResult {
  events: GoogleCalendarEvent[];
  from: string;
  to: string;
  timeZone: string;
  fetchedAt: string;
  partial: boolean;
  tasks?: GoogleTasksStatus;
}
export interface GoogleEventInput {
  title: string;
  description: string;
  date: string;
  time: string | null;
  duration: number;
  allDay: boolean;
  colorId?: string | null;
  repeat?: Repeat;
}
export interface GoogleTransferResult {
  event: GoogleCalendarEvent;
  transferredTaskId: string;
}
export interface TelegramStatus {
  configured: boolean;
  linked: boolean;
  botUsername?: string;
  account?: { username?: string; firstName: string };
  pairingUrl?: string;
  pairingExpiresAt?: number;
}

export type WorkoutKind = 'programs' | 'sessions' | 'records' | 'settings';
export interface WorkoutDoc {
  id: string;
  updatedAt: string;
  data: Record<string, unknown>;
}
export interface WorkoutsSnapshot {
  programs: WorkoutDoc[];
  sessions: WorkoutDoc[];
  records: WorkoutDoc[];
  settings: WorkoutDoc[];
}

/** One goal of the «Цели» section: `d` is the direction 0..7, `p` is the progress in percent. */
export interface GoalItem {
  n: string;
  d: number;
  p: number;
  /** Day of the deadline; null when it was removed, missing when it was never set. */
  due?: string | null;
  /** Actions tied to the goal, by their text in lower case; missing when none were ever tied. */
  acts?: string[];
}
/** The 9×9 map. The same text in several squares is one action. */
export interface GoalsMap {
  /** null means the default name in the language of the interface. */
  core: string | null;
  dirs: (string | null)[];
  /** Eight directions with eight squares each. */
  acts: ({ n: string } | null)[][];
  /** Extra directions an action affects; the key is its text in lower case. */
  also: Record<string, number[]>;
  /** Habit id of an action, by the same key. Missing in a map that an older page sends. */
  links?: Record<string, string>;
  goals: GoalItem[];
  wishes: string[];
}
export interface GoalsSnapshot {
  map: GoalsMap;
  /** Grows with every saved change; 0 before the first one. */
  revision: number;
}
