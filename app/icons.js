const cloud = 'M7 17h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 3.8 3.8 0 0 0 7 17Z';
const highCloud = 'M7 14h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 6.6 3.8 3.8 0 0 0 7 14Z';

const PATHS = {
  today: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3ZM19 16v4M17 18h4',
  items: 'M10 6.2a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6M12 9.5l8.2 5.7a1.5 1.5 0 0 1-.9 2.8H4.7a1.5 1.5 0 0 1-.9-2.8L12 9.5Z',
  care: 'M7 3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM12 9.5a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6ZM7.5 6.5h.01M10.5 6.5h.01',
  shop: 'M6 8h12l1 10.5a2 2 0 0 1-2 2.2H7a2 2 0 0 1-2-2.2L6 8ZM9 10.5V7a3 3 0 0 1 6 0v3.5',
  settings: 'M4 8h7M17 8h3M4 16h3M13 16h7M14 5.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6ZM10 13.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  again: 'M4 11a8 8 0 0 1 14-4.5L20 8.5M20 4v4.5h-4.5M20 13a8 8 0 0 1-14 4.5L4 15.5M4 20v-4.5h4.5',
  calendar: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM4 10h16M8 3v4M16 3v4',
  drop: 'M12 3.5s6 6.5 6 10.5a6 6 0 0 1-12 0c0-4 6-10.5 6-10.5Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  cloud,
  rain: `${highCloud}M8 17.5l-1 3M12.5 17.5l-1 3M17 17.5l-1 3`,
  snow: `${highCloud}M8 18h.01M12 18h.01M16 18h.01M10 21h.01M14 21h.01`,
  storm: `${highCloud}M13 12.5l-3 4.5h4l-2.5 4.5`,
  fog: `${highCloud}M5 17.5h14M8 20.5h8`,
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
