(function () {
  'use strict';

  var RA = window.RA = window.RA || {};
  var STORAGE_KEY = 'raOfflineQueue';
  var syncing = false;
  var lastFlushAt = null;
  var lastError = null;
  var listenersInitialized = false;
  var listenerOptions = {};
  var mergeArrays = ['tasks', 'guide', 'reminders', 'weeklyGoals', 'journalEntries', 'backups'];

  function safeReadQueue() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function safeWriteQueue(queue) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
      return true;
    } catch (e) {
      return false;
    }
  }

  function isOnline() {
    return navigator.onLine !== false;
  }

  function getQueue() {
    return safeReadQueue();
  }

  function enqueue(op) {
    if (!op || typeof op !== 'object') return false;
    var queue = safeReadQueue();
    var item = {
      id: op.id,
      reason: op.reason,
      snapshotUpdatedAt: op.snapshotUpdatedAt,
      queuedAt: op.queuedAt || new Date().toISOString()
    };
    var index = queue.findIndex(function (entry) {
      return entry && entry.id === item.id;
    });
    if (index >= 0) queue[index] = item;
    else queue.push(item);
    return safeWriteQueue(queue);
  }

  function clearQueue() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  async function flushQueue(saveRemoteFn) {
    if (syncing || !isOnline() || typeof saveRemoteFn !== 'function') {
      return { synced: 0, remaining: getQueue().length };
    }

    syncing = true;
    lastError = null;
    var synced = 0;

    try {
      var queue = getQueue();

      for (var i = 0; i < queue.length; i++) {
        if (!isOnline()) break;
        var op = queue[i];
        var success = false;
        var error = null;

        for (var attempt = 0; attempt < 3; attempt++) {
          try {
            await saveRemoteFn(op);
            success = true;
            break;
          } catch (err) {
            error = err;
            if (attempt < 2) await wait(Math.pow(2, attempt) * 1000);
          }
        }

        if (!success) {
          lastError = error || new Error('Failed to flush offline operation');
          break;
        }

        var current = getQueue();
        var position = current.findIndex(function (entry) {
          return entry && entry.id === op.id;
        });
        if (position >= 0) {
          current.splice(position, 1);
          safeWriteQueue(current);
        }
        synced++;
      }

      lastFlushAt = new Date().toISOString();
      return { synced: synced, remaining: getQueue().length };
    } finally {
      syncing = false;
    }
  }

  function timeValue(value) {
    if (value === undefined || value === null || value === '') return 0;
    var numeric = typeof value === 'number' ? value : Date.parse(value);
    return isNaN(numeric) ? 0 : numeric;
  }

  function detectConflict(localData, remoteData, remoteModifiedTime) {
    localData = localData || {};
    remoteData = remoteData || {};
    var localUpdatedAt = localData.updatedAt || null;
    var remoteUpdatedAt = remoteData.updatedAt || remoteModifiedTime || null;
    var localVersion = localData.syncMeta && localData.syncMeta.lastSyncedVersion;
    var remoteVersion = remoteData.syncMeta && remoteData.syncMeta.lastSyncedVersion;
    var keys = {};
    var allKeys = Object.keys(localData).concat(Object.keys(remoteData));

    allKeys.forEach(function (key) {
      if (key !== 'syncMeta' &&
          JSON.stringify(localData[key]) !== JSON.stringify(remoteData[key])) {
        keys[key] = true;
      }
    });

    var versionConflict = localVersion != null && remoteVersion != null &&
      String(localVersion) !== String(remoteVersion);
    var timeConflict = timeValue(localUpdatedAt) > 0 &&
      timeValue(remoteUpdatedAt) > 0 &&
      timeValue(localUpdatedAt) !== timeValue(remoteUpdatedAt);

    return {
      hasConflict: versionConflict || timeConflict || Object.keys(keys).length > 0,
      reason: versionConflict ? 'version-mismatch' :
        (timeConflict ? 'updatedAt-mismatch' :
          (Object.keys(keys).length ? 'data-mismatch' : null)),
      localUpdatedAt: localUpdatedAt,
      remoteUpdatedAt: remoteUpdatedAt,
      diffKeys: Object.keys(keys)
    };
  }

  function clone(value) {
    if (value === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
  }

  function mergeRecord(local, remote, conflicts) {
    if (!local || !remote || typeof local !== 'object' || typeof remote !== 'object') {
      return clone(local);
    }
    var result = {};
    var keys = Object.keys(local).concat(Object.keys(remote));
    var seen = {};
    var localTime = timeValue(local.updatedAt);
    var remoteTime = timeValue(remote.updatedAt);

    keys.forEach(function (key) {
      if (seen[key]) return;
      seen[key] = true;
      if (!(key in local)) result[key] = clone(remote[key]);
      else if (!(key in remote)) result[key] = clone(local[key]);
      else if (JSON.stringify(local[key]) === JSON.stringify(remote[key])) result[key] = clone(local[key]);
      else if (key === 'updatedAt') result[key] = localTime >= remoteTime ? local[key] : remote[key];
      else if (localTime !== remoteTime && (typeof local[key] !== 'object' || local[key] === null) &&
               (typeof remote[key] !== 'object' || remote[key] === null)) {
        result[key] = localTime >= remoteTime ? clone(local[key]) : clone(remote[key]);
      } else {
        result[key] = clone(local[key]);
        conflicts.push({ key: key, local: clone(local[key]), remote: clone(remote[key]) });
      }
    });
    return result;
  }

  function mergeData(localData, remoteData) {
    var local = clone(localData || {});
    var remote = clone(remoteData || {});
    var merged = {};
    var conflicts = [];
    var keys = Object.keys(local).concat(Object.keys(remote));
    var seen = {};

    keys.forEach(function (key) {
      if (seen[key]) return;
      seen[key] = true;
      var lv = local[key];
      var rv = remote[key];

      if (!(key in local)) merged[key] = clone(rv);
      else if (!(key in remote)) merged[key] = clone(lv);
      else if (mergeArrays.indexOf(key) >= 0 && Array.isArray(lv) && Array.isArray(rv)) {
        var lm = {};
        lv.forEach(function (item) { if (item && item.id != null) lm[item.id] = item; });
        var rm = {};
        rv.forEach(function (item) { if (item && item.id != null) rm[item.id] = item; });
        var ids = Object.keys(lm).concat(Object.keys(rm));
        var used = {};
        merged[key] = [];
        ids.forEach(function (id) {
          if (used[id]) return;
          used[id] = true;
          if (!lm[id]) merged[key].push(clone(rm[id]));
          else if (!rm[id]) merged[key].push(clone(lm[id]));
          else merged[key].push(mergeRecord(lm[id], rm[id], conflicts));
        });
      } else if (JSON.stringify(lv) === JSON.stringify(rv)) merged[key] = clone(lv);
      else if (typeof lv === 'object' && lv && !Array.isArray(lv) &&
               typeof rv === 'object' && rv && !Array.isArray(rv)) {
        merged[key] = mergeRecord(lv, rv, conflicts);
      } else {
        merged[key] = timeValue(local.updatedAt) >= timeValue(remote.updatedAt) ? clone(lv) : clone(rv);
      }
    });

    merged.syncMeta = merged.syncMeta || {};
    if (conflicts.length) {
      merged.syncMeta.conflicts = (merged.syncMeta.conflicts || []).concat(conflicts);
    }
    return merged;
  }

  function resolveConflict(localData, remoteData, strategy) {
    if (strategy === 'keep-local') return clone(localData || {});
    if (strategy === 'keep-remote') return clone(remoteData || {});
    return mergeData(localData, remoteData);
  }

  function initListeners(options) {
    if (listenersInitialized) return;
    listenersInitialized = true;
    listenerOptions = options || {};
    window.addEventListener('online', function () {
      if (typeof listenerOptions.onOnline === 'function') listenerOptions.onOnline();
      if (typeof listenerOptions.onSyncNeeded === 'function' && getQueue().length) {
        listenerOptions.onSyncNeeded(getQueue());
      }
    });
    window.addEventListener('offline', function () {
      if (typeof listenerOptions.onOffline === 'function') listenerOptions.onOffline();
    });
  }

  function getStatus() {
    return {
      online: isOnline(),
      queuedCount: getQueue().length,
      syncing: syncing,
      lastFlushAt: lastFlushAt,
      lastError: lastError
    };
  }

  RA.offline = {
    isOnline: isOnline,
    getQueue: getQueue,
    enqueue: enqueue,
    clearQueue: clearQueue,
    flushQueue: flushQueue,
    detectConflict: detectConflict,
    mergeData: mergeData,
    resolveConflict: resolveConflict,
    initListeners: initListeners,
    getStatus: getStatus
  };
})();
