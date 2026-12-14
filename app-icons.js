// Chowaniec app icons: one detailed, full-colour icon per app, drawn in code (no image files).
//
//   window.ChowaniecAppIcons = {
//     html(id, size)   -> '<span class="app-ic" ...><svg>...</svg></span>' (size in px, default: fills its box via --s)
//     forHref(href)    -> the icon id for a page address ('/notes/' -> 'notes'), or '' when there is none
//     color(id)        -> the app's identity colour
//     ids              -> every icon id
//   }
//   ids: home, messages, group, ai, meet, notes, lists, ambassadors, board, uploader, studio, games, calendar,
//        settings, app, watch, trophies, search
//
// Each icon keeps its own identity colour, and the tile adapts to the theme in use (/theme.js):
//   - every tile is tinted a little toward the theme's accent colour, so the set sits with the page background;
//   - light themes: bright, glossy tiles with a soft coloured shadow;
//   - dark themes: deeper tiles with a rim light and a coloured glow;
//   - Midnight, Deep space and Halloween add tiny stars; Winter and Christmas add a snow cap; High contrast adds an outline.
// The calendar icon shows today's month and date.
(function () {
  'use strict';
  if (window.ChowaniecAppIcons) return;

  // c = identity colour, c2 = lighter partner for the tile gradient, k = small pop colour used in the drawing.
  var APPS = {
    home: { c: '#0891b2', c2: '#38d5ee', k: '#fb7185' },
    messages: { c: '#2563eb', c2: '#6ab0ff', k: '#fde047' },
    group: { c: '#0d9488', c2: '#3ddbc4', k: '#fb923c' },
    ai: { c: '#7c3aed', c2: '#b093ff', k: '#34d399' },
    meet: { c: '#0284c7', c2: '#45c4fb', k: '#4ade80' },
    notes: { c: '#d97706', c2: '#fcc531', k: '#38bdf8' },
    lists: { c: '#16a34a', c2: '#5ee08b', k: '#fde047' },
    ambassadors: { c: '#ea580c', c2: '#ffa04a', k: '#fde047' },
    board: { c: '#9333ea', c2: '#d08bff', k: '#facc15' },
    uploader: { c: '#0f766e', c2: '#1fc4b2', k: '#fbbf24' },
    studio: { c: '#1f1f25', c2: '#5d5d6b', k: '#ef4444' },
    games: { c: '#db2777', c2: '#fa7cb8', k: '#fde047' },
    calendar: { c: '#dc2626', c2: '#ff8a7a', k: '#ffffff' },
    settings: { c: '#52525b', c2: '#a4a4b0', k: '#38bdf8' },
    app: { c: '#4f46e5', c2: '#8f96ff', k: '#4ade80' },
    watch: { c: '#e11d48', c2: '#ff8098', k: '#fde68a' },
    trophies: { c: '#ca8a04', c2: '#fbd437', k: '#fff7d1' },
    search: { c: '#475569', c2: '#9aabc2', k: '#7dd3fc' }
  };
  var HREF = { '/': 'home', '/messages/': 'messages', '/group/': 'group', '/ai/': 'ai', '/meet/': 'meet', '/notes/': 'notes', '/lists/': 'lists',
    '/ambassadors/': 'ambassadors', '/board/': 'board', '/uploader/': 'uploader', '/studio/': 'studio', '/games/': 'games', '/calendar/': 'calendar',
    '/settings/': 'settings', '/get-the-app/': 'app', '/watch/': 'watch', '/trophies/': 'trophies', '/search/': 'search' };

  // Drawings on a 64 x 64 grid. Classes: w white, l light tint, m the app colour, d its dark shade, k the pop colour;
  // sw / sm / sd / sk are the same colours as strokes.
  var ART = {
    home: '<rect class="w" x="40" y="13" width="7" height="13" rx="1.6"/><rect class="k" x="39" y="11.5" width="9" height="4" rx="1.6"/>' +
      '<path class="w" d="M15 31 32 16l17 15v19a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4z"/>' +
      '<path class="sk" d="M9.5 32 32 12.5 54.5 32" fill="none" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="m" d="M27.5 54V42.5a4.5 4.5 0 0 1 9 0V54z"/><circle class="w" cx="34" cy="47.5" r="1.1"/>' +
      '<rect class="l" x="19" y="35" width="6" height="6.5" rx="1.6"/><rect class="l" x="39" y="35" width="6" height="6.5" rx="1.6"/>' +
      '<circle class="l" cx="32" cy="27.5" r="3"/>',
    messages: '<path class="l" d="M32 10h14a9 9 0 0 1 9 9v6a9 9 0 0 1-4.4 7.7L53 40l-9.5-6H32a9 9 0 0 1-9-9v-6a9 9 0 0 1 9-9z" opacity=".92"/>' +
      '<rect class="m" x="29" y="16.5" width="15" height="2.8" rx="1.4" opacity=".5"/><rect class="m" x="29" y="22" width="20" height="2.8" rx="1.4" opacity=".5"/>' +
      '<path class="w" d="M19 25h17a10 10 0 0 1 10 10v4a10 10 0 0 1-10 10H23.5L13 56l2.6-9A10 10 0 0 1 9 39v-4a10 10 0 0 1 10-10z"/>' +
      '<circle class="m" cx="19.5" cy="37" r="2.9"/><circle class="d" cx="27.5" cy="37" r="2.9"/><circle class="m" cx="35.5" cy="37" r="2.9"/>',
    group: '<path class="w" d="M21 11h22a12 12 0 0 1 12 12v9a12 12 0 0 1-12 12H27.5L15 54l2.3-11.2A12 12 0 0 1 9 32v-9a12 12 0 0 1 12-12z"/>' +
      '<circle class="k" cx="20" cy="24" r="4.2"/><path class="k" d="M13.5 38.5a6.5 6.5 0 0 1 13 0z"/>' +
      '<circle fill="#f472b6" cx="44" cy="24" r="4.2"/><path fill="#f472b6" d="M37.5 38.5a6.5 6.5 0 0 1 13 0z"/>' +
      '<circle class="w" cx="32" cy="22.5" r="6.8"/><path class="w" d="M22.5 40a9.5 9.5 0 0 1 19 0z"/>' +
      '<circle class="m" cx="32" cy="22.5" r="5"/><path class="m" d="M24.5 39.5a7.5 7.5 0 0 1 15 0z"/>',
    ai: '<path class="sw" d="M32 17V10" fill="none" stroke-width="3.2" stroke-linecap="round"/><circle class="k" cx="32" cy="9" r="3.8"/><circle class="w" cx="30.9" cy="7.9" r="1.1" opacity=".8"/>' +
      '<rect class="l" x="7" y="27" width="8" height="13" rx="3.5"/><rect class="l" x="49" y="27" width="8" height="13" rx="3.5"/>' +
      '<rect class="w" x="12" y="16" width="40" height="36" rx="12"/>' +
      '<rect class="d" x="17" y="21.5" width="30" height="18" rx="8.5"/>' +
      '<circle class="k" cx="25.5" cy="30.5" r="4.3"/><circle class="k" cx="38.5" cy="30.5" r="4.3"/>' +
      '<circle class="w" cx="27" cy="29" r="1.4"/><circle class="w" cx="40" cy="29" r="1.4"/>' +
      '<path class="sm" d="M26.5 44.5q5.5 4 11 0" fill="none" stroke-width="2.8" stroke-linecap="round"/>' +
      '<circle fill="#f9a8d4" cx="19.5" cy="45" r="2.3" opacity=".85"/><circle fill="#f9a8d4" cx="44.5" cy="45" r="2.3" opacity=".85"/>',
    meet: '<path class="l" d="M42 29.5 53.3 22a2.2 2.2 0 0 1 3.4 1.8v16.4a2.2 2.2 0 0 1-3.4 1.8L42 34.5z"/>' +
      '<rect class="w" x="7" y="17" width="37" height="30" rx="9"/>' +
      '<rect class="d" x="11.5" y="21.5" width="28" height="21" rx="5.5"/>' +
      '<circle class="l" cx="25.5" cy="29.5" r="4.3"/><path class="l" d="M17 42.5a8.5 8.5 0 0 1 17 0z"/>' +
      '<circle class="k" cx="35.5" cy="25.5" r="2.3"/>',
    notes: '<rect class="l" x="17" y="14" width="33" height="42" rx="5" opacity=".7"/>' +
      '<rect class="w" x="13" y="11" width="33" height="42" rx="5"/>' +
      '<path class="d" d="M19 8.5v6M26 8.5v6M33 8.5v6M40 8.5v6" fill="none" style="stroke:var(--ai-d)" stroke-width="2.8" stroke-linecap="round"/>' +
      '<rect class="m" x="18.5" y="22" width="22" height="2.8" rx="1.4" opacity=".75"/><rect class="m" x="18.5" y="28.5" width="17" height="2.8" rx="1.4" opacity=".5"/>' +
      '<rect class="m" x="18.5" y="35" width="13" height="2.8" rx="1.4" opacity=".5"/><rect class="m" x="18.5" y="41.5" width="9" height="2.8" rx="1.4" opacity=".5"/>' +
      '<g transform="rotate(38 45 37)"><rect fill="#fda4af" x="40.5" y="16" width="9" height="7" rx="2.6"/><rect fill="#e5e7eb" x="40.5" y="21" width="9" height="3.5"/>' +
      '<rect class="k" x="40.5" y="24.5" width="9" height="21"/><rect fill="#fff" x="43.5" y="24.5" width="2.2" height="21" opacity=".4"/>' +
      '<path fill="#fde3c0" d="M40.5 45.5h9L45 55.5z"/><path class="d" d="M43.3 51.7h3.4L45 55.5z"/></g>',
    lists: '<rect class="w" x="13" y="13" width="38" height="43" rx="7.5"/>' +
      '<rect class="d" x="23" y="8" width="18" height="10" rx="4.5"/><circle class="l" cx="32" cy="12.5" r="1.9"/>' +
      '<rect class="m" x="18.5" y="23" width="8" height="8" rx="2.6"/><path class="sw" d="m20.5 27 1.7 1.7 2.8-3.2" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<rect class="m" x="18.5" y="33.5" width="8" height="8" rx="2.6"/><path class="sw" d="m20.5 37.5 1.7 1.7 2.8-3.2" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<rect class="sm" x="19.4" y="44.9" width="6.2" height="6.2" rx="2" fill="none" stroke-width="1.8"/>' +
      '<rect class="d" x="30" y="25.5" width="15" height="3" rx="1.5" opacity=".4"/><rect class="d" x="30" y="36" width="11" height="3" rx="1.5" opacity=".4"/><rect class="d" x="30" y="46.5" width="15" height="3" rx="1.5" opacity=".75"/>',
    ambassadors: '<path class="l" d="M22 34 16 57l8-4 5 6.5 5-23z"/><path class="l" d="M42 34l6 23-8-4-5 6.5-5-23z"/>' +
      '<path class="m" d="M22 34 20.5 40h23L42 34z" opacity=".35"/>' +
      '<circle class="sw" cx="32" cy="26" r="15" fill="none" stroke-width="6" stroke-dasharray="0 7.854" stroke-linecap="round"/><circle class="w" cx="32" cy="26" r="15.5"/>' +
      '<circle class="m" cx="32" cy="26" r="11.8"/>' +
      '<path class="k" d="m32 17.8 2.5 5.1 5.6.800-4.05 3.95.950 5.6L32 30.6l-5 2.65.950-5.6-4.05-3.95 5.6-.800z"/>',
    board: '<rect class="w" x="9" y="27" width="46" height="28" rx="6"/>' +
      '<path class="d" d="M9 33v-4a2 2 0 0 1 2-2h42a2 2 0 0 1 2 2v4z"/><path class="w" d="m14 27-4 6h5.5l4-6zM25 27l-4 6h5.5l4-6zM36 27l-4 6h5.5l4-6zM47 27l-4 6h5.5l4-6z"/>' +
      '<g transform="rotate(-13 10 26)"><rect class="d" x="9" y="18.5" width="46" height="7" rx="2"/><path class="w" d="m14.5 18.5-4 7H16l4-7zM25.5 18.5l-4 7H27l4-7zM36.5 18.5l-4 7H38l4-7zM47.5 18.5l-4 7H49l4-7z"/></g>' +
      '<circle class="k" cx="11.5" cy="26.5" r="2.3"/>' +
      '<path class="m" d="M27.5 38.3v9.4a1.2 1.2 0 0 0 1.8 1l8-4.7a1.2 1.2 0 0 0 0-2l-8-4.7a1.2 1.2 0 0 0-1.8 1z"/>' +
      '<rect class="m" x="13.5" y="37.5" width="5" height="4" rx="1.2" opacity=".4"/><rect class="m" x="13.5" y="45.5" width="5" height="4" rx="1.2" opacity=".4"/>' +
      '<rect class="m" x="45.5" y="37.5" width="5" height="4" rx="1.2" opacity=".4"/><rect class="m" x="45.5" y="45.5" width="5" height="4" rx="1.2" opacity=".4"/>',
    uploader: '<path class="w" d="M17 8h18l12 12v30a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V13a5 5 0 0 1 5-5z"/>' +
      '<path class="l" d="M35 8v8a4 4 0 0 0 4 4h8z"/>' +
      '<rect class="m" x="17.5" y="24" width="20" height="2.8" rx="1.4" opacity=".5"/><rect class="m" x="17.5" y="30.5" width="13" height="2.8" rx="1.4" opacity=".5"/>' +
      '<rect class="m" x="17.5" y="37" width="9" height="2.8" rx="1.4" opacity=".5"/>' +
      '<circle class="m" cx="43" cy="44" r="13.5"/><circle class="k" cx="43" cy="44" r="11"/>' +
      '<path class="sd" d="M43 50.5v-12.5M37.5 43.2l5.5-5.5 5.5 5.5" fill="none" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
    studio: '<rect class="w" x="20" y="8.5" width="15" height="8" rx="2.6" opacity=".9"/>' +
      '<rect class="l" x="7" y="14" width="50" height="38" rx="9"/>' +
      '<circle class="w" cx="32" cy="33" r="15.5"/><circle class="d" cx="32" cy="33" r="12.3"/>' +
      '<circle fill="#2563eb" cx="32" cy="33" r="8.2"/><circle fill="#7dd3fc" cx="32" cy="33" r="4.6" opacity=".75"/><circle fill="#0f172a" cx="32" cy="33" r="2.6"/>' +
      '<circle class="w" cx="28.2" cy="29" r="2.3" opacity=".9"/>' +
      '<circle class="w" cx="50" cy="20.5" r="3.9"/><circle class="k" cx="50" cy="20.5" r="2.7"/>' +
      '<rect class="d" x="11.5" y="18.5" width="7" height="3.4" rx="1.7" opacity=".45"/>',
    games: '<path class="w" d="M20 19h24c7.5 0 12.2 4.7 13.2 12l1.6 11.5c1 7.2-7.2 11.2-12 5.8L42.5 43.5h-21L17.2 48.3c-4.8 5.4-13 1.4-12-5.8L6.8 31C7.8 23.7 12.5 19 20 19z"/>' +
      '<path class="d" d="M18.2 25.5h4.6v4.2H27v4.6h-4.2v4.2h-4.6v-4.2H14v-4.6h4.2z"/>' +
      '<circle class="k" cx="43.5" cy="26.3" r="3.1"/><circle fill="#38bdf8" cx="49.2" cy="32" r="3.1"/><circle fill="#4ade80" cx="37.8" cy="32" r="3.1"/><circle class="m" cx="43.5" cy="37.7" r="3.1"/>' +
      '<rect class="l" x="28.5" y="23.5" width="7" height="2.6" rx="1.3"/>',
    calendar: '<rect class="w" x="10" y="12" width="44" height="43" rx="9"/>' +
      '<path class="m" d="M10 25v-4a9 9 0 0 1 9-9h26a9 9 0 0 1 9 9v4z"/>' +
      '<rect class="d" x="19.5" y="7.5" width="4.6" height="10" rx="2.3"/><rect class="d" x="39.9" y="7.5" width="4.6" height="10" rx="2.3"/>' +
      '<text class="w ai-t" x="32" y="22.6" text-anchor="middle" font-size="6.8" font-weight="800" letter-spacing=".8">{MON}</text>' +
      '<text class="d ai-t" x="32" y="48.2" text-anchor="middle" font-size="{FS}" font-weight="800">{DAY}</text>',
    settings: '<circle class="sw" cx="32" cy="32" r="18.5" fill="none" stroke-width="8" stroke-dasharray="7.3 7.23" stroke-dashoffset="3.65" stroke-linejoin="round"/>' +
      '<circle class="w" cx="32" cy="32" r="16.5"/>' +
      '<circle class="l" cx="32" cy="32" r="11.3"/><circle class="m" cx="32" cy="32" r="8"/><circle class="k" cx="32" cy="32" r="4.2"/><circle class="w" cx="30.7" cy="30.7" r="1.2" opacity=".8"/>',
    app: '<rect class="w" x="17" y="6.5" width="30" height="51" rx="8"/>' +
      '<rect class="d" x="20.5" y="10.5" width="23" height="40" rx="4.5"/>' +
      '<rect class="w" x="28" y="12.5" width="8" height="2.4" rx="1.2" opacity=".5"/>' +
      '<path class="sk" d="M32 21v15M25.5 30l6.5 6.5 6.5-6.5" fill="none" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="sw" d="M25.5 43.5h13" fill="none" stroke-width="3.2" stroke-linecap="round"/>' +
      '<rect class="m" x="27.5" y="52.5" width="9" height="2.2" rx="1.1" opacity=".55"/>',
    watch: '<path class="sw" d="m19 8 7.5 8.5L34 8" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<rect class="w" x="6" y="15" width="41" height="31" rx="7.5"/><rect class="d" x="10.5" y="19.5" width="32" height="22" rx="4"/>' +
      '<path class="w" d="M22.5 25.6v9.8a1.1 1.1 0 0 0 1.7.900l7.8-4.9a1.1 1.1 0 0 0 0-1.8l-7.8-4.9a1.1 1.1 0 0 0-1.7.900z"/>' +
      '<rect class="w" x="14" y="46" width="5" height="5" rx="1.5"/><rect class="w" x="33" y="46" width="5" height="5" rx="1.5" opacity=".6"/>' +
      '<g class="ai-o"><circle class="k" cx="42" cy="36" r="4.3"/><circle class="k" cx="48.5" cy="32.5" r="4.8"/><circle class="k" cx="54.5" cy="36.5" r="4.2"/><circle class="k" cx="46" cy="38" r="4"/><circle class="k" cx="51" cy="38.5" r="4"/></g>' +
      '<circle fill="#fff" cx="47.5" cy="31" r="1.5" opacity=".7"/>' +
      '<path class="w ai-o" d="M37.5 39.5h21l-2.8 17.3a2 2 0 0 1-2 1.7H42.3a2 2 0 0 1-2-1.7z"/>' +
      '<path class="m" d="M43.3 39.5h4l.700 19h-3.3zM52.7 39.5h-4l-.200 19h2.8z" opacity=".9" transform="translate(.5 0)"/>',
    trophies: '<path class="sw" d="M20.5 15.5h-7.5v3.5a9 9 0 0 0 9 9M43.5 15.5h7.5v3.5a9 9 0 0 1-9 9" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="w" d="M18.5 10h27v13.5a13.5 13.5 0 0 1-27 0z"/>' +
      '<path class="k" d="M18.5 10h7v24.2a13.5 13.5 0 0 1-7-10.7z" opacity=".9"/>' +
      '<path class="m" d="m33.5 14.3 2.15 4.35 4.8.700-3.48 3.38.820 4.78-4.29-2.26-4.29 2.26.820-4.78-3.48-3.38 4.8-.700z"/>' +
      '<path class="w" d="M28.5 36h7v6.5h-7z"/><path class="l" d="M28.5 37.5h7v2.5h-7z" opacity=".8"/>' +
      '<rect class="w" x="21.5" y="42" width="21" height="6.5" rx="2.5"/><rect class="d" x="16.5" y="48" width="31" height="8" rx="3"/>' +
      '<rect class="k" x="26" y="50.5" width="12" height="3" rx="1.5" opacity=".9"/>',
    search: '<path class="sd" d="m40.5 40.5 12 12" fill="none" stroke-width="9" stroke-linecap="round" opacity=".35"/>' +
      '<path class="sw" d="m40 40 12 12" fill="none" stroke-width="7" stroke-linecap="round"/><path class="sk" d="m46.5 46.5 5.5 5.5" fill="none" stroke-width="7" stroke-linecap="round"/>' +
      '<circle class="w" cx="28" cy="28" r="18.5"/><circle class="d" cx="28" cy="28" r="13.8"/><circle class="k" cx="28" cy="28" r="13.8" opacity=".55"/>' +
      '<path class="sw" d="M19.5 27a8.5 8.5 0 0 1 7.5-7.5" fill="none" stroke-width="3" stroke-linecap="round" opacity=".9"/>' +
      '<path class="w" d="m33.5 30.5.900 2.3 2.3.900-2.3.900-.900 2.3-.900-2.3-2.3-.900 2.3-.900z" opacity=".85"/>'
  };

  // Theme extras, drawn over the tile and switched on by the theme in use (see the CSS below).
  var STARS = '<g class="ai-stars" fill="#fff"><path d="m9 8 .7 1.8 1.8.7-1.8.7L9 13l-.7-1.8-1.8-.7 1.8-.7z"/><circle cx="55" cy="9.5" r="1.1"/><circle cx="57.5" cy="50" r=".9"/><circle cx="6.5" cy="55" r="1.1"/><circle cx="52" cy="5.5" r=".6"/></g>';
  var SNOW = '<path class="ai-snow" fill="#fff" d="M0 0h64v6.5c-2.5 2.8-6 2.8-8 .2-1.8 2.9-6.2 3.3-8.5.6-2 2.4-5.3 2.5-7.2.3-2.3 3.2-7.1 3.3-9.5.2-2 2.6-5.8 2.7-7.8.2-2.4 3-6.8 3-9 .1-2 2.5-5.5 2.6-7.5.4C4.7 10.3 1.5 9.8 0 7.5z"/>';

  var CSS = [
    '.app-ic{--ai-c:color-mix(in srgb,var(--c) 86%,var(--accent,var(--c)));--ai-c2:color-mix(in srgb,var(--c2) 86%,var(--accent,var(--c2)));',
    '--ai-d:color-mix(in srgb,var(--ai-c) 62%,#0b0b12);--ai-l:color-mix(in srgb,var(--ai-c) 30%,#fff);',
    'position:relative;display:inline-block;flex:none;width:var(--s,100%);height:var(--s,100%);aspect-ratio:1;border-radius:29%;overflow:hidden;vertical-align:middle;isolation:isolate;',
    'background:radial-gradient(95% 75% at 22% 4%,color-mix(in srgb,var(--ai-c2) 62%,#fff) 0%,transparent 62%),linear-gradient(158deg,var(--ai-c2) 4%,var(--ai-c) 56%,color-mix(in srgb,var(--ai-c) 80%,#000) 100%);',
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 0 rgba(0,0,0,.16),0 9px 16px -9px color-mix(in srgb,var(--ai-c) 85%,transparent),0 2px 4px -1px rgba(0,0,0,.14)}',
    'span.app-ic>svg{display:block;width:100%;height:100%;filter:drop-shadow(0 1.2px .800px rgba(0,0,0,.22))}',
    '.app-ic .w{fill:#fff}.app-ic .l{fill:var(--ai-l)}.app-ic .m{fill:var(--ai-c)}.app-ic .d{fill:var(--ai-d)}.app-ic .k{fill:var(--k)}',
    '.app-ic .sw{stroke:#fff}.app-ic .sm{stroke:var(--ai-c)}.app-ic .sd{stroke:var(--ai-d)}.app-ic .sk{stroke:var(--k)}',
    '.app-ic .ai-o{stroke:var(--ai-c);stroke-width:1.4;paint-order:stroke}',
    '.app-ic .ai-t{font-family:Outfit,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-variant-numeric:tabular-nums}',
    '.app-ic .ai-stars,.app-ic .ai-snow{display:none}',
    // dark themes: deeper tile, rim light, coloured glow
    'html[data-theme="dark"] .app-ic{--ai-l:color-mix(in srgb,var(--ai-c) 34%,#fff);',
    'background:radial-gradient(95% 75% at 22% 4%,color-mix(in srgb,var(--ai-c2) 78%,#fff) 0%,transparent 60%),linear-gradient(158deg,var(--ai-c2) 0%,var(--ai-c) 50%,color-mix(in srgb,var(--ai-c) 58%,var(--bg,#000)) 100%);',
    'box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 0 rgba(255,255,255,.4),0 0 18px -3px color-mix(in srgb,var(--ai-c2) 62%,transparent),0 6px 14px -8px #000}',
    // starry looks
    'html[data-look="deepspace"] .app-ic .ai-stars,html[data-look="midnight"] .app-ic .ai-stars,html[data-look="halloween"] .app-ic .ai-stars{display:block;opacity:.85}',
    'html[data-look="deepspace"] .app-ic,html[data-look="midnight"] .app-ic{box-shadow:inset 0 0 0 1px rgba(255,255,255,.2),inset 0 1px 0 rgba(255,255,255,.4),0 0 22px -2px color-mix(in srgb,var(--ai-c2) 75%,transparent),0 6px 14px -8px #000}',
    // snowy looks
    'html[data-look="winter"] .app-ic .ai-snow,html[data-look="christmas"] .app-ic .ai-snow,html[data-decor="winter"] .app-ic .ai-snow,html[data-decor="christmas"] .app-ic .ai-snow{display:block}',
    // high contrast: a clear outline
    'html[data-look="mono"] .app-ic{box-shadow:0 0 0 2px var(--text,#000)}',
    '@media (forced-colors:active){.app-ic{forced-color-adjust:none}}'
  ].join('');

  function ensureCss() {
    if (document.getElementById('app-ic-css')) return;
    var s = document.createElement('style');
    s.id = 'app-ic-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  function art(id) {
    var a = ART[id];
    if (id === 'calendar') {
      var now = new Date(), day = String(now.getDate());
      var mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][now.getMonth()];
      a = a.replace('{MON}', mon).replace('{DAY}', day).replace('{FS}', day.length > 1 ? '23' : '25');
    }
    return a;
  }

  function html(id, size) {
    if (!APPS[id]) return '';
    ensureCss();
    var a = APPS[id];
    return '<span class="app-ic" data-app="' + id + '" style="--c:' + a.c + ';--c2:' + a.c2 + ';--k:' + a.k + (size ? ';--s:' + size + 'px' : '') + '" aria-hidden="true">' +
      '<svg viewBox="0 0 64 64" focusable="false">' + art(id) + STARS + SNOW + '</svg></span>';
  }

  function forHref(href) {
    var p = String(href || '').replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').replace(/index\.html$/, '');
    if (p && p.charAt(p.length - 1) !== '/') p += '/';
    return HREF[p] || '';
  }

  window.ChowaniecAppIcons = { html: html, forHref: forHref, color: function (id) { return APPS[id] ? APPS[id].c : ''; }, ids: Object.keys(APPS) };
  if (document.head) ensureCss(); else document.addEventListener('DOMContentLoaded', ensureCss);
  try { window.dispatchEvent(new Event('chowaniec-app-icons')); } catch (e) { /* old browser */ }
})();
