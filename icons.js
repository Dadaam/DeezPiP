/**
 * icons.js — DeezPiP v4 SVG icon library
 */
function _svg(inner, o = {}) {
  const sz = o.size || 18;
  const f = o.fill || "none";
  const s = o.stroke !== false ? 'stroke="currentColor"' : '';
  const sw = o.sw ? `stroke-width="${o.sw}"` : (s ? 'stroke-width="1.8"' : '');
  const lc = s ? 'stroke-linecap="round" stroke-linejoin="round"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="${f}" ${s} ${sw} ${lc}>${inner}</svg>`;
}

const Icons = {
  skipBack:    () => _svg('<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>'),
  skipForward: () => _svg('<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>'),
  play:  () => _svg('<path d="M6.5 3.5 L20 12 L6.5 20.5 Z"/>', { fill: "currentColor", stroke: false }),
  pause: () => _svg('<rect x="5.5" y="3.5" width="4.5" height="17" rx="1"/><rect x="14" y="3.5" width="4.5" height="17" rx="1"/>', { fill: "currentColor", stroke: false }),
  x:     () => _svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
  moreH: () => _svg('<circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/><circle cx="5" cy="12" r="1.3"/>', { fill: "currentColor", stroke: false }),
  grip:  () => _svg('<circle cx="12" cy="9" r="1"/><circle cx="19" cy="9" r="1"/><circle cx="5" cy="9" r="1"/><circle cx="12" cy="15" r="1"/><circle cx="19" cy="15" r="1"/><circle cx="5" cy="15" r="1"/>', { fill: "currentColor", stroke: false }),
  heartOutline: () => _svg('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
  heartFilled:  () => _svg('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>', { fill: "currentColor" }),
  reload: () => _svg('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>', { sw: 2 }),
  plus:  () => _svg('<path fill-rule="evenodd" d="M11.335 11.335V4h1.33v7.335H20v1.33h-7.335V20h-1.33v-7.335H4v-1.33h7.335Z" clip-rule="evenodd"/>', { fill: "currentColor", stroke: false }),
  check: () => _svg('<polyline points="20 6 9 17 4 12"/>', { sw: 2.5 }),
  search:() => _svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),

  volume: () => _svg(
    '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    { sw: 1.6 }
  ),
  volumeMute: () => _svg(
    '<path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    { sw: 1.6 }
  ),

  shuffle: () => _svg(
    '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
    { sw: 1.8 }
  ),

  musicNote: () => _svg(
    '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    { sw: 1.6 }
  ),
};

if (typeof window !== "undefined") window.Icons = Icons;
