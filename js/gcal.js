(function () {
  'use strict';
  var RA = window.RA = window.RA || {}, G = RA.gcal = {};
  var SCOPE_APP = G.SCOPE_APP = 'https://www.googleapis.com/auth/calendar.app.created';
  var SCOPE_EVENTS = G.SCOPE_EVENTS = 'https://www.googleapis.com/auth/calendar.events';
  var API = 'https://www.googleapis.com/calendar/v3';

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function gcalFetch(url, opts, token, onAuthExpired) {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers, { Authorization: 'Bearer ' + token });
    for (var n = 0; n <= 3; n++) {
      var r = await fetch(url, opts);
      if (r.status === 401) { if (onAuthExpired) onAuthExpired(); throw Error('auth'); }
      if (r.status !== 429 && r.status < 500) {
        var t = await r.text(), d;
        try { d = t ? JSON.parse(t) : {}; } catch (_) { d = t; }
        if (!r.ok) { var e = Error('HTTP ' + r.status); e.status = r.status; e.data = d; throw e; }
        return d;
      }
      if (n === 3) { var e2 = Error('HTTP ' + r.status); e2.status = r.status; throw e2; }
      var h = r.headers.get('Retry-After'), ms = h ? (isNaN(h) ? Math.max(0, new Date(h) - Date.now()) : +h * 1000) : 1000 * Math.pow(2, n);
      await sleep(Math.min(ms || 1000, 1000 * Math.pow(2, n)));
    }
  }
  G.gcalFetch = gcalFetch;

  G.requestCalendarAuth = function (clientId, includePrimary) {
    var state = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.raState = state;
    var scope = ['openid', 'email', 'https://www.googleapis.com/auth/drive.file', SCOPE_APP];
    if (includePrimary) scope.push(SCOPE_EVENTS);
    var q = new URLSearchParams({ client_id: clientId, response_type: 'token', redirect_uri: location.origin, scope: scope.join(' '), state: state, include_granted_scopes: 'true' });
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
  };

  G.ensureCalendar = async function (D, token, expired) {
    if (D.gcalCalendarId) return D.gcalCalendarId;
    var x = await gcalFetch(API + '/users/me/calendarList?maxResults=250', {}, token, expired);
    var c = (x.items || []).find(function (v) { return v.summary === 'Ruang Akhir'; });
    if (!c) c = await gcalFetch(API + '/calendars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ summary: 'Ruang Akhir', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }, token, expired);
    return D.gcalCalendarId = c.id;
  };

  function date(v) { return v instanceof Date ? v : new Date(v); }
  function item(k, type, x, d, title, desc) {
    var all = /^\d{4}-\d{2}-\d{2}$/.test(String(d)), s = all ? { date: String(d) } : { dateTime: date(d).toISOString() }, e;
    if (all) { var z = date(d); z.setDate(z.getDate() + 1); e = { date: z.toISOString().slice(0, 10) }; }
    else e = { dateTime: new Date(date(d).getTime() + 3600000).toISOString() };
    return { key: k, type: type, source: x, start: s, end: e, title: title || type, description: desc || '' };
  }
  G.buildItems = function (D) {
    var a = [], ts = D.tasks || [], gs = D.guide || [], p = D.profile && D.profile.sidang;
    var ens = RA.schema && RA.schema.ensureEntityId;
    ts.forEach(function (x, i) { if (!x.d && x.date) { var id = ens ? ens(x, 'task') : (x.id != null ? x.id : i); a.push(item('task:' + id, 'task', x, x.date, x.t || x.title || x.name, x.description || x.n || '')); } });
    gs.forEach(function (x, i) { if (x.date) { var id = ens ? ens(x, 'guide') : (x.id != null ? x.id : i); a.push(item('guide:' + id, 'guide', x, x.date, x.t || x.title || 'Bimbingan', x.description || x.n || '')); } });
    if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) a.push(item('sidang:main', 'sidang', D.profile, p, 'Sidang ' + (D.ta || 'Tugas Akhir'), 'Jadwal sidang dari Ruang Akhir'));
    return a;
  };
  G.detectConflicts = async function (D, token, it, expired) {
    var ids = [D.gcalCalendarId]; if (D.gcalIncludePrimaryConflict) ids.push('primary');
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      if (!ids[i]) continue;
      var q = new URLSearchParams({ timeMin: new Date(it.start.dateTime || it.start.date).toISOString(), timeMax: new Date(it.end.dateTime || it.end.date).toISOString(), singleEvents: 'true', maxResults: '50' });
      var x = await gcalFetch(API + '/calendars/' + encodeURIComponent(ids[i]) + '/events?' + q, {}, token, expired);
      (x.items || []).forEach(function (e) { if (!(e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.raKey === it.key)) out.push({ summary: e.summary || '(tanpa judul)', start: e.start, end: e.end, calendar: ids[i] }); });
    }
    return out;
  };

  G.syncAll = async function (D, token, expired) {
    var out = { created: 0, updated: 0, deleted: 0, pulled: 0, conflicts: 0, failed: 0, calendarId: null };
    if (!D.gcalSyncStatus || typeof D.gcalSyncStatus !== 'object') D.gcalSyncStatus = {};
    if (!D.gcalEventId || typeof D.gcalEventId !== 'object') D.gcalEventId = {};
    try {
      var cid = out.calendarId = await G.ensureCalendar(D, token, expired), items = G.buildItems(D), map = {};
      items.forEach(function (x) { map[x.key] = x; });
      var q = new URLSearchParams({ maxResults: '2500', showDeleted: 'false', privateExtendedProperty: 'raKey' });
      var got = await gcalFetch(API + '/calendars/' + encodeURIComponent(cid) + '/events?' + q, {}, token, expired);
      var remote = got.items || [];
      var rules = D.reminderRules && D.reminderRules.calendarMinutes || [1440, 60];
      var rem = rules.map(function (m) { return { method: 'popup', minutes: +m }; });
      var mode = D.gcalSyncMode || 'one-way';
      for (var i = 0; i < items.length; i++) {
        var it = items[i], prev = D.gcalSyncStatus[it.key] || {};
        try {
          var ev = remote.find(function (e) { return e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.raKey === it.key; });
          var body = { summary: it.title, description: it.description, start: it.start, end: it.end, reminders: { useDefault: false, overrides: rem }, extendedProperties: { private: { raKey: it.key, raType: it.type, raUpdatedAt: String(Date.now()) } } };
          var conflicts = await G.detectConflicts(D, token, it, expired);
          if (conflicts.length) out.conflicts++;
          if (ev && mode === 'two-way' && ev.updated && (!prev.lastSyncedAt || Date.parse(ev.updated) > Date.parse(prev.lastSyncedAt))) {
            if (it.type === 'sidang' && ev.start && ev.start.date) D.profile.sidang = ev.start.date;
            else if (typeof it.source === 'object' && it.source) {
              if (ev.summary) it.source.t = ev.summary;
              if (ev.start && ev.start.date) it.source.date = ev.start.date;
            }
            out.pulled++;
          }
          var r = ev
            ? await gcalFetch(API + '/calendars/' + encodeURIComponent(cid) + '/events/' + ev.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, token, expired)
            : await gcalFetch(API + '/calendars/' + encodeURIComponent(cid) + '/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, token, expired);
          D.gcalEventId[it.key] = r.id;
          D.gcalSyncStatus[it.key] = { status: conflicts.length ? 'conflict' : 'synced', lastSyncedAt: new Date().toISOString(), lastError: null, attempts: (prev.attempts || 0) + 1, eventId: r.id };
          ev ? out.updated++ : out.created++;
        } catch (err) {
          D.gcalSyncStatus[it.key] = { status: 'failed', lastSyncedAt: prev.lastSyncedAt || null, lastError: err.message, attempts: (prev.attempts || 0) + 1, eventId: prev.eventId || null };
          out.failed++;
        }
      }
      for (var j = 0; j < remote.length; j++) {
        var k = remote[j].extendedProperties && remote[j].extendedProperties.private && remote[j].extendedProperties.private.raKey;
        if (k && !map[k]) {
          await gcalFetch(API + '/calendars/' + encodeURIComponent(cid) + '/events/' + remote[j].id, { method: 'DELETE' }, token, expired);
          delete D.gcalEventId[k];
          delete D.gcalSyncStatus[k];
          out.deleted++;
        }
      }
      D.gcalConflictCount = out.conflicts;
    } catch (e) { out.failed++; out.error = e.message; }
    return out;
  };
  G.getSummary = function (D) {
    var map = (D && D.gcalSyncStatus && typeof D.gcalSyncStatus === 'object') ? D.gcalSyncStatus : {};
    var vals = Object.values(map), items = D ? G.buildItems(D).length : 0;
    var sum = { synced: 0, pending: 0, failed: 0, conflict: 0 };
    vals.forEach(function (v) { if (v && sum[v.status] !== undefined) sum[v.status]++; });
    if (items > vals.length) sum.pending += (items - vals.length);
    return sum;
  };
})();
