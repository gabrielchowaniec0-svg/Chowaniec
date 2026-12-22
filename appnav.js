// Chowaniec app navigation + small UI helpers (loaded on every page by /pwa.js).
//
//   - Phones: a floating frosted tab bar (Home, Chats, Games, Calendar, More). Desktop (>= 1024px): a slim left rail.
//   - "More" opens a bottom sheet with every other app.
//   - Unread badge on Chats from GET /.netlify/functions/unread -> { total } (every 20 s while visible; hidden on 404).
//   - Hidden on immersive pages (the chat, a game, Meet in a call, a watch party) and while the keyboard is open.
//     A page can also opt out with <html data-appnav="off">, or call ChowaniecNav.hide() / .show().
//   - Page transitions: cross-document View Transitions (rules in /theme.css); elsewhere a quick fade fallback.
//   - Swipe from the left edge on a phone to go back.
//
// window.ChowaniecNav = { show(), hide(), refresh(), setUnread(n), openMore(), closeMore() }
//   events on window: 'chowaniec-unread' { detail: { total } }
// window.ChowaniecUI  = { icon(name, size), avatar(name, opts), colorFor(name), sheet(elOrSelector), initHeaders(root), esc(text) }
//   icon names: home, chats, message, messages, gamepad, calendar, calendarPlus, grid, bot, notes, lists, video, tv, trophy,
//   search, settings, phone, download, smartphone, plus, x, chevronRight, chevronLeft, arrowUpRight, users, sparkles, cake,
//   mapPin, sun, moon, cloud, cloudSun, cloudRain, cloudSnow, cloudFog, cloudBolt, logOut, menu, lock, info, fileText,
//   share, play, zap, radio, clock, award, star, pen, locate, flame, wind, droplet, bell
(function () {
  'use strict';
  if (window.ChowaniecNav) return;
  var root = document.documentElement;
  var path = location.pathname.replace(/index\.html$/, '');

  // ---------- icons (lucide-style, 24px grid, stroke = currentColor) ----------
  var CLOUD = '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.24"/>';
  var P = {
    home: '<path d="M3 10.2 12 3l9 7.2V20a1.5 1.5 0 0 1-1.5 1.5H15v-6.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v6.5H4.5A1.5 1.5 0 0 1 3 20z"/>',
    chats: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    messages: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
    gamepad: '<path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.54-.6-6.58-.69-7.26A4 4 0 0 0 17.32 5z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
    calendarPlus: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18M12 13.5v5M9.5 16h5"/>',
    grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
    bot: '<path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
    notes: '<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4M2 10h4M2 14h4M2 18h4"/><path d="M21.38 5.63a2.12 2.12 0 1 0-3-3l-5.02 5.01a2 2 0 0 0-.5.86l-.84 2.87a.5.5 0 0 0 .62.62l2.87-.84a2 2 0 0 0 .86-.5z"/>',
    lists: '<path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/>',
    video: '<path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.87a.5.5 0 0 0-.75-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2.5"/>',
    tv: '<rect x="2" y="7" width="20" height="15" rx="2.5"/><path d="m17 2-5 5-5-5"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.35-4.35"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    smartphone: '<rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M12 18h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    arrowUpRight: '<path d="M7 7h10v10M7 17 17 7"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    sparkles: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4M22 5h-4"/>',
    cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01"/>',
    mapPin: '<path d="M20 10c0 5-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    cloudSun: '<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.93-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
    cloudRain: CLOUD + '<path d="M16 14v6M8 14v6M12 16v6"/>',
    cloudSnow: CLOUD + '<path d="M8 15h.01M8 19h.01M12 17h.01M12 21h.01M16 15h.01M16 19h.01"/>',
    cloudFog: CLOUD + '<path d="M16 17H7M17 21H9"/>',
    cloudBolt: CLOUD + '<path d="m13 12-3 5h4l-3 5"/>',
    logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2.5"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    fileText: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/>',
    zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M4.93 19.07a10 10 0 0 1 0-14.14M7.76 16.24a6 6 0 0 1 0-8.49M16.24 7.76a6 6 0 0 1 0 8.49M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
    star: '<path d="M11.52 2.3a.53.53 0 0 1 .96 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .29-.9l5.17-.76a2.12 2.12 0 0 0 1.6-1.16z"/>',
    pen: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.38 2.63a2.12 2.12 0 1 1 3 3l-9.01 9.01a2 2 0 0 1-.85.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.85z"/>',
    locate: '<path d="M2 12h3M19 12h3M12 2v3M12 19v3"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    wind: '<path d="M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2"/>',
    droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    bell: '<path d="M10.27 21a2 2 0 0 0 3.46 0M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>'
  };
  // lucide names used by /directory.js
  var ALIAS = { 'messages-square': 'chats', 'message-circle': 'message', 'notebook-pen': 'notes', 'list-checks': 'lists', 'gamepad-2': 'gamepad',
    'calendar-days': 'calendar', 'calendar-plus': 'calendarPlus', 'map-pin': 'mapPin', 'log-out': 'logOut', 'file-text': 'fileText', 'share-2': 'share',
    'arrow-up-right': 'arrowUpRight', 'chevron-right': 'chevronRight', 'chevron-left': 'chevronLeft', 'square-pen': 'pen', 'layout-grid': 'grid' };
  function icon(name, size, extra) {
    var d = P[name] || P[ALIAS[name]] || P.grid;
    size = size || 24;
    return '<svg class="ch-ic' + (extra ? ' ' + extra : '') + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + d + '</svg>';
  }
  // Solid versions of the tab icons (shown as the highlight covers a tab). Details are cut out with a mask.
  function solid(name) {
    var F = 'fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
    var m = function (id, cut) { return '<mask id="chf-' + id + '" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/>' + cut + '</mask>'; };
    var cutS = 'fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round"';
    var b;
    switch (name) {
      case 'home': b = '<path ' + F + ' d="M3 10.2 12 3l9 7.2V20a1.5 1.5 0 0 1-1.5 1.5H15v-6.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v6.5H4.5A1.5 1.5 0 0 1 3 20z"/>'; break;
      case 'chats': case 'messages':
        b = m('chats', '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" fill="#000" stroke="#000" stroke-width="5" stroke-linejoin="round"/>') +
          '<path mask="url(#chf-chats)" ' + F + ' d="M10.5 10H20a2 2 0 0 1 2 2v10l-4-4h-6a2 2 0 0 1-2-2z"/><path ' + F + ' d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/>'; break;
      case 'gamepad':
        b = m('gamepad', '<path ' + cutS + ' stroke-width="2" d="M6 11h4M8 9v4"/><path ' + cutS + ' stroke-width="2.8" d="M15 12h.01M18 10h.01"/>') +
          '<path mask="url(#chf-gamepad)" ' + F + ' d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.54-.6-6.58-.69-7.26A4 4 0 0 0 17.32 5z"/>'; break;
      case 'calendar':
        b = m('calendar', '<path ' + cutS + ' stroke-width="1.8" d="M3 10h18"/><path ' + cutS + ' stroke-width="2.6" d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>') +
          '<rect mask="url(#chf-calendar)" ' + F + ' x="3" y="4" width="18" height="18" rx="2.5"/><path ' + F + ' d="M16 2v4M8 2v4"/>'; break;
      case 'grid': b = '<rect ' + F + ' x="3" y="3" width="7.5" height="7.5" rx="2"/><rect ' + F + ' x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect ' + F + ' x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect ' + F + ' x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>'; break;
      case 'users': b = '<path ' + F + ' d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2z"/><circle ' + F + ' cx="9" cy="7" r="4"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'; break;
      case 'settings':
        b = m('settings', '<circle cx="12" cy="12" r="3.2" fill="#000"/>') + '<path mask="url(#chf-settings)" ' + F + ' d="' + /d="([^"]+)"/.exec(P.settings)[1] + '"/>'; break;
      default: return icon(name, 23).replace('stroke-width="2"', 'stroke-width="2.6"');
    }
    return '<svg class="ch-ic" width="23" height="23" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + b + '</svg>';
  }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var COLORS = ['#e11d48', '#2563eb', '#0d9488', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d', '#475569'];
  function colorFor(name) { var h = 0; name = String(name || ''); for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return COLORS[h % COLORS.length]; }
  function avatar(name, opts) {
    opts = opts || {};
    var cls = 'ch-avatar' + (opts.size ? ' ch-avatar--' + opts.size : '');
    var inner = opts.icon ? icon(opts.icon, 24) : esc(String(name || '?').trim().charAt(0).toUpperCase() || '?');
    return '<span class="' + cls + '" style="--_c:' + (opts.color || colorFor(name)) + '" aria-hidden="true">' + inner + (opts.online ? '<span class="ch-avatar__presence"></span>' : '') + '</span>';
  }

  // ---------- small helpers ----------
  var user = function () { try { return window.getChowaniecUser ? window.getChowaniecUser() : JSON.parse(sessionStorage.getItem('chowaniec_user') || 'null'); } catch (e) { return null; } };
  var reduced = function () { return root.getAttribute('data-motion') === 'reduced' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  var coarse = window.matchMedia ? matchMedia('(pointer: coarse)').matches : ('ontouchstart' in window);
  var hap = function (k) { if (window.ChowaniecHaptics && window.ChowaniecHaptics.tap) try { window.ChowaniecHaptics.tap(k || 'light'); } catch (e) { /* ignore */ } };

  // ---------- styles ----------
  var CSS = [
    // tab bar (phones)
    '.ch-nav{position:fixed;z-index:var(--ch-z-nav,45);left:12px;right:12px;bottom:var(--ch-tabbar-gap,10px);height:var(--ch-tabbar-h,62px);max-width:520px;margin:0 auto;display:flex;align-items:stretch;justify-content:space-around;padding:0 6px;',
    'border-radius:26px;background:var(--ch-glass-strong,rgba(255,255,255,.86));-webkit-backdrop-filter:saturate(1.8) blur(24px);backdrop-filter:saturate(1.8) blur(24px);',
    'border:1px solid var(--ch-glass-border,rgba(0,0,0,.08));box-shadow:0 10px 30px -10px rgba(17,17,26,.28),0 2px 8px rgba(17,17,26,.06),inset 0 1px 0 rgba(255,255,255,.35);',
    'font-family:var(--ch-font-ui,Outfit,system-ui,sans-serif);view-transition-name:ch-nav;transition:transform .38s cubic-bezier(.22,1,.36,1),opacity .25s ease;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}',
    'html[data-theme="dark"] .ch-nav{box-shadow:0 14px 34px -10px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.06)}',
    '.ch-nav[hidden]{display:none}',
    '.ch-nav.is-away{transform:translateY(calc(100% + 40px));opacity:0;pointer-events:none}',
    '.ch-nav.is-new{animation:ch-nav-in .55s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes ch-nav-in{from{transform:translateY(calc(100% + 30px));opacity:0}}',
    // --c (0..1) is how much the highlight pill covers a tab: it fades the outline icon into the solid one and darkens the label.
    '@property --c{syntax:"<number>";inherits:true;initial-value:0}',
    '.ch-tab{--c:0;position:relative;z-index:1;flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:0;background:none;padding:0;margin:0;cursor:pointer;',
    'color:color-mix(in srgb,var(--ch-text,#0a0a0a) calc(var(--c) * 100%),var(--ch-muted,#6b6b73));text-decoration:none;font:600 calc(10.5px * min(var(--ts, 1), 1.3))/1 var(--ch-font-ui,Outfit,system-ui,sans-serif);letter-spacing:.01em;border-radius:20px;outline:none;',
    '-webkit-touch-callout:none;-webkit-user-drag:none;transition:--c .38s ease}',
    '.ch-nav.is-drag .ch-tab{transition:none}',
    '.ch-tab__ic{position:relative;display:flex;align-items:center;justify-content:center;width:52px;height:28px;transition:transform .3s cubic-bezier(.34,1.4,.5,1)}',
    '.ch-tab__o,.ch-tab__f{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}',
    '.ch-tab__o{opacity:calc(1 - var(--c))}',
    '.ch-tab__f{opacity:var(--c);transform:scale(calc(.8 + .2 * var(--c)))}',
    '.ch-tab__ic svg{width:23px;height:23px}',
    '.ch-tab:active .ch-tab__ic{transform:scale(.9)}',
    '.ch-nav.is-drag .ch-tab:active .ch-tab__ic{transform:none}',
    // the sliding highlight, the faint one left where you started, the name bubble and the dimmed page behind
    '.ch-nav__pill,.ch-nav__ghost{position:absolute;left:0;top:0;z-index:0;border-radius:20px;pointer-events:none;background:color-mix(in srgb,var(--ch-text,#0a0a0a) 9%,transparent)}',
    'html[data-theme="dark"] .ch-nav__pill,html[data-theme="dark"] .ch-nav__ghost{background:rgba(255,255,255,.13)}',
    '.ch-nav__pill{will-change:transform,width}',
    '.ch-nav__pill.is-anim{transition:transform .52s cubic-bezier(.3,1.4,.45,1),width .52s cubic-bezier(.3,1.4,.45,1),height .4s ease,opacity .2s ease}',
    '.ch-nav__ghost{opacity:0;transition:opacity .25s ease}',
    '.ch-nav__ghost.on{opacity:.5}',
    '.ch-nav__bubble{position:absolute;left:0;bottom:calc(100% + 12px);z-index:2;padding:10px 18px;border-radius:999px;background:var(--ch-text,#0a0a0a);color:var(--ch-bg,#fff);white-space:nowrap;pointer-events:none;',
    'font:600 calc(15px * min(var(--ts, 1), 1.3))/1.1 var(--ch-font-ui,Outfit,system-ui,sans-serif);box-shadow:0 10px 26px -8px rgba(0,0,0,.45);',
    'opacity:0;transform:translateX(-50%) translateY(8px) scale(.7);transition:opacity .18s ease,transform .3s cubic-bezier(.34,1.5,.5,1)}',
    '.ch-nav__bubble.on{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}',
    '.ch-nav-dim{position:fixed;inset:0;z-index:calc(var(--ch-z-nav,45) - 1);background:rgba(10,10,14,.3);opacity:0;pointer-events:none;transition:opacity .22s ease}',
    'html[data-theme="dark"] .ch-nav-dim{background:rgba(0,0,0,.5)}',
    '.ch-nav-dim.on{opacity:1}',
    // the list that opens above More while dragging: slide up into it and let go on a name
    '.ch-nav__menu{position:absolute;bottom:calc(100% + 8px);z-index:2;min-width:190px;padding:6px;border-radius:22px;pointer-events:none;',
    'background:color-mix(in srgb,var(--ch-surface,#fff) 95%,transparent);-webkit-backdrop-filter:saturate(1.8) blur(24px);backdrop-filter:saturate(1.8) blur(24px);',
    'border:1px solid var(--ch-glass-border,rgba(0,0,0,.08));box-shadow:0 18px 40px -12px rgba(0,0,0,.4);',
    'opacity:0;transform:translateY(10px) scale(.92);transform-origin:bottom right;transition:opacity .18s ease,transform .3s cubic-bezier(.34,1.4,.5,1)}',
    '.ch-nav__menu.on{opacity:1;transform:none}',
    '.ch-nav__menu span{display:flex;align-items:center;height:var(--row,38px);padding:0 14px;border-radius:14px;color:var(--ch-text,#0a0a0a);white-space:nowrap;',
    'font:500 calc(15.5px * min(var(--ts, 1), 1.25))/1 var(--ch-font-ui,Outfit,system-ui,sans-serif);transition:background-color .12s ease}',
    '.ch-nav__menu span.on{background:color-mix(in srgb,var(--ch-text,#0a0a0a) 10%,transparent);font-weight:700}',
    'html[data-theme="dark"] .ch-nav__menu span.on{background:rgba(255,255,255,.14)}',
    // floating bits that normally sit above everything (Bob) drop under the dimming layer while dragging
    'html.ch-nav-dragging #bob-float:not(.in-header){z-index:calc(var(--ch-z-nav,45) - 2)}',
    '@media (max-width:1023.98px){.ch-nav{touch-action:none}}',
    '.ch-nav .ch-tab:focus-visible{outline:none!important;box-shadow:none!important}.ch-tab:focus-visible .ch-tab__ic{box-shadow:var(--ch-focus)}',
    '.ch-tab__badge{position:absolute;top:-3px;left:calc(50% + 5px);min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--ch-danger,#dc2626);color:#fff;',
    'font:700 10.5px/18px var(--ch-font-ui,Outfit,system-ui,sans-serif);text-align:center;box-shadow:0 0 0 2px var(--ch-surface,#fff);font-variant-numeric:tabular-nums;animation:ch-badge-in .4s cubic-bezier(.34,1.5,.5,1)}',
    '.ch-tab__badge[hidden]{display:none}',
    '@keyframes ch-badge-in{from{transform:scale(.3);opacity:0}}',
    '.ch-nav__brand{display:none}',
    // desktop rail
    '@media (min-width:1024px){',
    '.ch-nav{left:0;right:auto;top:0;bottom:0;height:auto;width:var(--ch-rail-w,84px);max-width:none;margin:0;flex-direction:column;justify-content:flex-start;gap:6px;padding:14px 8px 18px;border-radius:0;',
    'border:0;border-right:1px solid var(--ch-line,rgba(0,0,0,.08));box-shadow:none;background:var(--ch-glass-bg,rgba(255,255,255,.7))}',
    'html[data-theme="dark"] .ch-nav{box-shadow:none}',
    '.ch-nav.is-away{transform:translateX(-110%)}',
    '@keyframes ch-nav-in{from{transform:translateX(-100%);opacity:0}}',
    '.ch-nav__brand{display:flex;align-items:center;justify-content:center;width:46px;height:46px;margin:0 auto 14px;border-radius:15px;background:var(--ch-accent,#0a0a0a);color:var(--ch-accent-ink,#fff);',
    'font:600 21px/1 var(--ch-font-display,"Playfair Display",Georgia,serif);text-decoration:none;box-shadow:0 8px 18px -8px color-mix(in srgb,var(--ch-accent,#000) 70%,transparent)}',
    '.ch-tab{flex:none;height:64px;gap:5px;font-size:calc(11px * min(var(--ts, 1), 1.3))}',
    '.ch-tab__ic{width:48px;height:30px}',
    '.ch-tab:not([aria-current]):hover{background:color-mix(in srgb,var(--ch-text,#0a0a0a) 5%,transparent)}',
    '.ch-nav__pill,.ch-nav__ghost{border-radius:16px}',
    '.ch-tab--more{margin-top:auto}',
    '}',
    // more sheet grid
    '.ch-more__grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px 8px;padding:4px 0 8px}',
    '@media (min-width:480px){.ch-more__grid{grid-template-columns:repeat(5,minmax(0,1fr))}}',
    '.ch-more__item{display:flex;flex-direction:column;align-items:center;gap:8px;text-decoration:none;color:var(--ch-text,#0a0a0a);font:500 calc(12.5px * var(--ts, 1))/1.2 var(--ch-font-ui,Outfit,sans-serif);text-align:center;border-radius:16px;padding:4px 0;-webkit-tap-highlight-color:transparent}',
    '.ch-more__item:focus-visible{outline:none;box-shadow:var(--ch-focus)}',
    '.ch-more__tile{width:58px;height:58px;border-radius:18px;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(150deg,color-mix(in srgb,var(--c) 70%,#fff),var(--c) 70%);',
    'box-shadow:inset 0 -2px 0 rgba(0,0,0,.14),inset 0 1px 0 rgba(255,255,255,.3),0 8px 16px -8px color-mix(in srgb,var(--c) 80%,transparent);transition:transform .3s cubic-bezier(.34,1.4,.5,1)}',
    '.ch-more__tile svg{width:26px;height:26px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.2))}',
    '.ch-more__tile--app{background:none;box-shadow:none;border-radius:29%}',
    '.ch-more__item:hover .ch-more__tile{transform:translateY(-2px)}',
    '.ch-more__item:active .ch-more__tile{transform:scale(.9)}',
    '.ch-sheet.is-open .ch-more__item{animation:ch-more-in .45s cubic-bezier(.22,1,.36,1) both;animation-delay:calc(var(--i,0) * 22ms + 60ms)}',
    '@keyframes ch-more-in{from{opacity:0;transform:translateY(10px) scale(.94)}}',
    '.ch-more__me{display:flex;align-items:center;gap:12px;margin-top:14px;padding:12px 14px;border-radius:18px;background:var(--ch-surface-2,#f4f4f5);color:var(--ch-text);text-decoration:none}',
    '.ch-more__me b{display:block;font-weight:600;font-size:calc(15px * var(--ts, 1))}.ch-more__me small{display:block;color:var(--ch-muted);font-size:calc(12.5px * var(--ts, 1));margin-top:2px}',
    '.ch-more__me .ch-ic{margin-left:auto;color:var(--ch-faint)}',
    // swipe back
    '.ch-swipe{position:fixed;z-index:2147483300;left:0;top:50%;width:44px;height:44px;margin:-22px 0 0 -52px;border-radius:50%;display:flex;align-items:center;justify-content:center;pointer-events:none;',
    'background:var(--ch-glass-strong,rgba(255,255,255,.9));-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);color:var(--ch-text,#111);box-shadow:0 6px 20px rgba(0,0,0,.2);border:1px solid var(--ch-glass-border,rgba(0,0,0,.08));transition:background-color .15s,color .15s}',
    '.ch-swipe.is-ready{background:var(--ch-accent,#111);color:var(--ch-accent-ink,#fff)}',
    '.ch-swipe-shade{position:fixed;inset:0;z-index:2147483290;pointer-events:none;background:linear-gradient(90deg,rgba(0,0,0,.18),transparent 40%);opacity:0}',
    // fallback page transition (browsers without cross-document View Transitions)
    'html.ch-leaving body{opacity:0;transition:opacity .14s ease}',   /* no transform: it would unpin the fixed tab bar */
    // keep floating bits clear of the tab bar; the hub button is redundant next to Home
    'html[data-nav="on"] [onclick="returnToHub()"][title="Return to Hub"]{display:none!important}',
    'html[data-nav="on"] #bob-float:not(.in-header),html[data-nav="on"] #toast.fixed,html[data-nav="on"] .toast,html[data-nav="on"] #chowaniec-notify-card.at-bottom{translate:0 calc(-1 * var(--ch-nav-bottom,0px))}',
    '@media (min-width:1024px){html[data-nav="on"] #bob-float:not(.in-header){translate:var(--ch-rail-w,84px) 0}}',
    '@media print{.ch-nav,.ch-swipe{display:none!important}}'
  ].join('');

  function injectCss() {
    if (document.getElementById('ch-appnav-css')) return;
    var st = document.createElement('style');
    st.id = 'ch-appnav-css';
    st.textContent = CSS;
    (document.head || root).appendChild(st);
    // The More sheet and avatars use the shared design system; every rule in it is .ch-* scoped, so it is safe anywhere.
    if (!document.querySelector('link[href="/design.css"]')) {
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = '/design.css';
      (document.head || root).insertBefore(l, st);
    }
  }

  // ---------- routes ----------
  var TABS = [
    { id: 'home', label: 'Home', href: '/', icon: 'home' },
    { id: 'chats', label: 'Chats', href: '/messages/', icon: 'chats' },
    { id: 'games', label: 'Games', href: '/games/', icon: 'gamepad' },
    { id: 'calendar', label: 'Calendar', href: '/calendar/', icon: 'calendar' }
  ];
  var MORE = [
    { label: 'Ask Bob', href: '/ai/', icon: 'bot', c: '#7c3aed' },
    { label: 'Group chat', href: '/group/', icon: 'users', c: '#0d9488' },
    { label: 'Notes', href: '/notes/', icon: 'notes', c: '#d97706' },
    { label: 'Lists', href: '/lists/', icon: 'lists', c: '#16a34a' },
    { label: 'Content board', href: '/board/', icon: 'video', c: '#9333ea' },
    { label: 'Ambassadors', href: '/ambassadors/', icon: 'award', c: '#ea580c' },
    { label: 'Note Uploader', href: '/uploader/', icon: 'fileText', c: '#0f766e', unread: '/.netlify/functions/uploads?unread=1' },
    { label: 'Meet', href: '/meet/', icon: 'video', c: '#0284c7' },
    { label: 'Watch party', href: '/watch/', icon: 'tv', c: '#e11d48' },
    { label: 'Studio', href: '/studio/', icon: 'play', c: '#18181b' },
    { label: 'Trophies', href: '/trophies/', icon: 'trophy', c: '#ca8a04' },
    { label: 'Search', href: '/search/', icon: 'search', c: '#475569' },
    { label: 'Settings', href: '/settings/', icon: 'settings', c: '#52525b' },
    { label: 'Get the app', href: '/get-the-app/', icon: 'download', c: '#4f46e5' }
  ];
  // Vacation accounts (Sabina, Jerzy, Ela, Robert) only have the trip chat, their messages and settings.
  var LIMITED = !!(user() && user().limited);
  if (LIMITED) {
    TABS = [
      { id: 'trip', label: 'Trip chat', href: '/group/?room=vacation', icon: 'users' },
      { id: 'chats', label: 'Messages', href: '/messages/', icon: 'chats' },
      { id: 'settings', label: 'Settings', href: '/settings/', icon: 'settings' }
    ];
    MORE = [];
  }
  function activeTab() {
    if (LIMITED && /^\/settings(\/|$)/.test(path)) return 'settings';
    if (LIMITED && /^\/group(\/|$)/.test(path)) return 'trip';
    if (path === '/' || path === '') return 'home';
    if (/^\/(messages|group)(\/|$)/.test(path)) return 'chats';
    if (/^\/games(\/|$)/.test(path)) return 'games';
    if (/^\/calendar(\/|$)/.test(path)) return 'calendar';
    return 'more';
  }
  // Pages where the bar would get in the way.
  function immersive() {
    if (root.getAttribute('data-appnav') === 'off' || (document.body && document.body.hasAttribute('data-immersive'))) return true;
    if (/^\/group(\/|$)/.test(path)) return true;                         // a chat conversation
    if (/^\/games\/[^/]+/.test(path)) return true;                       // a game
    if (/^\/watch(\/|$)/.test(path) && location.search.length > 1) return true;   // a watch party
    if (/^\/offline/.test(path)) return true;
    if (/^\/meet(\/|$)/.test(path)) {                                     // Meet: only in the lobby, never in a call
      var lobby = document.getElementById('lobby-screen');
      return !lobby || lobby.classList.contains('hidden') || lobby.hidden || getComputedStyle(lobby).display === 'none';
    }
    return false;
  }

  // ---------- the bar ----------
  var nav = null, badge = null, forcedHidden = false, kbOpen = false, built = false;
  function tabHtml(t, on) {
    return '<a class="ch-tab" draggable="false" href="' + t.href + '" data-tab="' + t.id + '"' + (on ? ' aria-current="page"' : '') + '>' +
      '<span class="ch-tab__ic">' + layers(t.icon) + (t.id === 'chats' ? '<span class="ch-tab__badge" hidden></span>' : '') + '</span><span class="ch-tab__label">' + t.label + '</span></a>';
  }
  function layers(name) {
    return '<span class="ch-tab__o">' + icon(name, 23) + '</span><span class="ch-tab__f">' + solid(name) + '</span>';
  }
  function build() {
    if (built) return;
    built = true;
    injectCss();
    var act = activeTab();
    nav = document.createElement('nav');
    nav.className = 'ch-nav';
    nav.setAttribute('aria-label', 'Main');
    nav.hidden = true;
    nav.innerHTML = '<a class="ch-nav__brand" href="' + (LIMITED ? '/group/?room=vacation' : '/') + '" aria-label="Chowaniec home">C</a>' + TABS.map(function (t) { return tabHtml(t, t.id === act); }).join('') + (LIMITED ? '' :
      '<button type="button" class="ch-tab ch-tab--more' + (act === 'more' ? ' is-on' : '') + '" data-tab="more" aria-haspopup="dialog" aria-expanded="false"><span class="ch-tab__ic">' + layers('grid') + '</span><span class="ch-tab__label">More</span></button>');
    document.body.appendChild(nav);
    badge = nav.querySelector('.ch-tab__badge');
    nav.addEventListener('click', function (e) {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; return; }
      var a = e.target.closest('.ch-tab');
      if (!a) return;
      hap('light');
      if (a.dataset.tab !== 'more' && a.getAttribute('aria-current') !== 'page') movePill(a.dataset.tab, true);
      if (a.dataset.tab === 'more') { e.preventDefault(); openMore(); return; }
      // tapping the tab you're on scrolls to the top, like a native app
      if (a.getAttribute('aria-current') === 'page' && a.dataset.tab !== 'chats') {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
        return;
      }
      nav.querySelectorAll('.ch-tab').forEach(function (t) { t.removeAttribute('aria-current'); t.classList.remove('is-on'); });
      a.setAttribute('aria-current', 'page');
    });
    // (The tab bar used to slide up on the first page of a visit. It now just stays put: calmer and quicker.)
    setupPill(act);
    prefetchTabs();
    keepWarm();
  }

  // ---------- the highlight pill: tap a tab, or press and drag along the bar ----------
  // Like the Claude app: hold (or slide sideways) and the pill follows your finger, stretching as it moves; the page dims,
  // a bubble shows which tab you're over, and each icon fills in as the pill covers it. Let go and it snaps to the nearest
  // tab and opens it.
  var pill = null, ghost = null, bubble = null, dim = null, pillAt = null, suppressClick = false, drag = null, press = null;
  var horizontal = function () { return !(window.matchMedia && matchMedia('(min-width:1024px)').matches); };
  function tabs() { return Array.prototype.slice.call(nav.querySelectorAll('.ch-tab')); }
  function tabBox(el) {
    var n = nav.getBoundingClientRect(), r = el.getBoundingClientRect();
    var ix = horizontal() ? 3 : 6, iy = horizontal() ? 5 : 2;
    return { x: r.left - n.left + ix, y: r.top - n.top + iy, w: r.width - 2 * ix, h: r.height - 2 * iy, cx: r.left - n.left + r.width / 2 };
  }
  function place(el, x, y, w, h) { el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; el.style.width = w + 'px'; el.style.height = h + 'px'; }
  function setCover(id) { tabs().forEach(function (t) { t.style.setProperty('--c', t.dataset.tab === id ? '1' : '0'); }); }
  function movePill(id, animate) {
    if (!pill) return;
    pillAt = id;
    var el = nav.querySelector('.ch-tab[data-tab="' + id + '"]');
    if (!el || nav.hidden) { setCover(id); return; }
    var b = tabBox(el);
    if (!b.w) return;
    pill.classList.toggle('is-anim', !!animate && !reduced());
    place(pill, b.x, b.y, b.w, b.h);
    pill.style.opacity = '1';
    setCover(id);
  }
  function setupPill(act) {
    pill = document.createElement('span'); pill.className = 'ch-nav__pill'; pill.setAttribute('aria-hidden', 'true'); pill.style.opacity = '0';
    ghost = document.createElement('span'); ghost.className = 'ch-nav__ghost'; ghost.setAttribute('aria-hidden', 'true');
    bubble = document.createElement('span'); bubble.className = 'ch-nav__bubble'; bubble.setAttribute('aria-hidden', 'true');
    nav.insertBefore(ghost, nav.firstChild); nav.insertBefore(pill, nav.firstChild); nav.appendChild(bubble);
    pillAt = act;
    setCover(act);
    window.addEventListener('resize', function () { if (!drag) movePill(pillAt, false); });
    nav.addEventListener('contextmenu', function (e) { if (horizontal()) e.preventDefault(); });   // no link menu on a long press
    nav.addEventListener('dragstart', function (e) { e.preventDefault(); });                        // tabs are links: don't drag them away

    nav.addEventListener('pointerdown', function (e) {
      if (!horizontal() || drag || (e.pointerType === 'mouse' && e.button !== 0) || !e.target.closest('.ch-tab')) return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(function () { if (press) startDrag(); }, 260) };
    });
    nav.addEventListener('pointermove', function (e) {
      if (drag && e.pointerId === drag.id) { drag.fx = e.clientX - drag.left; drag.fy = e.clientY; return; }
      if (!press || e.pointerId !== press.id) return;
      var dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
      if (dx > 9 && dx > dy) { startDrag(); if (drag) drag.fx = e.clientX - drag.left; }
      else if (dy > 14) cancelPress();
    });
    var finish = function (e, cancelled) {
      if (press && e.pointerId === press.id) cancelPress();
      if (drag && e.pointerId === drag.id) endDrag(cancelled);
    };
    nav.addEventListener('pointerup', function (e) { finish(e, false); });
    nav.addEventListener('pointercancel', function (e) { finish(e, true); });
  }
  function cancelPress() { if (press) clearTimeout(press.timer); press = null; }
  function startDrag() {
    if (!press || drag) return;
    var p = press;
    cancelPress();
    var n = nav.getBoundingClientRect();
    var list = tabs().map(function (el) { return { el: el, id: el.dataset.tab, label: (el.querySelector('.ch-tab__label') || el).textContent, href: el.getAttribute('href'), b: tabBox(el) }; });
    if (!list.length) return;
    var from = list.filter(function (t) { return t.id === pillAt; })[0] || list[0];
    drag = { id: p.id, left: n.left, top: n.top, list: list, from: from.id, fx: p.x - n.left, fy: p.y, cx: from.b.cx, s: 0, t: performance.now(), near: null, raf: 0, menu: false, item: null };
    try { nav.setPointerCapture(p.id); } catch (err) { /* ignore */ }
    nav.classList.add('is-drag');
    pill.classList.remove('is-anim');
    place(ghost, from.b.x, from.b.y, from.b.w, from.b.h);
    ghost.classList.add('on');
    if (!dim) { dim = document.createElement('div'); dim.className = 'ch-nav-dim'; dim.setAttribute('aria-hidden', 'true'); document.body.appendChild(dim); }
    void dim.offsetWidth;
    dim.classList.add('on');
    root.classList.add('ch-nav-dragging');
    bubble.classList.add('on');
    suppressClick = true;
    hap('medium');
    drag.raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    var d = drag;
    if (!d) return;
    var dt = Math.max(1, now - d.t);
    d.t = now;
    var first = d.list[0].b, last = d.list[d.list.length - 1].b;
    var target = Math.max(first.cx - first.w * 0.25, Math.min(last.cx + last.w * 0.25, d.fx));
    var above = d.fy < d.top - 4;                                // finger has left the bar, upwards
    if (d.menu && above) target = d.near.b.cx;                   // in the More list: the pill stays on More
    var prev = d.cx;
    d.cx = reduced() ? target : d.cx + (target - d.cx) * Math.min(1, 0.32 * dt / 16.7);
    var v = Math.abs(d.cx - prev) / dt;                         // px per ms
    var want = reduced() ? 0 : Math.min(0.55, v * 0.28);
    d.s += (want - d.s) * 0.3;
    var base = d.list[0].b, w = base.w * (1 + d.s), h = base.h * (1 - d.s * 0.16);
    place(pill, d.cx - w / 2, base.y + (base.h - h) / 2, w, h);
    // how much of each tab the pill covers
    var l = d.cx - w / 2, r = d.cx + w / 2, near = d.list[0], best = Infinity;
    d.list.forEach(function (t) {
      var over = Math.max(0, Math.min(r, t.b.x + t.b.w) - Math.max(l, t.b.x)) / t.b.w;
      t.el.style.setProperty('--c', String(Math.min(1, over * 1.15).toFixed(3)));
      var dist = Math.abs(d.cx - t.b.cx);
      if (dist < best) { best = dist; near = t; }
    });
    if (d.menu && above) near = d.near;
    if (near !== d.near) {
      if (d.near) hap('light');
      d.near = near;
      bubble.textContent = near.label;
    }
    // Over More (and More has a list): open the list above it; it stays open while the finger is up in it.
    var wantMenu = near.id === 'more' && MORE.length && (above ? d.menu : true);
    if (wantMenu !== d.menu) { d.menu = wantMenu; showMenu(wantMenu); }
    if (d.menu) pickItem(above ? d.fy : null);
    bubble.classList.toggle('on', !d.menu);
    var bw = bubble.offsetWidth || 80, vw = document.documentElement.clientWidth;
    var bx = Math.max(bw / 2 + 8 - d.left, Math.min(vw - bw / 2 - 8 - d.left, d.fx));
    bubble.style.left = bx + 'px';
    d.raf = requestAnimationFrame(frame);
  }
  var menu = null, menuRows = [];
  function showMenu(on) {
    if (on) {
      if (!menu) {
        menu = document.createElement('div');
        menu.className = 'ch-nav__menu';
        menu.setAttribute('aria-hidden', 'true');
        menu.innerHTML = MORE.map(function (m, i) { return '<span data-i="' + i + '">' + esc(m.label) + '</span>'; }).join('');
        nav.appendChild(menu);
      }
      var more = nav.querySelector('.ch-tab[data-tab="more"]');
      var b = more ? tabBox(more) : null;
      // rows shrink a little on short screens so the whole list fits above the bar
      var row = Math.max(30, Math.min(38, Math.floor((nav.getBoundingClientRect().top - 24 - 12) / MORE.length)));
      menu.style.setProperty('--row', row + 'px');
      menu.style.right = b ? Math.max(0, nav.clientWidth - (b.x + b.w) - 3) + 'px' : '0px';
      void menu.offsetWidth;
      menu.classList.add('on');
      menuRows = Array.prototype.slice.call(menu.children);
      hap('light');
    } else if (menu) {
      menu.classList.remove('on');
      menuRows.forEach(function (r) { r.classList.remove('on'); });
      if (drag) drag.item = null;
    }
  }
  function pickItem(y) {
    var hit = null;
    if (y != null) {
      var mr = menu.getBoundingClientRect();
      var x = drag.fx + drag.left;
      if (x > mr.left - 40 && x < mr.right + 30) {
        menuRows.forEach(function (r) { var rr = r.getBoundingClientRect(); if (y >= rr.top - 3 && y < rr.bottom + 3) hit = r; });
        if (!hit && y < mr.top && y > mr.top - 30) hit = menuRows[0];
      }
    }
    var item = hit ? MORE[Number(hit.dataset.i)] : null;
    if (item !== drag.item) {
      if (item) hap('light');
      drag.item = item;
      menuRows.forEach(function (r) { r.classList.toggle('on', r === hit); });
    }
  }
  function endDrag(cancelled) {
    var d = drag;
    if (!d) return;
    drag = null;
    cancelAnimationFrame(d.raf);
    try { nav.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
    nav.classList.remove('is-drag');
    ghost.classList.remove('on');
    bubble.classList.remove('on');
    if (dim) dim.classList.remove('on');
    root.classList.remove('ch-nav-dragging');
    var item = !cancelled && d.menu ? d.item : null;
    showMenu(false);
    if (item) {                                                   // let go on a name in the More list
      movePill('more', true);
      setTimeout(function () { suppressClick = false; }, 450);
      hap('medium');
      setTimeout(function () { location.href = item.href; }, reduced() ? 0 : 200);
      return;
    }
    if (!cancelled && d.menu && d.fy < d.top - 4) cancelled = true;   // let go above the bar, but not on a name
    var to = cancelled || !d.near ? d.list.filter(function (t) { return t.id === d.from; })[0] : d.near;
    if (!to) return;
    movePill(to.id, true);
    setTimeout(function () { suppressClick = false; }, 450);
    if (cancelled || to.id === d.from) return;
    hap('medium');
    setTimeout(function () {
      if (to.id === 'more') { openMore(); return; }
      tabs().forEach(function (t) { t.removeAttribute('aria-current'); });
      to.el.setAttribute('aria-current', 'page');
      location.href = to.href;
    }, reduced() ? 0 : 230);
  }

  function update() {
    var signedIn = !!(user() && user().key);
    var show = signedIn && !forcedHidden && !immersive();
    root.setAttribute('data-nav', show ? 'on' : 'off');
    if (show) { var was = nav && !nav.hidden; build(); nav.hidden = false; if (!was) { movePill(pillAt, false); requestAnimationFrame(function () { movePill(pillAt, false); }); } }
    else if (nav) nav.hidden = true;
    if (nav) nav.classList.toggle('is-away', kbOpen);
    if (kbOpen && show) root.setAttribute('data-nav-kb', ''); else root.removeAttribute('data-nav-kb');
    if (show) startUnread(); else stopUnread();
  }

  // ---------- unread badge ----------
  var unreadTimer = null, unreadGone = false, lastUnread = null;
  function setUnread(n) {
    n = Math.max(0, Number(n) || 0);
    if (n !== lastUnread) { lastUnread = n; try { window.dispatchEvent(new CustomEvent('chowaniec-unread', { detail: { total: n } })); } catch (e) { /* ignore */ } }
    if (!badge) return;
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : String(n);
    var chats = nav && nav.querySelector('[data-tab="chats"]');
    if (chats) chats.setAttribute('aria-label', n ? 'Chats, ' + n + ' unread' : 'Chats');
  }
  function pollUnread() {
    var u = user();
    if (unreadGone || !u || !u.key || document.hidden) return;
    fetch('/.netlify/functions/unread', { headers: { 'X-Chowaniec-Key': u.key }, cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 404) { unreadGone = true; stopUnread(); setUnread(0); try { sessionStorage.setItem('ch_unread_404', String(Date.now())); } catch (e) { /* ignore */ } return null; }
        return r.ok ? r.json() : null;
      })
      .then(function (d) { if (d && typeof d.total === 'number') setUnread(d.total); })
      .catch(function () { /* offline: keep the last number */ });
  }
  function startUnread() {
    if (unreadTimer || unreadGone) return;
    try { var gone = Number(sessionStorage.getItem('ch_unread_404') || 0); if (gone && Date.now() - gone < 10 * 60 * 1000) { unreadGone = true; return; } } catch (e) { /* ignore */ }
    pollUnread();
    unreadTimer = setInterval(pollUnread, 20000);
  }
  function stopUnread() { clearInterval(unreadTimer); unreadTimer = null; }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && unreadTimer) pollUnread(); });

  // ---------- bottom sheet helper (design.css .ch-sheet) ----------
  var openSheets = [];
  function sheet(target) {
    var el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return null;
    if (el._chSheet) return el._chSheet;
    var panel = el.querySelector('.ch-sheet__panel') || el;
    var lastFocus = null, closeTimer = null;
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); api.close(); }
      else if (e.key === 'Tab') {
        var f = Array.prototype.filter.call(panel.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])'), function (n) { return n.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    var api = {
      el: el,
      isOpen: function () { return el.classList.contains('is-open'); },
      open: function () {
        clearTimeout(closeTimer);
        lastFocus = document.activeElement;
        el.hidden = false;
        el.style.removeProperty('--ch-drag');
        void el.offsetWidth;
        el.classList.add('is-open');
        document.addEventListener('keydown', onKey);
        if (openSheets.indexOf(api) < 0) openSheets.push(api);
        document.documentElement.style.overflow = 'hidden';
        setTimeout(function () { var f = panel.querySelector('[autofocus], a[href], button:not([disabled]), input'); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
        el.dispatchEvent(new CustomEvent('ch-sheet-open'));
      },
      close: function () {
        if (!el.classList.contains('is-open')) return;
        el.classList.remove('is-open');
        document.removeEventListener('keydown', onKey);
        openSheets = openSheets.filter(function (s) { return s !== api; });
        if (!openSheets.length) document.documentElement.style.overflow = '';
        closeTimer = setTimeout(function () { el.hidden = true; el.style.removeProperty('--ch-drag'); }, reduced() ? 0 : 380);
        if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        el.dispatchEvent(new CustomEvent('ch-sheet-close'));
      }
    };
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-sheet-close]')) api.close(); });
    // drag down to dismiss (from the handle, or anywhere when the panel is scrolled to the top)
    var startY = null, dy = 0, dragging = false;
    panel.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var fromHandle = !!e.target.closest('.ch-sheet__handle');
      if (!fromHandle && panel.scrollTop > 0) return;
      startY = e.touches[0].clientY; dy = 0; dragging = false;
    }, { passive: true });
    panel.addEventListener('touchmove', function (e) {
      if (startY == null) return;
      dy = e.touches[0].clientY - startY;
      if (!dragging && dy > 8) { dragging = true; el.classList.add('is-dragging'); }
      if (dragging) { el.style.setProperty('--ch-drag', Math.max(0, dy) + 'px'); if (e.cancelable) e.preventDefault(); }
    }, { passive: false });
    panel.addEventListener('touchend', function () {
      if (startY == null) return;
      startY = null;
      el.classList.remove('is-dragging');
      if (dragging && dy > 110) api.close(); else el.style.setProperty('--ch-drag', '0px');
      dragging = false;
    });
    el._chSheet = api;
    return api;
  }

  // ---------- "More" sheet ----------
  var moreSheet = null;
  // The detailed app icons live in /app-icons.js; until it has loaded, a plain coloured tile stands in.
  function appIcons() { return window.ChowaniecAppIcons || null; }
  function moreTile(m) {
    var AI = appIcons(), id = AI ? AI.forHref(m.href) : '';
    if (id) return '<span class="ch-more__tile ch-more__tile--app">' + AI.html(id) + '</span>';
    return '<span class="ch-more__tile" style="--c:' + m.c + '">' + icon(m.icon, 26) + '</span>';
  }
  function upgradeMoreTiles() {
    var el = document.getElementById('ch-more');
    if (!el || !appIcons()) return;
    MORE.forEach(function (m) {
      var tile = el.querySelector('.ch-more__item[href="' + m.href + '"] .ch-more__tile:not(.ch-more__tile--app)');
      if (!tile) return;
      var badge = tile.querySelector('.ch-badge'), tmp = document.createElement('div');
      tmp.innerHTML = moreTile(m);
      var fresh = tmp.firstChild;
      if (!fresh.classList.contains('ch-more__tile--app')) return;
      if (badge) { fresh.style.position = 'relative'; fresh.appendChild(badge); }
      tile.parentNode.replaceChild(fresh, tile);
    });
  }
  if (!appIcons()) {
    window.addEventListener('chowaniec-app-icons', upgradeMoreTiles);
    if (!document.querySelector('script[src$="/app-icons.js"]')) {
      var aiScript = document.createElement('script');
      aiScript.src = '/app-icons.js';
      aiScript.async = true;
      (document.head || root).appendChild(aiScript);
    }
  }
  function buildMore() {
    if (moreSheet) return moreSheet;
    injectCss();
    var u = user() || {};
    var el = document.createElement('div');
    el.className = 'ch-sheet ch-more';
    el.id = 'ch-more';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'ch-more-title');
    el.innerHTML = '<div class="ch-sheet__panel"><div class="ch-sheet__handle" aria-hidden="true"></div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px"><h2 class="ch-sheet__title" id="ch-more-title" style="margin:0">All apps</h2>' +
      '<button type="button" class="ch-iconbtn" data-sheet-close aria-label="Close">' + icon('x', 22) + '</button></div>' +
      '<div class="ch-more__grid">' + MORE.map(function (m, i) {
        var here = path.indexOf(m.href) === 0;
        return '<a class="ch-more__item" href="' + m.href + '" style="--i:' + i + '"' + (here ? ' aria-current="page"' : '') + '>' + moreTile(m) + '<span>' + esc(m.label) + '</span></a>';
      }).join('') + '</div>' +
      (u.name ? '<a class="ch-more__me" href="/settings/">' + avatar(u.name) + '<span><b>' + esc(u.name) + '</b><small>Profile, theme and notifications</small></span>' + icon('chevronRight', 18) + '</a>' : '') +
      (u.name && u.name !== 'Guest' ? '<button type="button" class="ch-more__me" data-feedback style="width:100%;border:0;font:inherit;text-align:left;cursor:pointer;margin-top:8px"><span class="ch-more__tile" style="--c:#7c3aed;width:40px;height:40px">' + icon('sparkles', 20) + '</span><span><b>Idea or problem?</b><small>Tell Gabriel, with a screenshot</small></span>' + icon('chevronRight', 18) + '</button>' : '') +
      '</div>';
    document.body.appendChild(el);
    moreSheet = sheet(el);
    var btn = function () { return nav && nav.querySelector('[data-tab="more"]'); };
    el.addEventListener('ch-sheet-open', function () { var b = btn(); if (b) { b.setAttribute('aria-expanded', 'true'); b.classList.add('is-on'); } movePill('more', true); });
    el.addEventListener('ch-sheet-close', function () { var b = btn(); if (b) { b.setAttribute('aria-expanded', 'false'); if (activeTab() !== 'more') b.classList.remove('is-on'); } if (!drag) movePill(activeTab(), true); });
    el.addEventListener('click', function (e) {
      if (e.target.closest('.ch-more__item')) hap('light');
      if (e.target.closest('[data-feedback]')) { hap('light'); moreSheet.close(); setTimeout(openFeedback, 320); }
    });
    // Tiles with an `unread` URL ({ unread }) get a count badge.
    MORE.forEach(function (m) {
      if (!m.unread || !u.key) return;
      fetch(m.unread, { headers: { 'X-Chowaniec-Key': u.key }, cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        var tile = d && d.unread > 0 && el.querySelector('.ch-more__item[href="' + m.href + '"] .ch-more__tile');
        if (!tile) return;
        tile.style.position = 'relative';
        tile.insertAdjacentHTML('beforeend', '<span class="ch-badge" style="position:absolute;top:-5px;right:-5px;box-shadow:0 0 0 2px var(--ch-surface)">' + (d.unread > 99 ? '99+' : d.unread) + '</span>');
        tile.parentNode.setAttribute('aria-label', m.label + ', ' + d.unread + ' new');
      }).catch(function () { /* no badge */ });
    });
    return moreSheet;
  }
  function openMore() { buildMore().open(); }
  // "Idea or problem?": /feedback.js is loaded the first time it's needed.
  function openFeedback(preset) {
    if (window.ChowaniecFeedback) return window.ChowaniecFeedback.open(preset);
    var s = document.createElement('script');
    s.src = '/feedback.js';
    s.onload = function () { if (window.ChowaniecFeedback) window.ChowaniecFeedback.open(preset); };
    document.head.appendChild(s);
  }
  function closeMore() { if (moreSheet) moreSheet.close(); }

  // ---------- on-screen keyboard ----------
  function isEditable(n) {
    if (!n || n.nodeType !== 1) return false;
    if (n.isContentEditable) return true;
    if (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT') return true;
    if (n.tagName !== 'INPUT') return false;
    return !/^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/i.test(n.type || 'text');
  }
  function setKb(on) { if (on === kbOpen) return; kbOpen = on; update(); }
  // The bar only steps aside while the keyboard really takes up the screen. Focus alone isn't enough:
  // a box can be focused and then removed (e.g. the passcode box closing by itself when a saved sign-in
  // kicks in), which never fires focusout, and that used to leave the bar hidden on that page.
  var tallest = window.innerHeight;
  function keyboardShowing() {
    tallest = Math.max(tallest, window.innerHeight);
    var vv = window.visualViewport;
    var visible = vv ? vv.height * (vv.scale || 1) : window.innerHeight;   // ignore pinch-zoom
    return window.innerHeight - visible > 150 || tallest - window.innerHeight > 150;
  }
  function typingNow() {
    var a = document.activeElement;
    return isEditable(a) && a.isConnected && !a.closest('.ch-sheet') && a.getClientRects().length > 0;
  }
  var kbCheck = null;
  function checkKb() {
    var on = typingNow() && keyboardShowing();
    setKb(on);
    clearInterval(kbCheck);
    if (on) kbCheck = setInterval(function () { if (!(typingNow() && keyboardShowing())) { clearInterval(kbCheck); setKb(false); } }, 2000);
  }
  if (coarse) {
    document.addEventListener('focusin', function () { setTimeout(checkKb, 350); });   // the keyboard takes a moment to open
    document.addEventListener('focusout', function () { setTimeout(checkKb, 120); });
    if (window.visualViewport) visualViewport.addEventListener('resize', checkKb);
    window.addEventListener('resize', checkKb);
    window.addEventListener('pageshow', checkKb);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkKb(); });
  }

  // ---------- swipe from the left edge to go back ----------
  function swipeAllowed() {
    if (!('ontouchstart' in window)) return false;
    if (path === '/' || /^\/games\/[^/]+/.test(path) || /^\/(meet|watch)(\/|$)/.test(path)) return false;
    var forced = null;
    try { forced = localStorage.getItem('chowaniec_swipeback'); } catch (e) { /* ignore */ }
    if (forced === '0') return false;
    if (forced === '1') return true;
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    return !ios || standalone;   // iOS Safari already has its own edge swipe
  }
  function setupSwipe() {
    if (!swipeAllowed()) return;
    var EDGE = 24, GO = 90;
    var sx = 0, sy = 0, st = 0, dx = 0, active = false, decided = false, chip = null, shade = null;
    function ensure() {
      if (chip) return;
      injectCss();
      chip = document.createElement('div'); chip.className = 'ch-swipe'; chip.setAttribute('aria-hidden', 'true'); chip.innerHTML = icon('chevronLeft', 22);
      shade = document.createElement('div'); shade.className = 'ch-swipe-shade';
      document.body.appendChild(shade); document.body.appendChild(chip);
    }
    function paint(x, animate) {
      var t = Math.min(1, x / GO);
      chip.style.transition = animate ? 'transform .25s cubic-bezier(.22,1,.36,1), opacity .2s' : 'none';
      shade.style.transition = animate ? 'opacity .25s' : 'none';
      chip.style.transform = 'translateX(' + Math.min(x * 0.7, 76) + 'px) scale(' + (0.6 + t * 0.4) + ')';
      chip.style.opacity = String(Math.min(1, t * 1.4));
      shade.style.opacity = String(t * 0.9);
      chip.classList.toggle('is-ready', x >= GO);
    }
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || openSheets.length) return;
      if (nav && nav.contains(e.target)) return;      // dragging along the tab bar is its own gesture
      var t = e.touches[0];
      if (t.clientX > EDGE) return;
      sx = t.clientX; sy = t.clientY; st = Date.now(); dx = 0; active = true; decided = false;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!active) return;
      var t = e.touches[0];
      dx = t.clientX - sx;
      var dy = t.clientY - sy;
      if (!decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        decided = true;
        if (Math.abs(dy) > Math.abs(dx) || dx < 0) { active = false; return; }
        ensure();
        chip.style.top = Math.max(60, Math.min(innerHeight - 60, sy)) + 'px';
      }
      if (e.cancelable) e.preventDefault();
      var wasReady = dx >= GO;
      paint(Math.max(0, dx), false);
      if (!wasReady && dx >= GO) hap('light');
    }, { passive: false });
    document.addEventListener('touchend', function () {
      if (!active) return;
      active = false;
      if (!decided || !chip) return;
      var fast = dx > 40 && dx / Math.max(1, Date.now() - st) > 0.6;
      if (dx >= GO || fast) {
        paint(GO, true);
        hap('medium');
        setTimeout(function () {
          var sameOrigin = document.referrer && document.referrer.indexOf(location.origin) === 0;
          if (history.length > 1 && sameOrigin) history.back(); else location.href = '/';
          setTimeout(function () { if (chip) paint(0, true); }, 600);
        }, 60);
      } else paint(0, true);
    });
    document.addEventListener('touchcancel', function () { if (active && chip) paint(0, true); active = false; });
    window.addEventListener('pageshow', function () { if (chip) paint(0, false); });
  }

  // ---------- page transitions fallback (no cross-document View Transitions) ----------
  function setupTransitions() {
    var crossDoc = 'CSSViewTransitionRule' in window;
    window.addEventListener('pageshow', function () { root.classList.remove('ch-leaving'); });
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target && a.target !== '_self' || a.hasAttribute('download') || a.getAttribute('rel') === 'external') return;
      var url;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin || /^(mailto|tel|sms|javascript):/.test(a.getAttribute('href') || '')) return;
      if (url.pathname === location.pathname && url.search === location.search) return;   // same page / hash link
      if (/\.(png|jpe?g|gif|webp|pdf|zip|mp4|mp3|webmanifest|json)$/i.test(url.pathname)) return;
      if (crossDoc || reduced()) return;                                                   // the browser animates it
      e.preventDefault();
      root.classList.add('ch-leaving');
      setTimeout(function () { location.href = url.href; }, 130);
      setTimeout(function () { root.classList.remove('ch-leaving'); }, 1500);
    });
  }

  // Warm up the tab pages so switching feels instant (prefetch only; nothing runs).
  // ---------- keep the server awake ----------
  // After a few quiet minutes the server parts behind each tab go to sleep, and the first request then waits about a
  // second while they wake up. While the app is open, give each of them a tiny knock every few minutes (signed out on
  // purpose, so it's answered straight away without reading anything), so tab switches find them awake.
  var WARM = ['group', 'calendar', 'account', 'unread', 'games', 'notes'], WARM_EVERY = 4 * 60 * 1000, warmWired = false;
  function knock() {
    if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
    if (navigator.connection && navigator.connection.saveData) return;
    if (!(window.getChowaniecUser && window.getChowaniecUser())) return;   // signed out: nothing to speed up
    var last = 0;
    try { last = Number(localStorage.getItem('chowaniec_warm_at')) || 0; } catch (e) { /* storage blocked */ }
    if (Date.now() - last < WARM_EVERY - 5000) return;   // another page (or tab) knocked a moment ago
    try { localStorage.setItem('chowaniec_warm_at', String(Date.now())); } catch (e) { /* ignore */ }
    WARM.forEach(function (fn) {
      try { fetch('/.netlify/functions/' + fn + '?warm=1', { credentials: 'omit', cache: 'no-store' }).catch(function () {}); } catch (e) { /* ignore */ }
    });
  }
  function keepWarm() {
    if (warmWired || location.protocol === 'file:') return;
    warmWired = true;
    setTimeout(knock, 1500);                       // after the page's own data has gone out
    setInterval(knock, WARM_EVERY);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') setTimeout(knock, 800); });
  }

  function prefetchTabs() {
    if (navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''))) return;
    try {
      if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
        var s = document.createElement('script');
        s.type = 'speculationrules';
        // Android (Chrome): the other tabs are quietly loaded ahead of time, so tapping one shows it instantly.
        // The group chat is left out (opening it marks messages as read).
        var urls = TABS.map(function (t) { return t.href; }).filter(function (h) { return h && h !== path && h !== '#' && !/^\/(group|meet)\//.test(h); });
        s.textContent = JSON.stringify({ prerender: [{ source: 'list', urls: urls, eagerness: 'eager' }] });
        document.head.appendChild(s);
      }
    } catch (e) { /* ignore */ }
  }

  // ---------- collapsing large-title headers (design.css .ch-header) ----------
  function initHeaders(scope) {
    (scope || document).querySelectorAll('.ch-header:not([data-ch-wired])').forEach(function (h) {
      h.setAttribute('data-ch-wired', '');
      var bar = h.querySelector('.ch-header__bar'), title = h.querySelector('.ch-header__title');
      if (!bar || !title) return;
      var check = function () {
        var collapsed = title.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom + 2;
        h.classList.toggle('is-collapsed', collapsed);
      };
      var ticking = false;
      window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; check(); }); } }, { passive: true });
      window.addEventListener('resize', check);
      check();
    });
  }

  // ---------- Chats tab: make sure the group chats are one tap away on /messages/ ----------
  function addGroupsToMessages() {
    if (!/^\/messages\/?$/.test(path)) return;
    var main = document.getElementById('main');
    var u = user();
    if (!main || !u || !u.key || document.getElementById('ch-groups') || document.querySelector('[data-ch-groups], #main a[href="/group/"], #main a[href^="/group/?room=everyone"]')) return;
    fetch('/.netlify/functions/group?rooms=1', { headers: { 'X-Chowaniec-Key': u.key }, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var rooms = d && d.rooms;
        if (!rooms || !rooms.length || document.getElementById('ch-groups')) return;
        var sec = document.createElement('section');
        sec.className = 'card';
        sec.id = 'ch-groups';
        sec.setAttribute('aria-labelledby', 'ch-groups-h');
        sec.innerHTML = '<h2 id="ch-groups-h">Group chats</h2>' + rooms.map(function (r) {
          return '<a class="dm-row" href="/group/?room=' + encodeURIComponent(r.id) + '"><span class="dm-av" style="background:' + colorFor(r.id) + '">' + icon('users', 22) + '</span>' +
            '<span class="dm-main"><span class="dm-name">' + esc(r.name) + '</span><br><span class="dm-last">' + esc(r.blurb || (r.count + ' people')) + '</span></span>' + icon('chevronRight', 18) + '</a>';
        }).join('');
        main.insertBefore(sec, main.firstChild);
      })
      .catch(function () { /* the DM list still works */ });
  }

  // ---------- start ----------
  function start() {
    injectCss();
    update();
    initHeaders();
    setupSwipe();
    setupTransitions();
    addGroupsToMessages();
    // Signed in later (passcode box) or Meet lobby opening/closing: look again.
    var tries = 0;
    var t = setInterval(function () { if ((user() && built) || ++tries > 60) clearInterval(t); update(); if (user()) addGroupsToMessages(); }, 1500);
    window.addEventListener('chowaniec-session', function () { update(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) update(); });
    var lobby = document.getElementById('lobby-screen');
    if (lobby && window.MutationObserver) new MutationObserver(update).observe(lobby, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  }

  window.ChowaniecUI = window.ChowaniecUI || {};
  Object.assign(window.ChowaniecUI, { icon: icon, avatar: avatar, colorFor: colorFor, sheet: sheet, initHeaders: initHeaders, esc: esc });
  window.ChowaniecOpenFeedback = openFeedback;
  window.ChowaniecNav = {
    show: function () { forcedHidden = false; update(); },
    hide: function () { forcedHidden = true; update(); },
    refresh: update,
    setUnread: setUnread,
    openMore: openMore,
    closeMore: closeMore
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
