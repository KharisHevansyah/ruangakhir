(()=>{
  const w = window;
  const RA = w.RA || (w.RA = {});
  const A = RA.auto || (RA.auto = {});
  const def = {
    autoReminders: true,
    autoGcalSync: true,
    autoBackup: true,
    autoNotify: true,
    lastAutoBackupDate: '',
    lastAutoRunAt: '',
    lastGcalSyncAt: '',
    lastStatus: ''
  };
  let busy = false, running = false, timer, ready = false, fp = '', changeTimer, onUpdate;
  const today = () => new Date().toLocaleDateString('en-CA');
  const getD = () => (typeof D !== 'undefined' ? D : undefined);
  const getVal = n => ({
    token: typeof token !== 'undefined' ? token : undefined,
    folder: typeof folder !== 'undefined' ? folder : undefined,
    api: typeof api !== 'undefined' ? api : undefined,
    save: typeof save !== 'undefined' ? save : undefined,
    render: typeof render !== 'undefined' ? render : undefined,
    toast: typeof toast !== 'undefined' ? toast : undefined
  }[n]);
  const json = v => { try { return JSON.stringify(v); } catch { return ''; } };
  const fingerprint = d => json(['tasks', 'guide', 'profile', 'req', 'stages', 'journalEntries', 'weeklyGoals'].map(k => (k === 'profile' ? d.profile?.sidang : d[k])));
  const callSave = () => { const f = getVal('save'); if (typeof f === 'function') try { f(); } catch {} };
  const notify = () => { try { onUpdate && onUpdate(); } catch {} };
  const ensureSettings = d => {
    d.autoSettings = { ...def, ...(d.autoSettings || {}) };
    return d.autoSettings;
  };

  A.ensureSettings = ensureSettings;
  A.getBadgeCount = d => {
    if (!d) return 0;
    const r = Array.isArray(d.reminders) ? d.reminders : [];
    const now = Date.now();
    const due = r.filter(x => x && !x.done && !x.completed && !x.dismissed && new Date(x.dueAt || x.dueDate || x.date || x.due || 0).getTime() <= now).length;
    const q = RA.offline?.getStatus?.().queuedCount || 0;
    const g = RA.gcal?.getSummary?.(d)?.failed || 0;
    return due + q + g;
  };

  A.runAutoCycle = async trigger => {
    const d = getD();
    if (!d || busy || (Date.now() - (+d.autoSettings?.lastAutoRunAt || 0) < 3e4 && trigger !== 'manual')) return;
    busy = true;
    let changed = false, status = 'ok';
    try {
      const before = json(d);
      RA.schema?.migrateData?.(d);
      const s = ensureSettings(d);
      if (s.autoReminders) RA.automation?.generateReminders?.(d);
      if (s.autoNotify && w.Notification && Notification.permission === 'granted') RA.automation?.notifyDueReminders?.(d);
      if (!navigator.onLine) RA.offline?.enqueue?.({ id: 'auto-' + Date.now(), reason: trigger, snapshotUpdatedAt: d.updatedAt });
      const t = getVal('token');
      if (navigator.onLine && t && s.autoBackup && s.lastAutoBackupDate !== today()) {
        await RA.automation?.createBackup?.(d, { api: getVal('api'), folder: getVal('folder'), reason: 'auto-daily' });
        s.lastAutoBackupDate = today();
      }
      if (navigator.onLine && t && d.gcalCalendarId && s.autoGcalSync) {
        await RA.gcal?.syncAll?.(d, t, () => { const f = getVal('toast'); if (typeof f === 'function') f('Sesi Google habis, login lagi'); });
        s.lastGcalSyncAt = Date.now();
      }
      s.lastAutoRunAt = Date.now();
      s.lastStatus = status;
      changed = before !== json(d);
    } catch (e) {
      status = 'error: ' + (e && e.message ? e.message : 'gagal');
      const s = ensureSettings(d);
      s.lastAutoRunAt = Date.now();
      s.lastStatus = status;
      changed = true;
    } finally {
      busy = false;
      if (changed) callSave();
      notify();
    }
  };

  A.start = opts => {
    if (running) return A;
    running = true;
    onUpdate = opts?.onUpdate;
    const cycle = t => { if (document.body?.classList.contains('in') && getD()) A.runAutoCycle(t); };
    const check = () => {
      const d = getD();
      if (!d || !document.body?.classList.contains('in')) return;
      const n = fingerprint(d);
      if (!ready) { ready = true; fp = n; cycle('init'); }
      else if (n !== fp) {
        fp = n;
        clearTimeout(changeTimer);
        changeTimer = setTimeout(() => { fp = fingerprint(getD() || {}); cycle('change'); }, 8000);
      }
    };
    timer = setInterval(check, 2500);
    ['online', 'focus'].forEach(e => addEventListener(e, () => cycle('resume')));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) cycle('resume'); });
    navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.type === 'RA_SYNC_REQUEST') cycle('resume'); });
    navigator.serviceWorker?.register('/sw.js').then(r => r.sync?.register('ra-sync')).catch(() => {});
    check();
    return A;
  };

  w.RA.auto = A;
})();
