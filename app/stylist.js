import * as platform from './platform.js';
import { state, changeDaily, changeItem, changeSetting, cleanItems, laundryItems, typedItems, wearItem, inBatches } from './store.js';
import { unwear } from './core/laundry.js';
import { localDate, season } from './core/dates.js';
import { cleanWeather, TYPICAL } from './core/weather.js';
import { isHot, rankItems, suitsDay } from './core/scoring.js';
import { shortlist, readOutfits, plainOutfit, currentOption, rejectOption, swapChoices, swapPiece } from './core/suggestions.js';
import { withoutRejected, suitable } from './core/outfits.js';
import { wardrobeGaps, runningLow } from './core/gaps.js';
import { verdict } from './core/buying.js';
import { cleanTags, text } from './core/tags.js';
import { readPieces, similarItems } from './core/examples.js';
import { cutOut } from './cutout.js';
import { weatherPrompt, outfitPrompt, shoppingPrompt, buyPrompt, describePrompt, STYLE_NOTES_PROMPT } from './prompts.js';

const LOOKBOOK_PHOTOS = 6;

// The saved forecast, or null when it is for another day or city.
export function savedWeather() {
  const { weather } = state.daily;
  return weather?.date === localDate() && weather.city === state.settings.city ? weather : null;
}
export const weatherNow = () => savedWeather() ?? { ...TYPICAL[season(localDate())], typical: true };

export async function lookUpWeather() {
  const { city } = state.settings;
  const date = localDate();
  const weather = cleanWeather(await platform.searchJson(weatherPrompt(city, date)));
  if (!weather) throw new Error('No forecast was found. Check the city in Settings.');
  await changeDaily('weather', () => ({ ...weather, city, date }));
}

// Today's choices. The occasion and style carry over from the last day.
export function todayPlan(saved = state.daily.today) {
  const { occasions, styles } = state.settings;
  const date = localDate();
  const kept = saved?.date === date ? saved : { looks: {}, worn: {} };
  return {
    ...kept,
    date,
    occasion: Object.hasOwn(occasions, saved?.occasion ?? '') ? saved.occasion : Object.keys(occasions)[0],
    style: styles.includes(saved?.style) ? saved.style : styles[0],
  };
}

const changeToday = (edit) => changeDaily('today', (saved) => edit(todayPlan(saved)));
// Includes what the occasion means and whose forecast is used, so another meaning or city gives a new outfit.
const lookKey = ({ occasion, style }) => [occasion, style, state.settings.occasions[occasion], savedWeather()?.city ?? ''].join('|');
const wornKey = ({ occasion, style }) => `${occasion}|${style}`;
const NO_LOOK = { options: [], rejected: [] };

export const lookFor = (plan) => plan.looks[lookKey(plan)] ?? NO_LOOK;
export const optionFor = (plan) => currentOption(lookFor(plan), cleanItems());
export const choose = (choice) => changeToday((plan) => ({ ...plan, ...choice }));
// What was worn today for the chosen occasion and style.
export const wornFor = (plan) => plan.worn?.[wornKey(plan)];

const saveLook = (key, edit) => changeToday((plan) => ({
  ...plan, looks: { ...plan.looks, [key]: edit(plan.looks[key] ?? NO_LOOK) },
}));

const dayOf = ({ occasion, date }) => ({ weather: weatherNow(), allowed: state.settings.occasions[occasion], today: date });

// Clean clothes, the best for today's weather and occasion first.
const ranking = (plan) => rankItems(cleanItems(), dayOf(plan));

// How many clothes suit the day, clean or not.
const suited = (plan) => typedItems().filter((item) => suitsDay(item, dayOf(plan))).length;
// Whether suitable clothes were added since the outfit was picked. False for a mix with a swapped piece, which stays.
export const hasNewClothes = (plan) => lookFor(plan).suited < suited(plan);

// Saves new options for the current choices. Resolves to the problem if only the ranking could be used.
export async function suggest() {
  const plan = todayPlan();
  const weather = weatherNow();
  const levels = state.settings.occasions[plan.occasion];
  const { rejected } = lookFor(plan);
  const count = suited(plan);
  // Rejected clothes go first, or they could fill the whole shortlist.
  const items = suitable(shortlist(withoutRejected(ranking(plan), rejected)), levels);
  const plain = plainOutfit(items, weather);
  if (!plain) return null;

  let options = [];
  let issue = null;
  try {
    const { styleNotes } = state.settings;
    options = readOutfits(await platform.askJson(
      outfitPrompt({ items, weather, levels, styleNotes, today: plan.date, occasion: plan.occasion, style: plan.style }),
      { cache: false },
    ), items, weather);
  } catch (e) {
    issue = e;
  }
  // Saved with its reason, so the note about it fits this outfit.
  if (issue) plain.issue = { code: issue.code ?? null, message: issue.message ?? null };
  await saveLook(lookKey(plan), (look) => ({ ...look, options: options.length ? options : [plain], suited: count }));
  return issue;
}

export async function reject(option) {
  const plan = todayPlan();
  const rejected = rejectOption(lookFor(plan), option, cleanItems());
  if (!rejected) throw new Error('No other outfit is possible with your clean clothes.');
  await saveLook(lookKey(plan), (look) => ({ ...look, rejected }));
}

const inOutfit = ({ ids }) => typedItems().filter((item) => ids.includes(item.id));
// Two lists: what suits today, and what fits the outfit but suits today less.
export function choicesFor(option, piece) {
  const plan = todayPlan();
  const ranked = ranking(plan);
  return [true, false].map((good) => swapChoices(
    inOutfit(option), piece, ranked.filter((item) => suitsDay(item, dayOf(plan)) === good),
  ));
}
export const swap = (option, piece, next, text) => saveLook(lookKey(todayPlan()), (look) => swapPiece(look, option, piece, next, text));

// Other outfits worn today. They can share pieces with this one.
const alsoWorn = (plan) => Object.entries(plan.worn ?? {}).filter(([key]) => key !== wornKey(plan)).map(([, outfit]) => outfit);

export async function wearOutfit(option) {
  const others = alsoWorn(todayPlan());
  const before = Object.fromEntries(inOutfit(option).map(({ id, wears = 0, totalWears = 0, lastWorn = null, washedOn = null }) => {
    // Already counted today, so what it was before that is what Undo needs.
    const counted = wears > 0 && lastWorn === localDate() && others.find((other) => other.before?.[id]);
    return [id, counted ? counted.before[id] : { wears, totalWears, lastWorn, washedOn }];
  }));
  const key = wornKey(todayPlan());
  // Saved before the wears, so Undo also works when some of those fail.
  await changeToday((plan) => ({ ...plan, worn: { ...plan.worn, [key]: { ...option, before } } }));
  await saveWears(option.ids);
}

// Logging twice on one day counts once, so trying again after a failure is safe.
export async function saveWears(ids) {
  if (await inBatches(ids, wearItem)) throw new Error('Not all wears were saved. Tap Save again.');
}
// Worn pieces that do not count as worn today, because saving them failed.
export const unsavedWears = (option) => inOutfit(option).filter((item) => item.lastWorn !== localDate()).map((item) => item.id);

export async function undoWear({ ids, before }) {
  const key = wornKey(todayPlan());
  const shared = alsoWorn(todayPlan()).flatMap((other) => other.ids);
  // A shared piece keeps its wear, unless it was worn earlier today anyway.
  const here = ids.filter((id) => before[id] && state.items.some((item) => item.id === id)
    && (!shared.includes(id) || before[id].lastWorn === localDate()));
  const failed = await inBatches(here, (id) => changeItem(id, (item) => unwear(item, before[id], localDate())));
  if (failed) throw new Error('Some items could not be saved. Tap again.');
  await changeToday((plan) => {
    const { [key]: _, ...worn } = plan.worn;
    return { ...plan, worn };
  });
}

export async function describeLookbook() {
  const newest = [...state.lookbook].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).filter((look) => look.photo);
  if (!newest.length) return changeSetting('styleNotes', () => '');
  const images = await Promise.all(newest.slice(0, LOOKBOOK_PHOTOS).map((look) => platform.readPhoto(look.photo)));
  const notes = await platform.ask(STYLE_NOTES_PROMPT, { images, cache: false });
  return changeSetting('styleNotes', () => notes.trim().slice(0, 2000));
}

// A hot forecast counts as summer, also when it is winter at home.
const shopSeason = () => (isHot(weatherNow()) ? 'summer' : season(localDate()));
export const gapsNow = () => wardrobeGaps(typedItems(), state.settings.occasions, shopSeason());

export const lowNow = () => runningLow(cleanItems(), laundryItems(), state.settings.occasions, season(localDate()));

export async function findIdeas(tier) {
  const { occasions, styleNotes, styles } = state.settings;
  const answer = await platform.askJson(shoppingPrompt({
    gaps: gapsNow().slice(0, 8), items: typedItems(), occasions, styleNotes, styles, tier, season: shopSeason(), weather: weatherNow(),
  }), { cache: false });
  const ideas = (Array.isArray(answer?.ideas) ? answer.ideas : [])
    .filter((idea) => idea?.piece && Number(idea.price) > 0 && Number(idea.price) <= tier.max)
    .map((idea) => ({
      piece: String(idea.piece).slice(0, 80),
      why: String(idea.why ?? '').slice(0, 200),
      goesWith: String(idea.goesWith ?? '').slice(0, 120),
      newOutfits: Math.min(99, Math.max(0, Math.round(Number(idea.newOutfits)) || 0)),
      price: Math.round(Number(idea.price)),
    }));
  if (!ideas.length) throw new Error('No ideas within this budget. Try again or pick another tier.');
  await changeDaily('shopping', (saved) => ({ ...saved, [tier.name]: { ideas, date: localDate() } }));
}

// Splits a description into pieces of clothing. Nothing is saved.
// shortcut: one question for the whole list, split it when long lists come back cut off.
export async function readDescription(text) {
  const answer = await platform.askJson(describePrompt(text), { modelTier: 'default', cache: false });
  const found = readPieces(answer, typedItems());
  if (!found.pieces.length) throw new Error('No clothes were found in this text. Try "black puffer jacket".');
  return found;
}

// Looks at a photo from a shop. Nothing is saved.
export async function checkPiece(file) {
  const blob = await platform.compressPhoto(file);
  const items = typedItems();
  const answer = await platform.askJson(
    buyPrompt({ items, styleNotes: state.settings.styleNotes }), { images: blob, modelTier: 'default', cache: false },
  );
  const tags = cleanTags(answer);
  if (!tags.type) throw new Error('No piece of clothing was recognised. Try another photo.');
  const similar = similarItems({ ...tags, example: answer.picture }, items);
  const goesWith = [...new Set([].concat(answer.goesWith ?? []).map(Number))].map((n) => items[n - 1]).filter(Boolean);
  return {
    tags,
    similar,
    goesWith,
    ...verdict(similar.length, goesWith.length),
    why: text(answer.why, 240),
    picture: await cutOut(blob).catch(() => null) ?? blob,
  };
}
