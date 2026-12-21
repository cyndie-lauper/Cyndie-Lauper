import * as simpleIcons from 'simple-icons';

/** Brand-style marks on a 24x24 grid for logos simple-icons does not ship. */
const ICONS = {
  aws: {
    fill: 'M18.7 10.2C18.1 7.15 15.45 4.9 12.3 4.9c-2.5 0-4.7 1.4-5.8 3.5C4.05 8.7 2.1 10.85 2.1 13.5c0 2.85 2.3 5.15 5.15 5.15h11.1c2.4 0 4.35-1.95 4.35-4.35 0-2.25-1.7-4.1-3.99-4.1z',
    stroke: 'M6.4 20.7c1.85 1.2 4.05 1.85 6.35 1.85s4.5-.65 6.35-1.85',
  },
  linkedin: {
    fillRule: 'evenodd',
    fill: 'M4.4 3.2h15.2A1.2 1.2 0 0 1 20.8 4.4v15.2a1.2 1.2 0 0 1-1.2 1.2H4.4a1.2 1.2 0 0 1-1.2-1.2V4.4A1.2 1.2 0 0 1 4.4 3.2zM8.15 10.05H5.7V18.2h2.45V10.05zM6.93 6.15a1.42 1.42 0 1 0 0 2.84 1.42 1.42 0 0 0 0-2.84zM18.3 18.2h-2.44v-4.05c0-1.16-.42-1.95-1.46-1.95-.8 0-1.27.54-1.48 1.06-.08.18-.1.44-.1.7V18.2H10.4v-8.15h2.42v1.16c.32-.5 1.2-1.32 2.9-1.32 2.12 0 3.58 1.38 3.58 4.36V18.2z',
  },
  mail: {
    stroke: 'M3.5 5.5h17v13h-17z M3.5 6l8.5 7 8.5-7',
  },
};

/**
 * SVG markup for a logo at (x, y) with the given pixel size, coloured `color`.
 * Uses the simple-icons export named `icon` when it exists, otherwise the fallback mark.
 */
export function logo({ icon, fallback }, x, y, size, color, cls) {
  const s = size / 24;
  const c = cls ? ` class="${cls}"` : '';
  const si = icon && simpleIcons[icon];
  if (si) return `<g${c}><path transform="translate(${x} ${y}) scale(${s})" d="${si.path}" fill="${color}"/></g>`;
  if (fallback === 'aws') {
    return (
      `<g${c}>` +
      `<circle cx="${x + 8.2 * s}" cy="${y + 12.4 * s}" r="${4.1 * s}" fill="${color}"/>` +
      `<circle cx="${x + 12.2 * s}" cy="${y + 9.4 * s}" r="${5.1 * s}" fill="${color}"/>` +
      `<circle cx="${x + 16.6 * s}" cy="${y + 12.6 * s}" r="${3.8 * s}" fill="${color}"/>` +
      `<rect x="${x + 6.4 * s}" y="${y + 12.2 * s}" width="${12.2 * s}" height="${5.2 * s}" rx="${2.2 * s}" fill="${color}"/>` +
      `<path transform="translate(${x} ${y}) scale(${s})" d="M6.6 20.4c1.8 1.15 3.95 1.75 6.2 1.75s4.4-.6 6.2-1.75" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/>` +
      `</g>`
    );
  }
  const mark = ICONS[fallback] ?? ICONS.mail;
  const t = `transform="translate(${x} ${y}) scale(${s})"`;
  const parts = [];
  if (mark.fill) parts.push(`<path ${t} d="${mark.fill}" fill="${color}"${mark.fillRule ? ` fill-rule="${mark.fillRule}"` : ''}/>`);
  if (mark.stroke) {
    parts.push(
      `<path ${t} d="${mark.stroke}" fill="none" stroke="${color}" stroke-width="${mark.fill ? 1.7 : 1.6}" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }
  return `<g${c}>${parts.join('')}</g>`;
}
