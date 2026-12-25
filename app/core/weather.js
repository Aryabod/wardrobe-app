export const SKIES = ['sun', 'cloud', 'rain', 'snow', 'storm', 'fog'];

const temperature = (value) => typeof value === 'number' && value > -60 && value < 60;

// Checks a looked-up forecast. Returns null when it has no usable temperatures.
export function cleanWeather(raw) {
  if (!temperature(raw?.minC) || !temperature(raw?.maxC)) return null;
  const sky = SKIES.includes(raw.sky) ? raw.sky : 'cloud';
  // "60%" counts as 60. Without a number, the sky says enough.
  const rain = Number.parseFloat(raw.rainChance);
  return {
    minC: Math.round(Math.min(raw.minC, raw.maxC)),
    maxC: Math.round(Math.max(raw.minC, raw.maxC)),
    rainChance: Number.isNaN(rain) ? (['rain', 'snow', 'storm'].includes(sky) ? 80 : 0) : Math.min(100, Math.max(0, rain)),
    sky,
    summary: String(raw.summary ?? '').slice(0, 120),
    source: /^https:\/\//.test(raw.source) ? raw.source : null,
  };
}

// The same day for someone who feels the cold more than most, or less with a number below zero.
export const asFelt = (weather, feelsCold = 0) => ({ ...weather, minC: weather.minC - feelsCold, maxC: weather.maxC - feelsCold });

// Used when there is no forecast, so outfits still make sense for the time of year.
export const TYPICAL = {
  winter: { minC: -2, maxC: 5, rainChance: 30, sky: 'cloud' },
  spring: { minC: 7, maxC: 16, rainChance: 30, sky: 'cloud' },
  summer: { minC: 17, maxC: 27, rainChance: 20, sky: 'sun' },
  autumn: { minC: 6, maxC: 14, rainChance: 40, sky: 'cloud' },
};
