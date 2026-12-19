// Ambassador hub API (see ../lib/ambassadors-store.mjs).
// Family (signed in):
//   GET  ?month=YYYY-MM                         -> overview for that month (default: this month)
//   GET  ?id=<id>                               -> one ambassador with every month
//   POST { action: 'create', name, platform, handle, contact, notes, member, extra }   (heads)
//   POST { action: 'update', id, ...fields, active }                                    (heads)
//   POST { action: 'delete', id }                                                       (heads)
//   POST { action: 'toggle', id, month, task, done }    (heads, or the family member the ambassador is linked to)
//   POST { action: 'template', tasks: [{ id?, text }] } (heads)   POST { action: 'faq', markdown } (heads)
//   POST { action: 'reset-link', id }                   (heads)   -> { token }
// Personal link (no login):
//   GET  ?t=<token>                             -> { name, month, tasks, status, faq }
//   POST { t, action: 'toggle', task, done }    -> same
import { getUser, json } from '../lib/auth.mjs';
import {
  overview, detail, createAmbassador, updateAmbassador, deleteAmbassador, toggleTask, setTemplate, setFaq, resetToken, personal, personalTick
} from '../lib/ambassadors-store.mjs';

export default async (req) => {
  const url = new URL(req.url);
  try {
    let body = null;
    if (req.method === 'POST') {
      try { body = await req.json(); } catch (e) { return json(400, { error: 'Invalid request.' }); }
    } else if (req.method !== 'GET') return json(405, { error: 'Method not allowed' });

    // An ambassador's personal link works without a family sign-in.
    const token = url.searchParams.get('t') || (body && body.t);
    if (token) {
      if (req.method === 'GET') return json(200, await personal(String(token)));
      if (body.action !== 'toggle') return json(403, { error: 'Not allowed.' });
      return json(200, await personalTick(String(token), String(body.task || ''), !!body.done));
    }

    const user = await getUser(req);
    if (!user) return json(401, { error: 'Please sign in again.' });
    if (req.method === 'GET') {
      const id = url.searchParams.get('id');
      if (id) return json(200, { ambassador: await detail(user, id) });
      return json(200, await overview(user, url.searchParams.get('month')));
    }
    const id = String(body.id || '');
    switch (body.action) {
      case 'create': return json(200, { ambassador: await createAmbassador(user, body) });
      case 'update': return json(200, { ambassador: await updateAmbassador(user, id, body) });
      case 'delete': await deleteAmbassador(user, id); return json(200, { ok: true });
      case 'toggle': return json(200, { ambassador: await toggleTask(user, id, body.month, String(body.task || ''), !!body.done) });
      case 'template': return json(200, { template: await setTemplate(user, body.tasks) });
      case 'faq': return json(200, { faq: await setFaq(user, body.markdown) });
      case 'reset-link': return json(200, { token: await resetToken(user, id) });
      default: return json(400, { error: 'Unknown action.' });
    }
  } catch (e) {
    if (e && e.status) return json(e.status, { error: e.message });
    console.error('Ambassadors error:', e);
    return json(500, { error: 'Something went wrong. Please try again.' });
  }
};

export const config = { rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
