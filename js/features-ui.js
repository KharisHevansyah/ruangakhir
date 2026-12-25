(() => {
  'use strict';

  const w = window;
  const R = w.RA || (w.RA = {});
  const $ = s => document.querySelector(s);
  const getD = () => (typeof D !== 'undefined' ? D : undefined);
  const getVal = n => {
    switch (n) {
      case 'D': return getD();
      case 'token': return typeof token !== 'undefined' ? token : undefined;
      case 'folder': return typeof folder !== 'undefined' ? folder : undefined;
      case 'api': return typeof api !== 'undefined' ? api : undefined;
      case 'save': return typeof save !== 'undefined' ? save : undefined;
      case 'render': return typeof render !== 'undefined' ? render : undefined;
      case 'toast': return typeof toast !== 'undefined' ? toast : undefined;
      case 'CLIENT_ID': return typeof CLIENT_ID !== 'undefined' ? CLIENT_ID : undefined;
      default: return w[n];
    }
  };
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (w.crypto && w.crypto.randomUUID ? w.crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
  const notify = x => { const f = getVal('toast'); if (typeof f === 'function') f(x); else alert(x); };
  const safe = u => { try { return R.schema?.safeUrl ? (R.schema.safeUrl(u) || '') : ''; } catch { return ''; } };
  const doSave = () => { const f = getVal('save'); if (typeof f === 'function') f(); };
  const doRender = () => { const f = getVal('render'); if (typeof f === 'function') f(); };

  const tabs = ['Otomatis', 'Kalender', 'Pengingat', 'Backup', 'Jurnal', 'AI'];
  const settingLabels = {
    autoReminders: 'Pengingat otomatis (H-7 / H-3 / H-1)',
    autoGcalSync: 'Sinkron Google Calendar otomatis',
    autoBackup: 'Backup harian otomatis ke Drive',
    autoNotify: 'Notifikasi HP/browser saat jatuh tempo'
  };
  const settingKeys = Object.keys(settingLabels);
  let activeTab = 'Otomatis';
  let mounted = false;

  const btn = (act, label, cls = '') => `<button type="button" class="${cls}" data-act="${act}">${label}</button>`;

  function mount() {
    if (mounted || $('#raAutoBtn')) return;
    mounted = true;

    const style = document.createElement('style');
    style.textContent = `
      #raAutoBtn{position:fixed;right:14px;bottom:calc(88px + env(safe-area-inset-bottom));z-index:40;min-height:44px;border:0;border-radius:999px;padding:0 16px;background:var(--p);color:#fff;font-weight:600;display:inline-flex;align-items:center;gap:8px;box-shadow:0 6px 18px rgb(18 15 43 / 28%);cursor:pointer}
      body:not(.in) #raAutoBtn{display:none!important}
      #raBadge{background:#d9433a;color:#fff;border-radius:999px;min-width:20px;height:20px;padding:0 6px;font-size:.72rem;line-height:20px;text-align:center}
      #raBadge:empty{display:none}
      @media(min-width:800px){#raAutoBtn{right:24px;bottom:24px}}
      #raAuto{position:fixed;inset:0;z-index:50;display:flex;align-items:flex-end;justify-content:center}
      #raAuto[hidden]{display:none}
      #raAuto .ra-back{position:absolute;inset:0;background:rgb(0 0 0 / 50%)}
      #raAuto .ra-sheet{position:relative;width:100%;max-width:560px;max-height:88dvh;overflow:auto;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:24px 24px 0 0;padding:16px 16px calc(24px + env(safe-area-inset-bottom));box-shadow:0 -10px 34px rgb(0 0 0 / 28%);display:grid;gap:12px}
      @media(min-width:800px){#raAuto{align-items:center}#raAuto .ra-sheet{border-radius:24px;max-height:84dvh}}
      #raAuto .ra-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
      #raAuto .ra-head h2{margin:0;font-size:1.15rem}
      #raAuto .ra-close{min-width:44px;min-height:44px;border-radius:50%;padding:0;font-size:1.4rem;line-height:1}
      #raAuto .ra-tabs{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch}
      #raAuto .ra-tabs button{flex:none;min-height:44px;white-space:nowrap;padding:0 14px;border-radius:999px;font-size:.9rem}
      #raAuto .ra-tabs button.on{background:var(--p);border-color:var(--p);color:#fff}
      #raAuto .ra-panel{display:grid;gap:10px}
      #raAuto .ra-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)}
      #raAuto .ra-row:last-child{border-bottom:0}
      #raAuto .ra-check{display:flex;align-items:center;gap:10px;min-height:44px;font-weight:400;cursor:pointer}
      #raAuto .ra-check input{width:22px;height:22px;min-height:0;accent-color:var(--p)}
      #raAuto .ra-actions{display:flex;flex-wrap:wrap;gap:8px}
      #raAuto .ra-actions button{min-height:44px}
      #raAuto .ra-note{font-size:.85rem;color:var(--mut);margin:0;padding:10px 12px;border-radius:14px;background:var(--bg);border:1px solid var(--line)}
      #raAuto .ra-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
      #raAuto .ra-list li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:12px;background:var(--bg);border:1px solid var(--line);font-size:.9rem}
      #raAuto pre{margin:0;white-space:pre-wrap;font-size:.82rem;padding:10px;border-radius:12px;background:var(--bg);border:1px solid var(--line)}
      #raAuto form{display:grid;gap:8px}
      #raAuto input,#raAuto select,#raAuto textarea{width:100%;min-height:44px}
    `;
    document.head.appendChild(style);

    const wrap = document.createElement('div');
    wrap.innerHTML = `<button id="raAutoBtn" type="button" aria-label="Buka panel automasi">⚡ Automasi<span id="raBadge"></span></button><div id="raAuto" hidden><div class="ra-back" data-close></div><section class="ra-sheet" role="dialog" aria-modal="true" aria-labelledby="raTitle"><div class="ra-head"><h2 id="raTitle">Automasi Ruang Akhir</h2><button type="button" class="ra-close" data-close aria-label="Tutup">×</button></div><div id="raAutoBody"></div></section></div>`;
    document.body.append(...wrap.childNodes);

    $('#raAutoBtn').addEventListener('click', ui.open);
    $('#raAuto').addEventListener('click', onClick);
    $('#raAuto').addEventListener('change', onChange);
    $('#raAuto').addEventListener('submit', onSubmit);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#raAuto').hidden) ui.close(); });
  }

  function view(tab, d) {
    if (tab === 'Otomatis') {
      const s = R.auto?.ensureSettings ? R.auto.ensureSettings(d) : (d.autoSettings || {});
      const os = R.offline?.getStatus?.() || {};
      const last = s.lastAutoRunAt ? new Date(Number(s.lastAutoRunAt) || s.lastAutoRunAt).toLocaleString('id-ID') : 'Belum pernah';
      return `
        <p class="ra-note">Status: <b>${os.online === false ? 'Offline' : 'Online'}</b> · Antrean offline: <b>${os.queuedCount || 0}</b><br>Terakhir jalan otomatis: ${esc(last)} (${esc(s.lastStatus || 'siap')})</p>
        ${settingKeys.map(k => `<label class="ra-check"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><span>${settingLabels[k]}</span></label>`).join('')}
        <div class="ra-actions">${btn('run', 'Jalankan Semua Sekarang', 'pri')}</div>
      `;
    }
    if (tab === 'Kalender') {
      const gs = R.gcal?.getSummary?.(d) || { synced: 0, pending: 0, failed: 0, conflict: 0 };
      const mode = d.gcalSyncMode || 'one-way';
      return `
        <p class="ra-note">Kalender: <b>${d.gcalCalendarId ? 'Terhubung' : 'Belum terhubung'}</b><br>Synced: ${gs.synced || 0} · Pending: ${gs.pending || 0} · Konflik: ${gs.conflict || 0} · Gagal: ${gs.failed || 0}</p>
        <label>Mode Sinkronisasi<select id="raSyncMode"><option value="one-way" ${mode === 'one-way' ? 'selected' : ''}>1 arah (Dashboard → Kalender)</option><option value="two-way" ${mode === 'two-way' ? 'selected' : ''}>2 arah (Dashboard ↔ Kalender)</option></select></label>
        <label class="ra-check"><input id="raPrimaryConflict" type="checkbox" ${d.gcalIncludePrimaryConflict ? 'checked' : ''}><span>Deteksi konflik di kalender utama</span></label>
        <div class="ra-actions">${btn('connect', 'Hubungkan Kalender', 'pri')}${btn('sync', 'Sinkron Sekarang')}</div>
      `;
    }
    if (tab === 'Pengingat') {
      const items = (d.reminders || []).filter(x => x && !x.done).slice(0, 15);
      return `
        <div class="ra-actions">${btn('notify', 'Aktifkan Notifikasi HP', 'pri')}${btn('digest', 'Rekap Mingguan')}</div>
        <ul class="ra-list">${items.map(x => `<li><span>${esc(x.title || x.t || 'Pengingat')}</span><small>${esc(x.dueAt || x.dueDate || '')}</small></li>`).join('') || '<li><span>Belum ada pengingat aktif.</span></li>'}</ul>
        <pre id="raDigest" hidden></pre>
      `;
    }
    if (tab === 'Backup') {
      const list = Array.isArray(d.backups) ? d.backups : [];
      return `
        <div class="ra-actions">${btn('drive', 'Backup ke Drive', 'pri')}${btn('export', 'Export Logbook A4')}</div>
        <ul class="ra-list">${list.map((x, i) => `<li><span>${esc(x.createdAt || x.date || ('Backup ' + (i + 1)))} · ${esc(x.reason || '')}</span>${btn('restore:' + i, 'Restore')}</li>`).join('') || '<li><span>Belum ada cadangan tersimpan.</span></li>'}</ul>
      `;
    }
    if (tab === 'Jurnal') {
      const ts = R.automation?.getRequirementTemplates?.() || [];
      const je = Array.isArray(d.journalEntries) ? d.journalEntries : [];
      const wg = Array.isArray(d.weeklyGoals) ? d.weeklyGoals : [];
      return `
        <div class="ra-actions">
          <select id="raTpl"><option value="">Pilih template syarat kampus</option>${ts.map(x => `<option value="${esc(x.key || x.id)}">${esc(x.label || x.name || x.key)}</option>`).join('')}</select>
          ${btn('applyTpl', 'Terapkan Template')}
        </div>
        <form id="raJournalForm">
          <input name="title" placeholder="Judul artikel / naskah" required>
          <input name="journalName" placeholder="Nama jurnal tujuan">
          <select name="status"><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="revision">Revisi</option><option value="loa">LoA</option><option value="published">Terbit</option></select>
          <input name="deadline" type="date">
          <input name="link" placeholder="Tautan (https://...)">
          <button type="submit" class="pri">Tambah Jurnal</button>
        </form>
        <ul class="ra-list">${je.map((x, i) => `<li><span><b>${esc(x.title)}</b><small>${esc(x.journalName || '')} · ${esc(x.status || 'draft')}${x.deadline ? ' · ' + esc(x.deadline) : ''}</small>${x.link ? `<a href="${esc(safe(x.link))}" target="_blank" rel="noopener">Tautan</a>` : ''}</span>${btn('delJournal:' + i, '×')}</li>`).join('')}</ul>
        <form id="raGoalForm">
          <input name="title" placeholder="Target mingguan (mis: Revisi Bab 2)" required>
          <input name="target" type="number" min="1" value="1" placeholder="Target angka">
          <button type="submit">Tambah Target</button>
        </form>
        <ul class="ra-list">${wg.map((x, i) => `<li><span>${esc(x.title)} (${x.completed || 0}/${x.target || 1})</span>${btn('goal:' + i, '+1')}</li>`).join('')}</ul>
      `;
    }
    return `
      <textarea id="raAiText" rows="4" placeholder="Tempel catatan revisi bimbingan di sini..."></textarea>
      <div class="ra-actions">${btn('extract', 'Ekstrak Action Items', 'pri')}${btn('addTasks', 'Tambah ke Tugas')}</div>
      <div id="raAiCandidates" class="ra-panel"></div>
    `;
  }

  function refresh() {
    mount();
    const d = getD();
    const badge = $('#raBadge');
    if (badge) {
      const n = d && R.auto?.getBadgeCount ? R.auto.getBadgeCount(d) : 0;
      badge.textContent = n > 0 ? String(n) : '';
    }
    const body = $('#raAutoBody');
    if (!body || $('#raAuto').hidden) return;
    if (!d) {
      body.innerHTML = '<p class="ra-note">Masuk terlebih dahulu untuk memakai fitur automasi.</p>';
      return;
    }
    body.innerHTML = `<div class="ra-tabs">${tabs.map(t => `<button type="button" data-tab="${t}" class="${t === activeTab ? 'on' : ''}">${t}</button>`).join('')}</div><div class="ra-panel">${view(activeTab, d)}</div>`;
  }

  function onChange(e) {
    const d = getD();
    if (!d) return;
    const t = e.target;
    if (t.matches('[data-set]')) {
      const s = R.auto?.ensureSettings ? R.auto.ensureSettings(d) : (d.autoSettings = d.autoSettings || {});
      s[t.dataset.set] = t.checked;
      doSave();
      notify('Pengaturan otomatis disimpan');
    } else if (t.id === 'raSyncMode') {
      d.gcalSyncMode = t.value;
      doSave();
    } else if (t.id === 'raPrimaryConflict') {
      d.gcalIncludePrimaryConflict = t.checked;
      doSave();
    }
  }

  async function onClick(e) {
    const el = e.target.closest('[data-close],[data-tab],[data-act]');
    if (!el) return;
    if (el.hasAttribute('data-close')) { ui.close(); return; }
    if (el.dataset.tab) { activeTab = el.dataset.tab; refresh(); return; }
    const act = el.dataset.act;
    const d = getD();
    if (!d) return;
    try {
      if (act === 'run') {
        notify('Menjalankan automasi...');
        await R.auto?.runAutoCycle?.('manual');
        notify('Automasi selesai');
      } else if (act === 'connect') {
        const cid = getVal('CLIENT_ID');
        if (!cid) { notify('CLIENT_ID belum diisi di config.js'); return; }
        R.gcal?.requestCalendarAuth?.(cid, !!d.gcalIncludePrimaryConflict);
        return;
      } else if (act === 'sync') {
        const tok = getVal('token');
        if (!tok) { notify('Login Google dulu sebelum sinkron kalender'); return; }
        notify('Menyinkronkan kalender...');
        const r = await R.gcal?.syncAll?.(d, tok, () => notify('Sesi Google habis, login lagi'));
        if (r) {
          R.schema?.touchData?.(d, 'calendar-sync');
          doSave();
          notify(`Sinkron selesai: ${r.created || 0} baru, ${r.updated || 0} update, ${r.failed || 0} gagal`);
        }
      } else if (act === 'notify') {
        if (w.Notification && Notification.permission === 'default') await Notification.requestPermission();
        R.automation?.notifyDueReminders?.(d);
        notify(w.Notification?.permission === 'granted' ? 'Notifikasi aktif' : 'Izin notifikasi belum diberikan');
      } else if (act === 'digest') {
        const res = R.automation?.buildWeeklyDigest?.(d);
        const pre = $('#raDigest');
        if (pre && res) { pre.hidden = false; pre.textContent = res.markdown || ''; }
        return;
      } else if (act === 'drive') {
        if (!getVal('token')) { notify('Login Google Drive dulu untuk backup'); return; }
        await R.automation?.createBackup?.(d, { api: getVal('api'), folder: getVal('folder'), reason: 'manual' });
        doSave();
        notify('Backup tersimpan ke Google Drive');
      } else if (act === 'export') {
        R.automation?.openPrintableLogbook?.(d);
        return;
      } else if (act.startsWith('restore:')) {
        const item = d.backups?.[+act.split(':')[1]];
        if (!item || !confirm('Ganti data saat ini dengan backup tersebut?')) return;
        const snap = await R.automation?.restoreBackup?.(item.id || item.driveFileId, { api: getVal('api') });
        if (snap) {
          Object.keys(d).forEach(k => delete d[k]);
          Object.assign(d, snap);
          doSave();
          doRender();
          notify('Data dipulihkan dari backup');
        }
      } else if (act === 'applyTpl') {
        const key = $('#raTpl')?.value;
        if (!key) { notify('Pilih template dulu'); return; }
        R.automation?.applyTemplate?.(d, key);
        doSave();
        doRender();
        notify('Template syarat diterapkan');
      } else if (act === 'delJournal:' + act.split(':')[1]) {
        d.journalEntries.splice(+act.split(':')[1], 1);
        doSave();
      } else if (act.startsWith('goal:')) {
        const g = d.weeklyGoals[+act.split(':')[1]];
        if (g) { g.completed = (Number(g.completed) || 0) + 1; doSave(); }
      } else if (act === 'extract') {
        const txt = $('#raAiText')?.value || '';
        const list = await R.automation?.extractActionItems?.(txt, { workerUrl: (w.RA_CONFIG && w.RA_CONFIG.workerUrl) || '' }) || [];
        const box = $('#raAiCandidates');
        box.dataset.items = JSON.stringify(list);
        box.innerHTML = list.map((it, i) => `<label class="ra-check"><input type="checkbox" data-cand="${i}" checked><span>${esc(it.title || it.t || it)}${it.dueDate ? ' · ' + esc(it.dueDate) : ''}</span></label>`).join('') || '<p class="ra-note">Tidak ada action item ditemukan.</p>';
        return;
      } else if (act === 'addTasks') {
        const box = $('#raAiCandidates');
        const list = JSON.parse(box?.dataset.items || '[]');
        d.tasks = Array.isArray(d.tasks) ? d.tasks : [];
        let added = 0;
        box.querySelectorAll('input[data-cand]:checked').forEach(cb => {
          const it = list[+cb.dataset.cand];
          if (!it) return;
          d.tasks.push({ id: uid(), t: it.title || it.t || String(it), date: it.dueDate || '', d: false });
          added++;
        });
        if (added) { doSave(); doRender(); notify(`${added} tugas ditambahkan`); }
        return;
      }
      refresh();
    } catch (err) {
      notify(err?.message || 'Operasi gagal');
    }
  }

  function onSubmit(e) {
    const form = e.target;
    if (form.id !== 'raJournalForm' && form.id !== 'raGoalForm') return;
    e.preventDefault();
    const d = getD();
    if (!d) return;
    const f = new FormData(form);
    if (form.id === 'raJournalForm') {
      d.journalEntries = Array.isArray(d.journalEntries) ? d.journalEntries : [];
      d.journalEntries.push({
        id: uid(),
        title: String(f.get('title') || '').trim(),
        journalName: String(f.get('journalName') || '').trim(),
        status: String(f.get('status') || 'draft'),
        deadline: String(f.get('deadline') || ''),
        link: safe(String(f.get('link') || ''))
      });
      notify('Jurnal ditambahkan');
    } else {
      d.weeklyGoals = Array.isArray(d.weeklyGoals) ? d.weeklyGoals : [];
      d.weeklyGoals.push({
        id: uid(),
        title: String(f.get('title') || '').trim(),
        target: Math.max(1, Number(f.get('target')) || 1),
        completed: 0,
        status: 'open'
      });
      notify('Target mingguan ditambahkan');
    }
    doSave();
    form.reset();
    refresh();
  }

  const ui = {
    open() {
      mount();
      const d = getD();
      if (d && R.schema?.migrateData) R.schema.migrateData(d);
      $('#raAuto').hidden = false;
      refresh();
    },
    close() {
      const m = $('#raAuto');
      if (m) m.hidden = true;
    },
    refresh
  };

  R.ui = ui;
  const init = () => {
    mount();
    R.offline?.initListeners?.({ onOnline: refresh, onOffline: refresh, onSyncNeeded: refresh });
    R.auto?.start?.({ onUpdate: refresh });
    refresh();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
