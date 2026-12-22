// Chowaniec Group chat API.
//   Every request takes a room (?room=<id> or body.room); the default is 'everyone'.
//   GET ?rooms=1             -> { rooms }               the chats the caller is in
//   GET                      -> { messages }            latest 50, oldest first
//   GET ?since=<id>          -> { messages }            newer than id
//   GET ?before=<id>         -> { messages, hasMore }   up to 50 older
//   GET ?media=<mediaId>     -> image bytes (works with the sign-in cookie, for <img>)
//   GET ?thread=<id>         -> { root, replies }      a thread under one message
//   GET ?search=words&user=&from=&to=  -> { hits, complete }  search this chat's history
//   GET ?stickers=1          -> { stickers }
//   POST { action: 'sticker', id, replyTo? } | { action:'catchup' } -> { message } | { summary }
//   POST { text, thread: <rootId> }          -> { message }  a reply inside a thread
//   GET ?scheduled=1         -> { scheduled }           the caller's scheduled messages
//   POST { text, image?, replyTo? }          -> { message }  (notifies others; @AI gets a reply)
//   POST { action: 'poll', question, options: [..], multi?, replyTo? } -> { message }
//   POST { action: 'vote', id, option }      -> { message }   (tap again to take a vote back)
//   POST { action: 'closepoll', id }         -> { message }   (author or host)
//   POST { action: 'voice', audio (data URL), duration, replyTo? } -> { message }
//   POST { action: 'schedule', text, sendAt (ISO time), replyTo? } -> { scheduled }
//   POST { action: 'unschedule', id }        -> { ok }
//   POST { action: 'react', id, emoji }      -> { message }
//   POST { action: 'typing' } | { action: 'read', id }   -> { ok }
//   POST { action: 'pin', id } -> { pinned }   POST { action: 'unpin' } -> { pinned: null }
//   GET ?mutes=1 -> { mutes }   POST { action: 'mute', room, duration: '1h'|'8h'|'week'|'off' } -> { mutes }
//   POST { action: 'listened', id } -> { ok }   (you played a voice message)
//   GET ?stars=1 -> { stars }   POST { action: 'star', id } -> { starred }   (your saved messages)
//   DELETE ?id=<id>                          -> { ok }        (author or host)
//   GET ?gifs=1&q=&offset=                   -> { enabled, gifs }   GIPHY search (trending when q is empty)
//   POST { action: 'gif', id, text?, replyTo? }  -> { message }
//   GET ?videolimits=1                       -> { seconds, bytes }  how long/large your videos can be
//   POST { action: 'video-start', size, type, duration, width, height } -> { id, partBytes, parts }
//   PUT ?upload=<id>&part=<n>  (raw bytes)   -> { ok }        each part is partBytes long (the last one less)
//   POST { action: 'video-finish', upload, poster (JPEG data URL), text?, replyTo? } -> { message }
//   GET ?video=<id>  (Range: bytes=..)       -> 206 video bytes, at most one part per response
//   GET ?album=1                             -> { items, complete }  every photo and video in this chat, newest first
//   POST { action: 'announce', text }        -> { message }  (hosts) an announcement everyone ticks off
//   POST { action: 'ack', id }               -> { message }  "Got it"
//   POST { action: 'remind', id }            -> { message, reminded }  (the sender or a host) nudges whoever hasn't
// Every message GET also returns { presence, pinned } and marks the caller online.
import { getActiveUser, pausedReply, json } from '../lib/auth.mjs';
import {
  isMessageId, latest, since, before, getMessage, getImage, postMessage, deleteMessage,
  toggleReaction, touchPresence, setTyping, clearTyping, setRead, listPresence,
  getPinned, pinMessage, unpin, saveAudio, MAX_VOICE_SECONDS, buildPoll, votePoll, closePoll,
  scheduleMessage, listScheduled, cancelScheduled, nextScheduledAt, deliverDue,
  STICKERS, stickerById, threadRoot, listThread, searchMessages, getStarRefs, toggleStar, markListened, saveImage, listMedia, updateMessage
} from '../lib/group-store.mjs';
import { publishMessage } from '../lib/group-post.mjs';
import { wantsGameNight, planFromChat } from '../lib/game-night.mjs';
import { notifyMessage } from '../lib/group-store.mjs';
import { catchUpSummary } from '../lib/catch-up.mjs';
import { analyzeMessage } from '../lib/smart-message.mjs';
import { listDms, dmInfo } from '../lib/dm.mjs';
import { getMutes, setMute } from '../lib/user-settings.mjs';
import { isDmId, isRoomId } from '../lib/rooms.mjs';
import { createEvent, describeWhen } from '../lib/calendar-store.mjs';
import { resolveRoom, roomsFor, canAccessRoom, roomMembers } from '../lib/rooms.mjs';
import { sendPush } from '../lib/push.mjs';
import { getRemote } from '../lib/accounts.mjs';
import { isHiddenName } from '../lib/auth.mjs';
import { searchGifs, gifById } from '../lib/gifs.mjs';
import { videoLimits, startUpload, putPart, finishUpload, videoMeta, videoRange } from '../lib/video-store.mjs';

// Announcement notifications, in each person's app language.
async function pushAnnouncement(names, make, data) {
  const langs = await Promise.all(names.map(async (n) => { const r = await getRemote(n).catch(() => ({})); return r.language && r.language.value === 'pl' ? 'pl' : 'en'; }));
  let sent = 0;
  for (const lang of ['en', 'pl']) {
    const group = names.filter((n, i) => langs[i] === lang);
    if (group.length) sent += await sendPush(group, { ...data, title: make(lang) }, { kind: 'important' });
  }
  return sent;
}

const EMOJI = ['❤️', '👍', '😂', '😮', '😢', '🎉'];

export default async (req, context) => {
  const user = await getActiveUser(req);
  if (user && user.paused) return pausedReply();
  if (!user) return json(401, { error: 'Please sign in again.' });
  const url = new URL(req.url);

  try {
    if (req.method === 'GET' && url.searchParams.get('rooms')) return json(200, { rooms: roomsFor(user.name) });
    if (req.method === 'GET' && url.searchParams.get('mutes')) return json(200, { mutes: await getMutes(user.name) });
    if (req.method === 'GET' && url.searchParams.get('stars')) {
      const refs = await getStarRefs(user.name);
      const found = await Promise.all(refs.filter((r) => canAccessRoom(user.name, r.room)).map(async (r) => {
        const found = await getMessage(r.id, r.room);
        return found ? { ...found.message, room: r.room, starredAt: r.at } : null;
      }));
      return json(200, { stars: found.filter(Boolean) });
    }
    if (req.method === 'GET' && url.searchParams.get('dms')) return json(200, { dms: await listDms(user) });
    if (req.method === 'GET' && url.searchParams.get('gifs')) return json(200, await searchGifs(url.searchParams.get('q'), url.searchParams.get('offset')));
    if (req.method === 'GET' && url.searchParams.get('videolimits')) return json(200, videoLimits(user.name));
    if (req.method === 'PUT' && url.searchParams.get('upload')) {
      await putPart(user.name, url.searchParams.get('upload'), url.searchParams.get('part'), new Uint8Array(await req.arrayBuffer()));
      return json(200, { ok: true });
    }
    let body = null;
    if (req.method === 'POST') {
      try {
        body = await req.json();
      } catch (e) {
        return json(400, { error: 'Invalid request.' });
      }
    }
    const room = resolveRoom(req.method === 'POST' ? (body && body.room) : url.searchParams.get('room'), user);

    if (req.method === 'GET') {
      const mediaId = url.searchParams.get('media');
      if (mediaId) {
        const image = await getImage(mediaId);
        if (!image || !canAccessRoom(user.name, image.room)) return json(404, { error: 'Photo not found.' });
        const headers = { 'Content-Type': image.contentType, 'Cache-Control': 'private, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
        // Voice messages are played with range requests (Safari insists on them).
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
        if (range && (range[1] || range[2])) {
          const size = image.bytes.byteLength;
          let from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
          let to = range[1] && range[2] ? Number(range[2]) : size - 1;
          to = Math.min(to, size - 1);
          if (from > to || from >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
          return new Response(image.bytes.slice(from, to + 1), {
            status: 206,
            headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': String(to - from + 1) }
          });
        }
        return new Response(image.bytes, { headers });
      }
      const videoId = url.searchParams.get('video');
      if (videoId) {
        const meta = await videoMeta(videoId);
        if (!meta || !canAccessRoom(user.name, meta.room)) return json(404, { error: 'Video not found.' });
        const part = await videoRange(meta, videoId, req.headers.get('range'));
        return new Response(part.body, { status: part.status, headers: part.headers });
      }
      if (url.searchParams.get('stickers')) return json(200, { stickers: STICKERS });
      if (url.searchParams.get('album')) return json(200, await listMedia(room));
      if (url.searchParams.get('dminfo')) return json(200, { dm: dmInfo(user, room) });
      const threadId = url.searchParams.get('thread');
      if (threadId) {
        if (!isMessageId(threadId)) return json(400, { error: 'Invalid thread.' });
        return json(200, await listThread(threadId, room));
      }
      if (url.searchParams.get('search') !== null || url.searchParams.get('user') || url.searchParams.get('from')) {
        const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
        const result = await searchMessages(room, {
          q: (url.searchParams.get('search') || '').slice(0, 100),
          user: url.searchParams.get('user') || '',
          from: date(url.searchParams.get('from')), to: date(url.searchParams.get('to'))
        });
        return json(200, { hits: result.hits, complete: result.complete });
      }
      if (url.searchParams.get('scheduled')) return json(200, { scheduled: await listScheduled(user.name, room) });
      const sinceId = url.searchParams.get('since');
      const beforeId = url.searchParams.get('before');
      if ((sinceId && !isMessageId(sinceId)) || (beforeId && !isMessageId(beforeId))) {
        return json(400, { error: 'Invalid cursor.' });
      }
      // ?peek=1 (press and hold a chat in Messages): a quick look, so it doesn't count as being in the chat.
      if (!url.searchParams.get('peek')) await touchPresence(user.name, room);
      // Send any scheduled messages that are due (the once-a-minute scheduler also does this).
      context.waitUntil(nextScheduledAt().then((at) => (at != null && at <= Date.now() ? deliverDue(publishMessage) : null)).catch((e) => console.error('Scheduled check failed:', e.message)));
      const [page, presence, pinned] = await Promise.all([
        sinceId ? since(sinceId, 200, room).then((messages) => ({ messages }))
          : beforeId ? before(beforeId, 50, room)
            : latest(50, room).then((messages) => ({ messages })),
        listPresence(room),
        getPinned(room)
      ]);
      return json(200, { ...page, presence, pinned });
    }

    if (req.method === 'DELETE') {
      const id = url.searchParams.get('id') || '';
      const found = await getMessage(id, room);
      if (!found) return json(404, { error: 'Message not found.' });
      if (found.message.user !== user.name && !user.host) return json(403, { error: 'You can only delete your own messages.' });
      await deleteMessage(id, room);
      const pinned = await getPinned(room);
      if (pinned && pinned.id === id) await unpin(room);
      return json(200, { ok: true });
    }

    if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

    if (body.action === 'mute') {
      if (!canAccessRoom(user.name, String(body.room || ''))) return json(403, { error: 'You are not in that chat.' });
      return json(200, { mutes: await setMute(user.name, String(body.room), String(body.duration || '')) });
    }
    if (body.action === 'listened') {
      if (!isMessageId(body.id)) return json(400, { error: 'Invalid message.' });
      const message = await markListened(body.id, user.name, room);
      return json(200, { ok: !!message });
    }
    if (body.action === 'star') {
      if (!isMessageId(body.id)) return json(400, { error: 'Invalid message.' });
      if (!(await getMessage(body.id, room))) return json(404, { error: 'Message not found.' });
      return json(200, { starred: (await toggleStar(user.name, room, body.id)).starred });
    }
    if (body.action === 'typing') {
      await setTyping(user.name, room);
      return json(200, { ok: true });
    }
    if (body.action === 'read') {
      if (!isMessageId(body.id)) return json(400, { error: 'Invalid message.' });
      await setRead(user.name, body.id, room);
      return json(200, { ok: true });
    }
    if (body.action === 'pin') {
      const pinned = await pinMessage(String(body.id || ''), user.name, room);
      if (!pinned) return json(404, { error: 'Message not found.' });
      return json(200, { pinned });
    }
    if (body.action === 'unpin') {
      const pinned = await getPinned(room);
      if (pinned && pinned.pinnedBy !== user.name && !user.host) {
        return json(403, { error: 'Only the person who pinned it or a host can unpin.' });
      }
      await unpin(room);
      return json(200, { pinned: null });
    }

    if (body.action === 'poll') {
      const poll = buildPoll(body.question, body.options, body.multi);
      const message = await postMessage({
        author: user.name, room, text: `📊 ${poll.question}`, poll,
        replyTo: isMessageId(body.replyTo) ? body.replyTo : null
      });
      context.waitUntil(publishMessage(message));
      return json(200, { message });
    }
    if (body.action === 'announce') {
      if (!user.host) return json(403, { error: 'Only Victoria, Gabriel or Nicole can post an announcement.' });
      const text = String(body.text || '').trim();
      if (!text) return json(400, { error: 'Write the announcement first.' });
      const message = await postMessage({ author: user.name, room, text, important: true, announce: { acks: {} } });
      const to = roomMembers(room).filter((n) => n !== user.name);
      context.waitUntil(pushAnnouncement(to, (lang) => (lang === 'pl' ? `Ogłoszenie: ${user.name}` : `Announcement from ${user.name}`), {
        body: text.slice(0, 180), url: `/group/?room=${room}&msg=${message.id}`, tag: `announce-${message.id}`, requireInteraction: true, from: user.name
      }).catch((e) => console.error('Announcement push failed:', e.message)));
      return json(200, { message });
    }
    if (body.action === 'ack') {
      const message = await updateMessage(String(body.id || ''), room, (m) => {
        if (!m.announce || m.user === user.name || m.announce.acks[user.name]) return false;
        m.announce.acks[user.name] = Date.now();
      });
      if (!message || !message.announce) return json(404, { error: 'Announcement not found.' });
      return json(200, { message });
    }
    if (body.action === 'remind') {
      const found = await getMessage(String(body.id || ''), room);
      if (!found || !found.message.announce) return json(404, { error: 'Announcement not found.' });
      const a = found.message;
      if (a.user !== user.name && !user.host) return json(403, { error: 'Only the sender can send a reminder.' });
      if (a.announce.remindedAt && Date.now() - a.announce.remindedAt < 60000) return json(429, { error: 'A reminder just went out. Give it a minute.' });
      const waiting = roomMembers(room).filter((n) => n !== a.user && !a.announce.acks[n] && !isHiddenName(n));
      const message = await updateMessage(a.id, room, (m) => { m.announce.remindedAt = Date.now(); });
      const reminded = waiting.length ? await pushAnnouncement(waiting, (lang) => (lang === 'pl' ? `Przypomnienie: ${user.name}` : `Reminder from ${user.name}`), {
        body: a.text.slice(0, 180), url: `/group/?room=${room}&msg=${a.id}`, tag: `announce-${a.id}`, requireInteraction: true, from: user.name
      }) : 0;
      return json(200, { message: message || a, reminded, waiting });
    }
    if (body.action === 'vote') {
      const message = await votePoll(String(body.id || ''), user.name, String(body.option || ''), room);
      if (!message) return json(404, { error: 'Poll not found.' });
      return json(200, { message });
    }
    if (body.action === 'closepoll') {
      const message = await closePoll(String(body.id || ''), user.name, user.host, room);
      if (!message) return json(404, { error: 'Poll not found.' });
      return json(200, { message });
    }
    if (body.action === 'voice') {
      const duration = Math.round(Number(body.duration));
      if (!(duration >= 1)) return json(400, { error: 'That voice message is too short.' });
      if (duration > MAX_VOICE_SECONDS) return json(400, { error: 'Voice messages can be up to 5 minutes.' });
      const mediaId = await saveAudio(body.audio, room);
      const message = await postMessage({
        author: user.name, room, text: '🎤 Voice message',
        voice: { id: mediaId, duration, ...(String(body.transcript || '').trim() ? { transcript: String(body.transcript).trim().slice(0, 1000) } : {}) },
        replyTo: isMessageId(body.replyTo) ? body.replyTo : null
      });
      context.waitUntil(publishMessage(message));
      return json(200, { message });
    }
    if (body.action === 'gif') {
      const gif = await gifById(String(body.id || ''));
      const message = await postMessage({
        author: user.name, room, text: String(body.text || ''), gif,
        replyTo: isMessageId(body.replyTo) ? body.replyTo : null
      });
      await clearTyping(user.name, room);
      context.waitUntil(publishMessage(message));
      return json(200, { message });
    }
    if (body.action === 'video-start') {
      return json(200, await startUpload(user.name, room, body));
    }
    if (body.action === 'video-finish') {
      const video = await finishUpload(user.name, String(body.upload || ''), room);
      const poster = typeof body.poster === 'string' && body.poster.startsWith('data:image/') ? await saveImage(body.poster, room).catch(() => null) : null;
      const message = await postMessage({
        author: user.name, room, text: String(body.text || ''), video: { ...video, ...(poster ? { poster } : {}) },
        replyTo: isMessageId(body.replyTo) ? body.replyTo : null
      });
      await clearTyping(user.name, room);
      context.waitUntil(publishMessage(message));
      return json(200, { message });
    }
    if (body.action === 'sticker') {
      const sticker = stickerById(String(body.id || ''));
      if (!sticker) return json(400, { error: 'Unknown sticker.' });
      const message = await postMessage({
        author: user.name, room, text: `${sticker.emoji} ${sticker.label}`, sticker: sticker.id,
        replyTo: isMessageId(body.replyTo) ? body.replyTo : null
      });
      context.waitUntil(publishMessage(message));
      return json(200, { message });
    }
    if (body.action === 'catchup') {
      return json(200, await catchUpSummary(user, room, body.since));
    }
    if (body.action === 'schedule') {
      const scheduled = await scheduleMessage({ user: user.name, room, text: body.text, replyTo: body.replyTo, sendAt: body.sendAt });
      return json(200, { scheduled });
    }
    if (body.action === 'unschedule') {
      const ok = await cancelScheduled(user.name, String(body.id || ''));
      if (!ok) return json(404, { error: 'That scheduled message was already sent or cancelled.' });
      return json(200, { ok: true });
    }

    if (body.action === 'react') {
      if (!EMOJI.includes(body.emoji)) return json(400, { error: 'Unsupported reaction.' });
      const message = await toggleReaction(String(body.id || ''), user.name, body.emoji, room);
      if (!message) return json(404, { error: 'Message not found.' });
      return json(200, { message });
    }

    // Smart detect (plain rules, no AI): plans become calendar events and group questions become polls.
    let thread = null;
    if (body.thread) {
      if (!isMessageId(body.thread)) return json(400, { error: 'Invalid thread.' });
      await threadRoot(body.thread, room);
      thread = body.thread;
    }
    const aiGameNight = wantsGameNight(body.text) && /(^|[^\w])@(ai|agent|bob)\b/i.test(String(body.text || ''));
    const smart = body.smart === false || body.image || thread || isDmId(room) || aiGameNight ? null : analyzeMessage(body.text);
    if (smart && (smart.event || smart.polls.length)) {
      const posted = [];
      const replyTo = isMessageId(body.replyTo) ? body.replyTo : null;
      const pause = () => new Promise((r) => setTimeout(r, 3));   // keeps the messages in order
      if (smart.text) posted.push(await postMessage({ author: user.name, room, text: smart.text, replyTo }));
      if (smart.event) {
        try {
          const event = await createEvent(user, { ...smart.event, room }, { via: 'chat', notify: false });
          await pause();
          posted.push(await postMessage({
            author: 'Chowaniec', room, kind: 'system',
            text: `📅 ${user.name}’s plan was added to the calendar: ${event.title}, ${describeWhen(event)}`,
            link: { href: `/calendar/?event=${event.id}`, label: 'Open calendar' }
          }));
        } catch (e) {
          console.error('Smart event failed:', e.message);
        }
      }
      for (const poll of smart.polls) {
        await pause();
        const built = buildPoll(poll.question, poll.options, poll.multi);
        posted.push(await postMessage({ author: user.name, room, text: `📊 ${built.question}`, poll: built }));
      }
      await clearTyping(user.name, room);
      for (const m of posted) if (m.kind !== 'system') context.waitUntil(publishMessage(m));
      return json(200, { message: posted[0], messages: posted });
    }

    const message = await postMessage({
      author: user.name,
      room,
      text: body.text,
      image: body.image || null,
      thread,
      replyTo: isMessageId(body.replyTo) ? body.replyTo : null
    });
    await clearTyping(user.name, room);
    // "@AI let's do game night Friday at 7": the AI sets up a game night (event, poll and card) instead of a plain reply.
    if (message.mentions.includes('AI') && isRoomId(room) && !thread && wantsGameNight(message.text)) {
      context.waitUntil(notifyMessage(message).catch((e) => console.error('Notify failed:', e.message)).then(() => planFromChat(message)));
      return json(200, { message });
    }
    // Notifications and the AI's reply run after the response is sent.
    context.waitUntil(publishMessage(message));
    return json(200, { message });
  } catch (err) {
    if (err.status) return json(err.status, { error: err.message });
    console.error('Group chat error:', err);
    return json(500, { error: 'Something went wrong. Please try again.' });
  }
};

export const config = {
  // Generous: everyone at home shares one IP and each open chat polls every 3 seconds.
  rateLimit: { windowLimit: 600, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
