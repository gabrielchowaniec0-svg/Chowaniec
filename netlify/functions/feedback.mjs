// "Idea or problem?" feedback (see ../lib/feedback-store.mjs).
//   POST { type: 'idea'|'problem'|'love', message, page, title, device, viewport, theme, screenshot?: data URL } -> { ok, id }
//   GET  ?img=<id>  -> the screenshot (JPEG/PNG). No sign-in: the id is long and random, and only appears in the inbox note.
import { getUser, json } from '../lib/auth.mjs';
import { saveFeedback, readImage } from '../lib/feedback-store.mjs';

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const img = await readImage(url.searchParams.get('img'));
    if (!img) return new Response('Not found', { status: 404 });
    return new Response(Buffer.from(img.data, 'base64'), {
      status: 200,
      headers: { 'Content-Type': img.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' }
    });
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const user = await getUser(req);
  if (!user || user.name === 'Guest') return json(401, { error: 'Please sign in again.' });
  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: 'Invalid request.' }); }
  try {
    const result = await saveFeedback(user, body, url.origin);
    return json(200, { ok: true, ...result });
  } catch (e) {
    if (e.status) return json(e.status, { error: e.message });
    console.error('Feedback failed:', e);
    return json(500, { error: 'Could not send it. Please try again.' });
  }
};

export const config = { rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
