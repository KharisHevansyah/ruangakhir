(function () {
  'use strict';

  var SCHEMA_VERSION = 2;

  function getDeviceId() {
    var key = 'raDeviceId';
    try {
      var existing = localStorage.getItem(key);
      if (existing) return existing;
      var id = (window.crypto && typeof window.crypto.randomUUID === 'function')
        ? window.crypto.randomUUID()
        : 'ra-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      localStorage.setItem(key, id);
      return id;
    } catch (e) {
      return 'ra-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    }
  }

  function safeText(str, maxLen) {
    maxLen = Number.isFinite(maxLen) && maxLen >= 0 ? Math.floor(maxLen) : 500;
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
      .slice(0, maxLen);
  }

  function safeUrl(url) {
    if (url === null || url === undefined) return null;
    try {
      var value = String(url).trim();
      if (!value) return null;
      var parsed = new URL(value, window.location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return parsed.href;
    } catch (e) {
      return null;
    }
  }

  function ensureEntityId(item, prefix) {
    if (!item || typeof item !== 'object') return null;
    if (item.id !== null && item.id !== undefined && String(item.id).trim()) {
      item.id = String(item.id);
      return item.id;
    }
    var p = safeText(prefix || 'entity', 40) || 'entity';
    var id = (window.crypto && typeof window.crypto.randomUUID === 'function')
      ? window.crypto.randomUUID()
      : p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    item.id = p + '-' + id;
    return item.id;
  }

  function normalizeIsoDate(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    var parts = dateStr.split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (
      date.getUTCFullYear() !== parts[0] ||
      date.getUTCMonth() !== parts[1] - 1 ||
      date.getUTCDate() !== parts[2]
    ) return null;
    return dateStr;
  }

  function fallbackChecksum(text) {
    var hash = 5381;
    text = String(text);
    for (var i = 0; i < text.length; i++) {
      hash = ((hash << 5) + hash) ^ text.charCodeAt(i);
    }
    return ('00000000' + (hash >>> 0).toString(16)).slice(-8);
  }

  async function computeChecksum(text) {
    text = String(text == null ? '' : text);
    if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
      return fallbackChecksum(text);
    }
    try {
      var bytes = new TextEncoder().encode(text);
      var digest = await window.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    } catch (e) {
      return fallbackChecksum(text);
    }
  }

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (e) {
      return {};
    }
  }

  function exportableSnapshot(D) {
    var snapshot = clone(D && typeof D === 'object' ? D : {});
    var forbidden = /(^|)(token|secret|password|passwd|authorization|accessToken|refreshToken|clientSecret|apiKey)$/i;

    function clean(value) {
      if (!value || typeof value !== 'object') return value;
      if (Array.isArray(value)) return value.map(clean);
      Object.keys(value).forEach(function (key) {
        if (forbidden.test(key)) delete value[key];
        else value[key] = clean(value[key]);
      });
      return value;
    }

    return clean(snapshot);
  }

  function migrateData(raw) {
    var D = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var now = new Date().toISOString();
    var defaults = {
      tasks: [],
      files: [],
      guide: [],
      stages: [],
      journal: { name: '', link: '' },
      cats: ['Kuliah', 'Tugas akhir', 'Bimbingan', 'Administrasi'],
      mood: {},
      ob: true,
      owner: '',
      profile: { name: '', sid: '', uni: '', sidang: '' },
      req: { sidang: [], wisuda: [] },
      ta: 'Tugas Akhir',
      schemaVersion: SCHEMA_VERSION,
      updatedAt: now,
      gcalCalendarId: null,
      gcalSyncMode: 'one-way',
      gcalIncludePrimaryConflict: false,
      gcalSyncStatus: {},
      gcalEventId: {},
      reminderRules: {
        taskDays: [7, 3, 1],
        guideDays: [3, 1],
        sidangDays: [7, 3, 1],
        reqDays: [7, 3, 1],
        calendarMinutes: [1440, 60]
      },
      reminders: [],
      backups: [],
      weeklyGoals: [],
      journalEntries: [],
      syncMeta: {
        deviceId: getDeviceId(),
        lastSyncedAt: null,
        lastSyncedVersion: null,
        remoteModifiedTime: null,
        pendingChanges: [],
        conflicts: []
      }
    };

    Object.keys(defaults).forEach(function (key) {
      if (D[key] === undefined || D[key] === null) D[key] = clone(defaults[key]);
    });

    if (typeof D.schemaVersion !== 'number' || D.schemaVersion < SCHEMA_VERSION) {
      D.schemaVersion = SCHEMA_VERSION;
    }
    if (!D.updatedAt || isNaN(Date.parse(D.updatedAt))) D.updatedAt = now;
    if (D.gcalSyncMode !== 'one-way' && D.gcalSyncMode !== 'two-way') D.gcalSyncMode = 'one-way';
    if (!D.syncMeta || typeof D.syncMeta !== 'object' || Array.isArray(D.syncMeta)) {
      D.syncMeta = clone(defaults.syncMeta);
    }
    if (!D.syncMeta.deviceId) D.syncMeta.deviceId = getDeviceId();
    if (!Array.isArray(D.syncMeta.pendingChanges)) D.syncMeta.pendingChanges = [];
    if (!Array.isArray(D.syncMeta.conflicts)) D.syncMeta.conflicts = [];
    if (!D.profile || typeof D.profile !== 'object' || Array.isArray(D.profile)) {
      D.profile = { name: '', sid: '', uni: '', sidang: '' };
    }
    if (!D.req || typeof D.req !== 'object' || Array.isArray(D.req)) {
      D.req = { sidang: [], wisuda: [] };
    }
    if (!Array.isArray(D.req.sidang)) D.req.sidang = [];
    if (!Array.isArray(D.req.wisuda)) D.req.wisuda = [];
    if (!D.mood || typeof D.mood !== 'object' || Array.isArray(D.mood)) D.mood = {};

    return D;
  }

  function touchData(D, reason) {
    D = migrateData(D);
    D.updatedAt = new Date().toISOString();
    D.syncMeta.deviceId = getDeviceId();
    if (reason !== undefined && reason !== null) {
      D.syncMeta.pendingChanges.push({
        id: ensureEntityId({}, 'change'),
        reason: safeText(reason, 200),
        at: D.updatedAt
      });
    }
    return D;
  }

  window.RA = window.RA || {};
  window.RA.schema = {
    SCHEMA_VERSION: SCHEMA_VERSION,
    getDeviceId: getDeviceId,
    migrateData: migrateData,
    touchData: touchData,
    ensureEntityId: ensureEntityId,
    safeText: safeText,
    safeUrl: safeUrl,
    computeChecksum: computeChecksum,
    normalizeIsoDate: normalizeIsoDate,
    exportableSnapshot: exportableSnapshot
  };
})();
