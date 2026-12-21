import * as simpleIcons from 'simple-icons';

/** Line icons on a 24x24 grid for logos simple-icons does not ship. */
const LINE_ICONS = {
  cloud: 'M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.5 4.5 0 0 0 7 18z M8 21.5c2.6 1.3 5.4 1.3 8 0 M14.5 20.6l1.6.9-.4 1.7',
  linkedin: 'M4 3.5h16a.5.5 0 0 1 .5.5v16a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z M7.5 10.5v6.5 M7.5 7v.5 M11 17v-6.5 M11 13.5c0-2 1.2-3 2.8-3s2.7 1 2.7 3V17',
  mail: 'M3.5 5.5h17v13h-17z M3.5 6l8.5 7 8.5-7',
};

/**
 * SVG markup for a logo at (x, y) with the given pixel size, coloured `color`.
 * Uses the simple-icons export named `icon` when it exists, otherwise the line icon `fallback`.
 */
export function logo({ icon, fallback }, x, y, size, color, cls) {
  const s = size / 24;
  const c = cls ? ` class="${cls}"` : '';
  const si = icon && simpleIcons[icon];
  if (si) return `<g${c}><path transform="translate(${x} ${y}) scale(${s})" d="${si.path}" fill="${color}"/></g>`;
  const d = LINE_ICONS[fallback] ?? LINE_ICONS.cloud;
  return `<g${c}><path transform="translate(${x} ${y}) scale(${s})" d="${d}" fill="none" stroke="${color}" stroke-width="${1.6}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
