import { calendar } from './platform.js';
import { state, changeDaily, typedItems } from './store.js';
import { localDate, nextSaturday } from './core/dates.js';
import { ironingList } from './core/ironing.js';
import { typeName } from './core/vocabulary.js';

const TITLE = 'Ironing';
// Lets the app find its own event again, for example from another device.
const MARK = 'Kept up to date by the Wardrobe app.';

export const toIron = () => ironingList(typedItems(), localDate(), state.settings.limits);

export const itemLine = (item) => [item.colour, typeName(item.type)].filter(Boolean).join(' ');

// What the calendar should say now.
function wanted() {
  const names = toIron().map(itemLine).sort();
  const date = nextSaturday(localDate());
  return { date, names, signature: `${date}: ${names.join(', ')}` };
}

// The saved reminder when it still matches the list.
export const reminderIsCurrent = () => {
  const saved = state.daily.reminder;
  const { names, signature } = wanted();
  return saved?.signature === signature || (!names.length && saved?.date !== nextSaturday(localDate()));
};

async function findEvent(date) {
  const { events = [] } = await calendar('list_events', {
    startTime: `${date}T00:00:00`, endTime: `${date}T23:59:00`, fullText: 'Wardrobe app',
  }) ?? {};
  return events.find((event) => event.summary === TITLE && event.description?.includes(MARK))?.id;
}

// Creates, updates or removes the event so it matches the ironing list.
export async function syncReminder() {
  const { date, names, signature } = wanted();
  let eventId = await findEvent(date);
  if (names.length) {
    const details = {
      summary: TITLE,
      description: `${names.map((name) => `• ${name}`).join('\n')}\n\n${MARK}`,
    };
    if (eventId) {
      await calendar('update_event', { eventId, ...details });
    } else {
      const created = await calendar('create_event', {
        ...details,
        startTime: `${date}T09:00:00`,
        endTime: `${date}T09:30:00`,
        availability: 'AVAILABILITY_FREE',
        overrideReminders: [{ method: 'popup', minutes: 0 }],
      });
      eventId = created?.id;
    }
  } else if (eventId) {
    await calendar('delete_event', { eventId });
  }
  await changeDaily('reminder', () => ({ date, signature }));
}
