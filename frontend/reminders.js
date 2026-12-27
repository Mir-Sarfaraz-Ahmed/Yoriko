import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const REMINDER_STORAGE_KEY = 'yoriko_reminder_settings';
export const REMINDER_SKIPPED_DATE_KEY = 'yoriko_reminder_skipped_date';
export const REMINDER_CHANNEL_ID = 'yoriko_daily_checkin';
export const REMINDER_ACTION_TYPE_ID = 'YORIKO_DAILY_CHECKIN';

const REMINDER_BASE_ID = 9101;
const REMINDER_DAYS = 14;
const TEST_NOTIFICATION_ID = 9199;

const THEME_ICON_COLORS = {
  crimson: '#D92B2B',
  emerald: '#10B981',
  sky: '#3B82F6',
  mono: '#27272A',
};

export const DEFAULT_REMINDER_SETTINGS = {
  reminderEnabled: false,
  reminderTime: '21:30',
  reminderSmartSkip: true,
};

let initialized = false;

export function isNativeAndroidRemindersSupported() {
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadReminderSettings() {
  try {
    const raw = localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REMINDER_SETTINGS };
    const parsed = JSON.parse(raw);
    const time = typeof parsed.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.reminderTime)
      ? parsed.reminderTime
      : DEFAULT_REMINDER_SETTINGS.reminderTime;
    return {
      reminderEnabled: Boolean(parsed.reminderEnabled),
      reminderTime: time,
      reminderSmartSkip: parsed.reminderSmartSkip !== false,
    };
  } catch {
    return { ...DEFAULT_REMINDER_SETTINGS };
  }
}

export function saveReminderSettings(partial = {}) {
  const current = loadReminderSettings();
  const next = {
    reminderEnabled: partial.reminderEnabled !== undefined ? Boolean(partial.reminderEnabled) : current.reminderEnabled,
    reminderTime: typeof partial.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(partial.reminderTime)
      ? partial.reminderTime
      : current.reminderTime,
    reminderSmartSkip: partial.reminderSmartSkip !== undefined ? Boolean(partial.reminderSmartSkip) : current.reminderSmartSkip,
  };
  try {
    localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function getSkippedDate() {
  try {
    return localStorage.getItem(REMINDER_SKIPPED_DATE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSkippedDate(dateStr) {
  try {
    if (dateStr) localStorage.setItem(REMINDER_SKIPPED_DATE_KEY, dateStr);
    else localStorage.removeItem(REMINDER_SKIPPED_DATE_KEY);
  } catch {
    // ignore
  }
}

export function formatReminderTimeLabel(hhmm) {
  const [hStr, mStr] = String(hhmm || '21:30').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function getIconColorForTheme(accent) {
  const key = String(accent || 'crimson').toLowerCase();
  return THEME_ICON_COLORS[key] || THEME_ICON_COLORS.crimson;
}

export function getReminderStatusText({ settings, hasTodayTx = false }) {
  if (!settings?.reminderEnabled) return 'Reminders are off';
  const [hour, minute] = String(settings.reminderTime || '21:30').split(':').map(Number);
  const now = new Date();
  const todayTarget = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  const todayStr = getLocalDateStr(now);
  const timeLabel = formatReminderTimeLabel(settings.reminderTime);

  const alreadyPassed = todayTarget.getTime() <= now.getTime();
  const skippedByUser = getSkippedDate() === todayStr;
  const skippedByLog = Boolean(settings.reminderSmartSkip && hasTodayTx);

  if (skippedByLog) return `Skipped for today · Next: Tomorrow at ${timeLabel}`;
  if (skippedByUser) return `Skipped for today · Next: Tomorrow at ${timeLabel}`;
  if (alreadyPassed) return `Next reminder: Tomorrow at ${timeLabel}`;
  return `Next reminder: Today at ${timeLabel}`;
}

export async function initReminderPlatform({ onOpenAddTransaction, onSkippedToday } = {}) {
  if (!isNativeAndroidRemindersSupported() || initialized) return;
  initialized = true;

  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Daily Check-in',
      description: 'Quiet daily reminder to log your transactions',
      importance: 3,
      visibility: 1,
    });
  } catch {
    // ignore channel errors on older OS / web
  }

  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: REMINDER_ACTION_TYPE_ID,
          actions: [
            { id: 'log_spend', title: '+ Log spend' },
            { id: 'no_spends', title: 'No spends today', foreground: false },
          ],
        },
      ],
    });
  } catch {
    // ignore action registration errors
  }

  try {
    await LocalNotifications.addListener('localNotificationActionPerformed', async (event) => {
      const actionId = event?.actionId;
      if (actionId === 'no_spends') {
        setSkippedDate(getLocalDateStr());
        await onSkippedToday?.();
        return;
      }
      if (actionId === 'log_spend' || actionId === 'tap') {
        onOpenAddTransaction?.();
      }
    });
  } catch {
    // ignore listener errors
  }
}

export async function requestReminderPermission() {
  if (!isNativeAndroidRemindersSupported()) return false;
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch {
    return false;
  }
}

export async function hasReminderPermission() {
  if (!isNativeAndroidRemindersSupported()) return false;
  try {
    const status = await LocalNotifications.checkPermissions();
    return status.display === 'granted';
  } catch {
    return false;
  }
}

function getAllScheduledIds() {
  const ids = [];
  for (let i = 0; i < REMINDER_DAYS; i++) {
    ids.push({ id: REMINDER_BASE_ID + i });
  }
  return ids;
}

export async function syncDailyReminderSchedule({ accent = 'crimson', hasTodayTx = false } = {}) {
  if (!isNativeAndroidRemindersSupported()) return { scheduled: 0, skipped: true };

  try {
    await LocalNotifications.cancel({ notifications: getAllScheduledIds() });
  } catch {
    // ignore if nothing pending
  }

  const settings = loadReminderSettings();
  if (!settings.reminderEnabled) return { scheduled: 0 };

  const granted = await hasReminderPermission();
  if (!granted) return { scheduled: 0, denied: true };

  const [hour, minute] = String(settings.reminderTime || '21:30').split(':').map(Number);
  const now = new Date();
  const todayStr = getLocalDateStr(now);
  const todayTarget = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);

  const skipToday =
    todayTarget.getTime() <= now.getTime() ||
    (settings.reminderSmartSkip && hasTodayTx) ||
    getSkippedDate() === todayStr;

  const title = hour < 17 ? 'Daily check-in' : 'Evening check-in';
  const iconColor = getIconColorForTheme(accent);
  const notifications = [];

  for (let i = 0; i < REMINDER_DAYS; i++) {
    const offset = skipToday ? i + 1 : i;
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    notifications.push({
      id: REMINDER_BASE_ID + i,
      title,
      body: 'Anything to log before the day wraps?',
      schedule: { at, allowWhileIdle: true },
      channelId: REMINDER_CHANNEL_ID,
      actionTypeId: REMINDER_ACTION_TYPE_ID,
      smallIcon: 'ic_stat_yoriko',
      iconColor,
      extra: { action: 'open_add_transaction' },
    });
  }

  if (notifications.length > 0) {
    await LocalNotifications.schedule({ notifications });
  }
  return { scheduled: notifications.length, skipToday };
}

export async function sendTestReminderNotification({ accent = 'crimson' } = {}) {
  if (!isNativeAndroidRemindersSupported()) return { ok: false, reason: 'web' };
  const granted = await requestReminderPermission();
  if (!granted) return { ok: false, reason: 'denied' };

  const settings = loadReminderSettings();
  const [hour] = String(settings.reminderTime || '21:30').split(':').map(Number);
  const at = new Date(Date.now() + 3000);

  await LocalNotifications.schedule({
    notifications: [
      {
        id: TEST_NOTIFICATION_ID,
        title: hour < 17 ? 'Daily check-in (Test)' : 'Evening check-in (Test)',
        body: 'Anything to log before the day wraps?',
        schedule: { at, allowWhileIdle: true },
        channelId: REMINDER_CHANNEL_ID,
        actionTypeId: REMINDER_ACTION_TYPE_ID,
        smallIcon: 'ic_stat_yoriko',
        iconColor: getIconColorForTheme(accent),
        extra: { action: 'open_add_transaction' },
      },
    ],
  });
  return { ok: true };
}
