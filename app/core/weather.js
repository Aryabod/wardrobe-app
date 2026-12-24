export const SKIES = ['sun', 'cloud', 'rain', 'snow', 'storm', 'fog'];

const temperature = (value) => typeof value === 'number' && value > -60 && value < 60;

// Checks a looked-up forecast. Returns null when it has no usable temperatures.
export function cleanWeather(raw) {
  if (!temperature(raw?.minC) || !temperature(raw?.maxC)) return null;
  return {
    minC: Math.round(Math.min(raw.minC, raw.maxC)),
    maxC: Math.round(Math.max(raw.minC, raw.maxC)),
    rainChance: Math.min(100, Math.max(0, Number(raw.rainChance) || 0)),
    sky: SKIES.includes(raw.sky) ? raw.sky : 'cloud',
    summary: String(raw.summary ?? '').slice(0, 120),
    source: /^https:\/\//.test(raw.source) ? raw.source : null,
  };
}

// Used when there is no forecast, so outfits still make sense for the time of year.
export const TYPICAL = {
  winter: { minC: -2, maxC: 5, rainChance: 30, sky: 'cloud' },
  spring: { minC: 7, maxC: 16, rainChance: 30, sky: 'cloud' },
  summer: { minC: 17, maxC: 27, rainChance: 20, sky: 'sun' },
  autumn: { minC: 6, maxC: 14, rainChance: 40, sky: 'cloud' },
};
