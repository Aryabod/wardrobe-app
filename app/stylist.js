import * as platform from './platform.js';
import { state, changeDaily, changeItem, changeSetting, cleanItems, laundryItems, typedItems, wearItem, inBatches } from './store.js';
import { unwear } from './core/laundry.js';
import { localDate, season } from './core/dates.js';
import { cleanWeather, TYPICAL } from './core/weather.js';
import { isHot, rankItems, suitsDay } from './core/scoring.js';
import { STYLES } from './core/vocabulary.js';
import { shortlist, readOutfits, plainOutfit, currentOption, lookOf, rejectOption, swapChoices, swapPiece } from './core/suggestions.js';
import { dropClashes, mainPieces, withoutRejected, suitable } from './core/outfits.js';
import { wardrobeGaps, runningLow } from './core/gaps.js';
import { verdict } from './core/buying.js';
import { cleanTags, text } from './core/tags.js';
import { readPieces, readVersions, similarItems } from './core/examples.js';
import { weatherPrompt, outfitPrompt, shoppingPrompt, buyPrompt, describePrompt, lookupPrompt, STYLE_NOTES_PROMPT } from './prompts.js';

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
// Includes what the occasion and style mean and whose forecast is used, so another meaning or city gives a new outfit.
const lookKey = ({ date, occasion, style }) => [date, occasion, style, state.settings.occasions[occasion], STYLES[style]?.means, savedWeather()?.city ?? ''].join('|');
const wornKey = ({ occasion, style }) => `${occasion}|${style}`;
const NO_LOOK = { options: [], rejected: [] };

export const lookFor = (plan) => plan.looks[lookKey(plan)] ?? NO_LOOK;
export const optionFor = (plan) => currentOption(lookFor(plan), cleanItems(), fitting(plan), weatherNow());
export const choose = (choice) => changeToday((plan) => ({ ...plan, ...choice }));
// What was worn today for the chosen occasion and style.
export const wornFor = (plan) => plan.worn?.[wornKey(plan)];

const saveLook = (key, edit) => changeToday((plan) => ({
  ...plan, looks: { ...plan.looks, [key]: edit(plan.looks[key] ?? NO_LOOK) },
}));

const dayOf = ({ occasion, style, date }) => ({ weather: weatherNow(), allowed: state.settings.occasions[occasion], style, today: date });

// Clean clothes, the best for today's weather and occasion first.
const ranking = (plan) => rankItems(cleanItems(), dayOf(plan));
// The same without what does not suit the day, as long as something better is clean.
const fitting = (plan) => suitable(ranking(plan), dayOf(plan));

// How many clothes suit the day, clean or not.
const suited = (plan) => typedItems().filter((item) => suitsDay(item, dayOf(plan))).length;
// Whether suitable clothes were added since the outfit was picked. False for a mix with a swapped piece, which stays.
export const hasNewClothes = (plan) => lookFor(plan).suited < suited(plan);

// Whether an outfit is only the closest there is. A mix put together by hand was wanted that way.
export const isClosest = (plan, option) => lookFor(plan).suited !== undefined
  && mainPieces(inOutfit(option)).some((item) => !suitsDay(item, dayOf(plan)));

// Saves new options for the current choices. If only the ranking could be used, the reason is saved with it.
export async function suggest() {
  const plan = todayPlan();
  // Settings can change before the answer is there.
  const key = lookKey(plan);
  const weather = weatherNow();
  const levels = state.settings.occasions[plan.occasion];
  const { rejected, seen = [] } = lookFor(plan);
  const count = suited(plan);
  // Shortened last, or rejected and unsuitable clothes could fill the whole list.
  const items = shortlist(withoutRejected(fitting(plan), rejected, weather));
  const plain = plainOutfit(items, weather, seen);
  if (!plain) return;

  // The looks that were turned down, as places in the list. Without this the same question gives the same answer.
  const turnedDown = seen.map((ids) => ids.split(',').map((id) => items.findIndex((item) => item.id === id) + 1)).filter((places) => !places.includes(0));
  let options = [];
  try {
    const { styleNotes } = state.settings;
    options = readOutfits(await platform.askJson(
      outfitPrompt({ items, weather, levels, styleNotes, turnedDown, today: plan.date, occasion: plan.occasion, style: plan.style }),
      { cache: false },
    ), items, weather).filter(({ ids }) => !seen.includes(lookOf(items.filter((item) => ids.includes(item.id)))));
  } catch (e) {
    plain.issue = { code: e.code ?? null, message: e.message ?? null };
  }
  // Without an answer, outfits that did come with advice stay.
  const shown = optionFor(plan);
  const advised = shown && !shown.plain;
  await saveLook(key, (look) => ({ ...look, options: options.length ? options : advised ? look.options : [plain], suited: count }));
}

export async function reject(option) {
  const plan = todayPlan();
  const look = lookFor(plan);
  const day = [cleanItems(), fitting(plan), weatherNow()];
  const next = rejectOption(look, option, ...day);
  if (next) return saveLook(lookKey(plan), (saved) => ({ ...saved, ...next }));
  // The same main pieces have to come back. Another combination of them can still be waiting.
  const options = look.options.filter((other) => String(other.ids) !== String(option.ids));
  if (!currentOption({ ...look, options }, ...day)) throw new Error('Nothing else that is clean suits today and this style. Pick another style, or tap a piece to swap it.');
  return saveLook(lookKey(plan), (saved) => ({ ...saved, options }));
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
  if (!wornFor(todayPlan())) throw new Error('This outfit was worn yesterday. Its wears can only be undone on the same day.');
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

export const lowNow = () => runningLow(cleanItems(), laundryItems(), state.settings.occasions, shopSeason());

export async function findIdeas(tier) {
  const { occasions, styleNotes, styles } = state.settings;
  const answer = await platform.askJson(shoppingPrompt({
    gaps: gapsNow().slice(0, 8), items: typedItems(), occasions, styleNotes, styles, tier, season: shopSeason(), weather: weatherNow(),
  }), { cache: false });
  const ideas = (Array.isArray(answer?.ideas) ? answer.ideas : [])
    .filter((idea) => text(idea?.piece, 80) && Number(idea.price) >= 1 && Number(idea.price) <= tier.max)
    .map((idea) => ({
      piece: text(idea.piece, 80),
      why: text(idea.why, 200),
      goesWith: text(idea.goesWith, 120),
      newOutfits: Math.min(99, Math.max(0, Math.round(Number(idea.newOutfits)) || 0)),
      price: Math.round(Number(idea.price)),
    }));
  if (!ideas.length) throw new Error('No ideas within this budget. Try again or pick another tier.');
  await changeDaily('shopping', (saved) => ({ ...saved, [tier.name]: { ideas, season: season(localDate()) } }));
}
// The saved ideas for a budget, or null when they are from another season.
export function savedIdeas(tier) {
  const saved = state.daily.shopping?.[tier.name];
  // The budget can be lower by now.
  return saved?.season === season(localDate()) ? saved.ideas.filter(({ price }) => price <= tier.max) : null;
}

// Splits a description into pieces of clothing. Nothing is saved.
// shortcut: one question for the whole list, split it when long lists come back cut off.
export async function readDescription(text) {
  const answer = await platform.askJson(describePrompt(text), { modelTier: 'default', cache: false });
  const found = readPieces(answer, typedItems());
  if (!found.pieces.length) {
    throw new Error(found.skipped.length ? `These cannot be added here: ${found.skipped.join(', ')}.` : 'No clothes were found in this text. Try "black puffer jacket".');
  }
  return found;
}

// The versions of a named piece, such as a jersey of a few seasons, as they look on the web.
export async function findVersions(name) {
  const versions = readVersions(await platform.searchJson(lookupPrompt(name)));
  if (!versions.length) throw new Error('Nothing was found. Try a fuller name, with the season or the model.');
  return versions;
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
  const goesWith = [...new Set([].concat(answer.goesWith ?? []).map(Number))].map((n) => items[n - 1])
    // What it can really be worn with.
    .filter((item) => item && dropClashes([tags, item]).length === 2);
  return {
    tags,
    similar,
    goesWith,
    ...verdict(similar.length, goesWith.length, Boolean(tags.colour)),
    why: text(answer.why, 240),
    picture: blob,
  };
}
