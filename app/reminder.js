import { calendar } from './platform.js';
import { state, changeDaily, typedItems } from './store.js';
import { addDays, localDate, nextSaturday } from './core/dates.js';
import { ironingList } from './core/ironing.js';
import { itemName } from './core/vocabulary.js';

const TITLE = 'Ironing';
// Lets the app find its own event again, for example from another device.
const MARK = 'Kept up to date by the Wardrobe app';

export const toIron = () => ironingList(typedItems(), localDate(), state.settings.limits);

// What the calendar should say now.
function wanted() {
  const names = toIron().map(itemName).sort();
  const date = nextSaturday(localDate());
  return { date, names, signature: `${date}: ${names.join(', ')}` };
}

export const wantedText = () => wanted().signature;

// The saved reminder when it still matches the list.
export const reminderIsCurrent = () => {
  const saved = state.daily.reminder;
  const { names, signature } = wanted();
  return saved?.signature === signature || (!names.length && saved?.date !== nextSaturday(localDate()));
};

// Its own events for this Saturday, also one that was moved by hand to another day that is still to come.
// The date is in the text, so last week's event is never taken for this one. Events from before that have none.
async function findEvents(date) {
  const { events = [] } = await calendar('list_events', {
    startTime: `${localDate()}T00:00:00`, endTime: `${addDays(date, 6)}T23:59:00`, fullText: 'Wardrobe app',
  }) ?? {};
  const marks = [`${MARK}.`, `${MARK} for ${date}.`];
  return events.filter((event) => event.summary === TITLE && marks.some((mark) => event.description?.includes(mark))).map((event) => event.id);
}

// Creates, updates or removes the event so it matches the ironing list.
export async function syncReminder() {
  const { date, names, signature } = wanted();
  // Two devices can each have made one. The first is kept.
  const [eventId, ...extra] = await findEvents(date);
  if (names.length) {
    const details = {
      summary: TITLE,
      description: `${names.map((name) => `• ${name}`).join('\n')}\n\n${MARK} for ${date}.`,
    };
    if (eventId) {
      await calendar('update_event', { eventId, ...details });
    } else {
      // Saved first, so the event is still removed later when saving it below fails.
      await changeDaily('reminder', () => ({ date }));
      await calendar('create_event', {
        ...details,
        startTime: `${date}T09:00:00`,
        endTime: `${date}T09:30:00`,
        availability: 'AVAILABILITY_FREE',
        overrideReminders: [{ method: 'popup', minutes: 0 }],
      });
    }
  } else if (eventId) extra.push(eventId);
  for (const id of extra) await calendar('delete_event', { eventId: id });
  await changeDaily('reminder', () => ({ date, signature }));
}
