import * as platform from './platform.js';
import { state, changeDaily, changeDiary, changeItem, changeSetting, cleanItems, hereItems, laundryItems, typedItems, wearItem, inBatches } from './store.js';
import { inLaundry, unwear, wear } from './core/laundry.js';
import { nextFeeling, questionFor } from './core/diary.js';
import { addDays, localDate, season } from './core/dates.js';
import { asFelt, cleanWeather, TYPICAL } from './core/weather.js';
import { isHot, needsLayer, rankItems, suitsDay } from './core/scoring.js';
import { STYLES } from './core/vocabulary.js';
import { shortlist, readOutfits, plainOutfit, currentOption, lookOf, rejectOption, outfitsWith, swapChoices, swapPiece } from './core/suggestions.js';
import { bannedPairs, completeOutfit, dropClashes, mainPieces, withoutRejected, suitable, suitableAround } from './core/outfits.js';
import { wardrobeGaps, runningLow } from './core/gaps.js';
import { verdict } from './core/buying.js';
import { cleanTags, text } from './core/tags.js';
import { readPieces, readVersions, similarItems } from './core/examples.js';
import { weatherPrompt, outfitPrompt, shoppingPrompt, buyPrompt, describePrompt, lookupPrompt, copyPrompt, mirrorPrompt, STYLE_NOTES_PROMPT } from './prompts.js';

const LOOKBOOK_PHOTOS = 6;
const NEW_PIECE = 'new';

// Set to today's date while tomorrow is shown, so it ends by itself at midnight.
let ahead = null;
export const isAhead = () => ahead === localDate();
export const lookAhead = (on) => { ahead = on ? localDate() : null; };
// The day that is shown.
const shownDay = () => (isAhead() ? addDays(localDate(), 1) : localDate());

// The saved forecast, or null when there is none for this day and city.
export const savedWeather = (date = shownDay()) => [state.daily.weather, state.daily.weatherTomorrow]
  .find((weather) => weather?.date === date && weather.city === state.settings.city) ?? null;
export const weatherNow = (date = shownDay()) => savedWeather(date) ?? { ...TYPICAL[season(date)], typical: true };
// Looked up the evening before.
export const isOldForecast = () => !isAhead() && Boolean(savedWeather()?.early);
// For picking clothes. On the page it is always the real forecast.
const feltWeather = (date) => asFelt(weatherNow(date), state.settings.feelsCold);

export async function lookUpWeather() {
  const { city } = state.settings;
  const date = shownDay();
  const early = date !== localDate();
  const weather = cleanWeather(await platform.searchJson(weatherPrompt(city, date)));
  if (!weather) throw new Error('No forecast was found. Check the city in Settings.');
  await changeDaily(early ? 'weatherTomorrow' : 'weather', () => ({ ...weather, city, date, early }));
}

// What was suggested on an earlier day, to ask later whether it was worn.
function lastSuggestion({ date, occasion, style, note, base, looks = {} } = {}) {
  const look = Object.entries(looks).filter(([key]) => key.startsWith(`${date}|${occasion}|${style}|`) && key.endsWith(`|${note ?? ''}|${base ?? ''}`)).at(-1)?.[1];
  const option = look && currentOption(look, typedItems());
  return option ? { date, occasion, style, ids: option.ids } : null;
}

// The choices for a day. The occasion and style carry over from the last day.
// What was picked the evening before is used in the morning.
export function todayPlan(date = shownDay(), stored = date === localDate() ? state.daily.today : state.daily.tomorrow) {
  const { occasions, styles } = state.settings;
  const kept = [stored, state.daily.tomorrow].find((plan) => plan?.date === date);
  const latest = kept ?? state.daily.today;
  return {
    looks: {},
    worn: {},
    ...kept,
    last: stored?.date === date ? stored.last ?? null : lastSuggestion(stored),
    date,
    occasion: Object.hasOwn(occasions, latest?.occasion ?? '') ? latest.occasion : Object.keys(occasions)[0],
    style: styles.includes(latest?.style) ? latest.style : styles[0],
  };
}

// An answer that comes after midnight is for a day that is over, so it is not saved.
const changePlan = async (edit, date = shownDay()) => {
  if (date >= localDate()) await changeDaily(date === localDate() ? 'today' : 'tomorrow', (stored) => edit(todayPlan(date, stored)));
};
// What was picked the evening before moves to today, before the next evening replaces it.
export const isNewDay = () => state.daily.tomorrow?.date === localDate() && state.daily.today?.date !== localDate();
export async function startDay() {
  const forecast = state.daily.weatherTomorrow;
  if (forecast?.date === localDate() && state.daily.weather?.date !== forecast.date) await changeDaily('weather', () => forecast);
  await changePlan((plan) => plan, localDate());
}
// Includes what the occasion and style mean and whose forecast is used, so another meaning or city gives a new outfit.
const lookKey = ({ date, occasion, style, note, base }) => [
  date, occasion, style, state.settings.occasions[occasion], STYLES[style]?.means, savedWeather(date)?.city ?? '', note ?? '', base ?? '',
].join('|');
const wornKey = ({ occasion, style }) => `${occasion}|${style}`;
const NO_LOOK = { options: [], rejected: [] };

// Tomorrow without what is dirty by then because it is today's outfit, also when that is not logged yet.
function cleanFor(plan) {
  const today = localDate();
  if (plan.date === today) return cleanItems();
  const now = todayPlan(today);
  const ids = wornFor(now) ? [] : optionFor(now)?.ids ?? [];
  return cleanItems().filter((item) => !ids.includes(item.id) || !inLaundry(wear(item, today), state.settings.limits));
}

export const lookFor = (plan) => plan.looks[lookKey(plan)] ?? NO_LOOK;
export const optionFor = (plan) => currentOption(lookFor(plan), cleanFor(plan), fitting(plan), feltWeather(plan.date));
export const choose = (choice) => changePlan((plan) => ({ ...plan, ...choice }));
// What was worn for the chosen occasion and style.
export const wornFor = (plan) => plan.worn?.[wornKey(plan)];

const saveLook = (plan, edit, key = lookKey(plan)) => changePlan((saved) => ({
  ...saved, looks: { ...saved.looks, [key]: edit(saved.looks[key] ?? NO_LOOK) },
}), plan.date);

const dayOf = ({ occasion, style, date }) => ({ weather: feltWeather(date), allowed: state.settings.occasions[occasion], style, today: date });

// Clean clothes, the best for the weather and occasion first.
const ranking = (plan) => rankItems(cleanFor(plan), dayOf(plan));
// The same without what does not suit the day, as long as something better is clean.
function fitting(plan, skip = []) {
  const ranked = ranking(plan).filter(({ id }) => id === plan.base || !skip.includes(id));
  const base = ranked.find((item) => item.id === plan.base);
  return base ? suitableAround(base, ranked, dayOf(plan)) : suitable(ranked, dayOf(plan));
}

// The piece the outfit is built around, and whether it suits the day.
export function baseOf(plan) {
  const item = cleanFor(plan).find(({ id }) => id === plan.base);
  return item && { item, suits: suitsDay(item, dayOf(plan)) };
}

// How many clothes suit the day, clean or not.
const suited = (plan) => hereItems().filter((item) => suitsDay(item, dayOf(plan))).length;
// Whether suitable clothes were added since the outfit was picked. False for a mix with a swapped piece, which stays.
export const hasNewClothes = (plan) => lookFor(plan).suited < suited(plan);

// Whether an outfit is only the closest there is. A mix put together by hand was wanted that way.
export const isClosest = (plan, option) => lookFor(plan).suited !== undefined
  && mainPieces(inOutfit(option)).some((item) => !suitsDay(item, dayOf(plan)));

// Saves new options for the current choices. If only the ranking could be used, the reason is saved with it.
export async function suggest() {
  const plan = todayPlan();
  // The choices, the settings and the day can all change before the answer is there.
  const key = lookKey(plan);
  const weather = feltWeather(plan.date);
  const levels = state.settings.occasions[plan.occasion];
  const { rejected, seen = [], options: [first] } = lookFor(plan);
  const count = suited(plan);
  // Shortened last, or rejected and unsuitable clothes could fill the whole list.
  const listWithout = (skip) => shortlist(withoutRejected(fitting(plan, skip), rejected, weather));
  let items = listWithout(dirtyIfWorn());
  let plain = plainOutfit(items, weather, seen);
  if (!plain) {
    items = listWithout([]);
    plain = plainOutfit(items, weather, seen);
  }
  if (!plain) return;

  const places = (ids) => ids.map((id) => items.findIndex((item) => item.id === id) + 1);
  // The looks that were turned down, as places in the list. Without this the same question gives the same answer.
  const turnedDown = seen.map((ids) => places(ids.split(','))).filter((all) => !all.includes(0));
  const never = bannedPairs(items).map((pair) => places(pair.map(({ id }) => id)));
  let options = [];
  try {
    const { styleNotes, feelsCold } = state.settings;
    options = readOutfits(await platform.askJson(
      outfitPrompt({
        items, weather: weatherNow(plan.date), layers: needsLayer(weather), feelsCold, levels, styleNotes, turnedDown, never,
        today: plan.date, occasion: plan.occasion, style: plan.style, note: plan.note, around: items[0].fixed,
      }),
      { cache: false },
    ), items, weather).filter(({ ids }) => !seen.includes(lookOf(items.filter((item) => ids.includes(item.id)))));
  } catch (e) {
    plain.issue = { code: e.code ?? null, message: e.message ?? null };
  }
  // Without an answer, outfits that did come with advice stay.
  const shown = optionFor(todayPlan(plan.date));
  const advised = shown && !shown.plain;
  await saveLook(plan, (look) => {
    const [now] = look.options;
    // Put together by hand in the meantime, so that is what he wants to see.
    if (now?.own && String(now.ids) !== String(first?.ids)) return look;
    return { ...look, options: options.length ? options : advised ? look.options : [plain], suited: count };
  }, key);
}

export async function reject(option) {
  const plan = todayPlan();
  const look = lookFor(plan);
  const day = [cleanFor(plan), fitting(plan), feltWeather(plan.date)];
  const next = rejectOption(look, option, ...day);
  if (next) return saveLook(plan, (saved) => ({ ...saved, ...next }));
  // The same main pieces have to come back. Another combination of them can still be waiting.
  const options = look.options.filter((other) => String(other.ids) !== String(option.ids));
  if (!currentOption({ ...look, options }, ...day)) throw new Error('Nothing else that is clean suits this day and style. Pick another style, or tap a piece to swap it.');
  return saveLook(plan, (saved) => ({ ...saved, options }));
}

// Two pieces that are never put together again. One of them remembers it for both.
export const banPair = (a, b) => changeItem(a, (item) => ({ ...item, never: [...new Set([...item.never ?? [], b])] }));
export async function allowPair([a, b]) {
  for (const [one, other] of [[a, b], [b, a]]) {
    if (one.never?.includes(other.id)) await changeItem(one.id, (item) => ({ ...item, never: item.never.filter((id) => id !== other.id) }));
  }
}

const inOutfit = ({ ids }) => typedItems().filter((item) => ids.includes(item.id));
// Two lists: what suits the day, and what fits the outfit but suits it less.
export function choicesFor(option, piece) {
  const plan = todayPlan();
  const ranked = ranking(plan);
  return [true, false].map((good) => swapChoices(
    inOutfit(option), piece, ranked.filter((item) => suitsDay(item, dayOf(plan)) === good),
  ));
}
export const swap = (option, piece, next, text) => saveLook(todayPlan(), (look) => swapPiece(look, option, piece, next, text));

// All clothes, what is most likely to be worn first.
export const likelyClothes = () => {
  const likely = ranking(todayPlan(localDate()));
  return [...likely, ...hereItems().filter((item) => !likely.some(({ id }) => id === item.id))];
};

// Puts an outfit that was not suggested on the page, such as one from the diary.
export async function showOutfit(option, choice = {}) {
  const { occasions, styles } = state.settings;
  const known = {
    ...(Object.hasOwn(occasions, choice.occasion ?? '') && { occasion: choice.occasion }),
    ...(styles.includes(choice.style) && { style: choice.style }),
  };
  const next = { ...todayPlan(), ...known };
  if (wornFor(next)) throw new Error('Today already has a worn outfit for this occasion and style. Tap Undo there first.');
  const missing = option.ids.length - cleanFor(next).filter(({ id }) => option.ids.includes(id)).length;
  if (missing) throw new Error(`Not everything is clean and here. Missing: ${missing}.`);
  await changePlan((saved) => {
    const plan = { ...saved, ...known, base: null };
    // Without the count of suitable clothes, new clothes do not replace it.
    const { suited: _, ...look } = lookFor(plan);
    return { ...plan, looks: { ...plan.looks, [lookKey(plan)]: { ...look, rejected: [], options: [{ ...option, own: true }, ...look.options] } } };
  });
}

// Other outfits worn today. They can share pieces with this one.
const alsoWorn = (plan) => Object.entries(plan.worn ?? {}).filter(([key]) => key !== wornKey(plan)).map(([, outfit]) => outfit);

// Remembers which pieces were worn together, in what weather.
function remember({ date, occasion, style }, { ids, title = '' }) {
  const weather = savedWeather(date);
  return changeDiary(date, (outfits) => ({
    ...outfits, [wornKey({ occasion, style })]: { occasion, style, ids, title, ...(weather && { minC: weather.minC, maxC: weather.maxC }) },
  }));
}

export async function wearOutfit(option) {
  const plan = todayPlan(localDate());
  const others = alsoWorn(plan);
  const before = Object.fromEntries(inOutfit(option).map(({ id, wears = 0, totalWears = 0, lastWorn = null, washedOn = null, creased = null }) => {
    // Already counted today, so what it was before that is what Undo needs.
    const counted = wears > 0 && lastWorn === localDate() && others.find((other) => other.before?.[id]);
    return [id, counted ? counted.before[id] : { wears, totalWears, lastWorn, washedOn, creased }];
  }));
  // Saved before the wears, so Undo also works when some of those fail.
  await changePlan((saved) => ({ ...saved, worn: { ...saved.worn, [wornKey(plan)]: { ...option, before } } }), plan.date);
  const [noted] = await Promise.allSettled([remember(plan, option)]);
  await saveWears(option.ids);
  if (noted.status === 'rejected') throw new Error('The wears are saved, but the outfit is not in your diary. Tap Undo and try again.');
}

// Logs what was worn yesterday. Trying again after a failure is safe.
export async function wearYesterday(ids, { occasion, style } = {}) {
  const date = addDays(localDate(), -1);
  if (await inBatches(ids, (id) => wearItem(id, date))) throw new Error('Not all wears were saved. Try again.');
  const plan = todayPlan(localDate());
  await remember({ date, occasion: occasion ?? plan.occasion, style: style ?? plan.style }, { ids });
}

// Logging twice on one day counts once, so trying again after a failure is safe.
export async function saveWears(ids) {
  if (await inBatches(ids, (id) => wearItem(id))) throw new Error('Not all wears were saved. Tap Save again.');
}
// Worn pieces that do not count as worn today, because saving them failed.
export const unsavedWears = (option) => inOutfit(option).filter((item) => item.lastWorn !== localDate()).map((item) => item.id);

export async function undoWear({ ids, before }) {
  const plan = todayPlan(localDate());
  if (!wornFor(plan)) throw new Error('This outfit was worn yesterday. Its wears can only be undone on the same day.');
  const key = wornKey(plan);
  const shared = alsoWorn(plan).flatMap((other) => other.ids);
  // A shared piece keeps its wear, unless it was worn earlier today anyway.
  const here = ids.filter((id) => before[id] && state.items.some((item) => item.id === id)
    && (!shared.includes(id) || before[id].lastWorn === localDate()));
  const failed = await inBatches(here, (id) => changeItem(id, (item) => unwear(item, before[id], localDate())));
  if (failed) throw new Error('Some items could not be saved. Tap again.');
  await forgetOutfit({ date: plan.date, key });
  await changePlan((saved) => {
    const { [key]: _, ...worn } = saved.worn;
    return { ...saved, worn };
  }, plan.date);
}

// Only out of the diary. The wears of the clothes stay.
export const forgetOutfit = ({ date, key }) => changeDiary(date, ({ [key]: _, ...rest }) => rest);

function openQuestion() {
  const plan = todayPlan(localDate());
  return plan.asked ? null : questionFor({ today: plan.date, last: plan.last, diary: state.diary, items: typedItems() });
}
export const question = () => (isAhead() ? null : openQuestion());
// What is not clean any more if yesterday's outfit was worn. Left out until that is answered, so "Yes" does not need another outfit.
function dirtyIfWorn() {
  const { kind, ids, date } = openQuestion() ?? {};
  if (kind !== 'wore' || !ids) return [];
  return cleanItems().filter((item) => ids.includes(item.id) && inLaundry(wear(item, date, localDate()), state.settings.limits)).map(({ id }) => id);
}
// Whether it was too cold, fine or too warm.
export async function saveFeeling({ date, key }, felt) {
  const next = nextFeeling(state.settings.feelsCold, felt, state.diary);
  const note = (answer) => changeDiary(date, (outfits) => ({ ...outfits, [key]: { ...outfits[key], felt: answer } }));
  await note(felt);
  if (next === state.settings.feelsCold) return;
  // Taken back when it did not work, so the question stays and can be answered again.
  await changeSetting('feelsCold', () => next).catch(async (e) => { await note(null); throw e; });
}

export async function describeLookbook() {
  const newest = [...state.lookbook].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).filter((look) => look.photo);
  if (!newest.length) return changeSetting('styleNotes', () => '');
  const images = await Promise.all(newest.slice(0, LOOKBOOK_PHOTOS).map((look) => platform.readPhoto(look.photo)));
  const notes = await platform.ask(STYLE_NOTES_PROMPT, { images, cache: false });
  return changeSetting('styleNotes', () => notes.trim().slice(0, 2000));
}

// A hot forecast counts as summer, also when it is winter at home.
const shopSeason = () => (isHot(weatherNow(localDate())) ? 'summer' : season(localDate()));
export const gapsNow = () => wardrobeGaps(typedItems(), state.settings.occasions, shopSeason());

export const lowNow = () => runningLow(cleanItems(), laundryItems(), state.settings.occasions, shopSeason());

export async function findIdeas(tier) {
  const { occasions, styleNotes, styles } = state.settings;
  const answer = await platform.askJson(shoppingPrompt({
    gaps: gapsNow().slice(0, 8), items: typedItems(), occasions, styleNotes, styles, tier, season: shopSeason(), weather: weatherNow(localDate()),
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
    // What it looks like with clothes he owns.
    outfits: outfitsWith({ ...tags, example: answer.picture, id: NEW_PIECE }, answer.outfits, items),
  };
}

const lines = (value) => [].concat(value ?? []).map((line) => text(line, 120)).filter(Boolean).slice(0, 4);

// The closest version of an outfit in a picture, from his own clothes. Nothing is saved.
export async function copyLook(file) {
  const items = hereItems();
  const answer = await platform.askJson(
    copyPrompt({ items }), { images: await platform.compressPhoto(file), modelTier: 'default', cache: false },
  );
  const picks = [...new Set([].concat(answer?.items ?? []).map((n) => items[Number(n) - 1]).filter(Boolean))];
  const missing = lines(answer?.missing);
  if (!picks.length && !missing.length) throw new Error('No outfit was recognised. Try a picture that shows the whole outfit.');
  // Many pictures only show the upper half. The rest then comes from his own clothes.
  const outfit = picks.length && answer.possible !== false ? completeOutfit(picks, [], {}) ?? completeOutfit(picks, likelyClothes(), {}) : null;
  return { outfit, different: lines(answer.different), missing };
}

// One look in the mirror before going out. Nothing is saved.
export async function checkMirror(file, option) {
  const plan = todayPlan(localDate());
  const answer = await platform.askJson(mirrorPrompt({
    worn: inOutfit(option), others: cleanItems().filter(({ id }) => !option.ids.includes(id)), occasion: plan.occasion, style: plan.style, note: plan.note,
  }), { images: await platform.compressPhoto(file), modelTier: 'default', cache: false });
  const change = text(answer?.change, 200);
  if (answer?.seen !== true) throw new Error('No outfit was recognised. Take the photo in a mirror, from head to feet.');
  return { good: !change, text: change || text(answer.good, 200) };
}
