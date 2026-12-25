(function (global) {
  "use strict";

  var RA = global.RA = global.RA || {};
  var schema = RA.schema || {};

  function ensure(obj, key, fallback) {
    if (!obj[key] || typeof obj[key] !== "object") obj[key] = fallback;
    return obj[key];
  }

  function isoDate(value) {
    if (!value) return null;
    var d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    if (isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  }

  function dateAtMidnight(value) {
    var s = isoDate(value);
    return s ? new Date(s + "T00:00:00") : null;
  }

  function addDays(value, days) {
    var d = dateAtMidnight(value);
    if (!d) return null;
    d.setDate(d.getDate() + Number(days || 0));
    return isoDate(d);
  }

  function dayDiff(from, to) {
    var a = dateAtMidnight(from), b = dateAtMidnight(to);
    if (!a || !b) return null;
    return Math.round((b - a) / 86400000);
  }

  function today() {
    return isoDate(new Date());
  }

  function cleanText(value) {
    return value == null ? "" : String(value).trim();
  }

  function idOf(item, fallback) {
    return cleanText(item && (item.id || item._id || item.key || item.code)) || fallback;
  }

  function isDone(item) {
    return !!(item && (
      item.done === true ||
      item.completed === true ||
      item.complete === true ||
      item.status === "done" ||
      item.status === "completed" ||
      item.checked === true
    ));
  }

  function htmlEscape(value) {
    return cleanText(value).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function clone(value) {
    try { return JSON.parse(JSON.stringify(value)); } catch (_) { return value; }
  }

  function findDate(item) {
    if (!item) return null;
    return isoDate(item.dueDate || item.date || item.deadline || item.targetDate || item.when);
  }

  function normalizeRules(D) {
    var rules = D.reminderRules;
    if (Array.isArray(rules)) return rules.map(function (r) {
      return typeof r === "number" ? { offsetDays: r } : r;
    });
    if (rules && typeof rules === "object") {
      return Object.keys(rules).map(function (k) {
        var r = rules[k];
        return typeof r === "number" ? { type: k, offsetDays: r } : Object.assign({ type: k }, r);
      });
    }
    return [{ offsetDays: 7 }, { offsetDays: 3 }, { offsetDays: 1 }];
  }

  function generateReminders(D) {
    D = D || {};
    var reminders = ensure(D, "reminders", []);
    var rules = normalizeRules(D);
    var todayIso = today();
    var sources = [];

    (Array.isArray(D.tasks) ? D.tasks : []).forEach(function (x, i) {
      if (!isDone(x) && findDate(x)) sources.push({ type: "task", item: x, id: idOf(x, "task-" + i), title: x.title || x.name || "Tugas", date: findDate(x) });
    });
    (Array.isArray(D.guide) ? D.guide : []).forEach(function (x, i) {
      if (!isDone(x) && findDate(x)) sources.push({ type: "guide", item: x, id: idOf(x, "guide-" + i), title: x.title || x.topic || x.agenda || "Bimbingan", date: findDate(x) });
    });
    if (D.profile && D.profile.sidang && findDate(D.profile.sidang)) {
      sources.push({ type: "profile.sidang", item: D.profile.sidang, id: "profile.sidang", title: "Sidang", date: findDate(D.profile.sidang) });
    }
    var req = D.req || {};
    ["sidang", "wisuda"].forEach(function (kind) {
      (Array.isArray(req[kind]) ? req[kind] : []).forEach(function (x, i) {
        if (!isDone(x) && findDate(x)) sources.push({ type: "req." + kind, item: x, id: idOf(x, kind + "-" + i), title: x.title || x.name || x.label || kind, date: findDate(x) });
      });
    });

    var active = {};
    sources.forEach(function (s) {
      rules.forEach(function (r) {
        var offset = Number(r.offsetDays != null ? r.offsetDays : r.days != null ? r.days : r.offset);
        if (!isFinite(offset)) return;
        var key = s.type + ":" + s.id + ":" + offset;
        active[key] = true;
        var existing = reminders.filter(function (x) { return x.key === key; })[0];
        var due = addDays(s.date, -offset);
        var item = existing || { id: key, key: key, notifiedAt: null };
        Object.assign(item, {
          type: s.type,
          entityId: s.id,
          title: s.title,
          date: s.date,
          dueDate: due,
          offsetDays: offset,
          done: false
        });
        if (!existing) reminders.push(item);
      });
    });

    reminders.forEach(function (r) {
      if (!active[r.key] || (r.entityId && sources.some(function (s) { return s.id === r.entityId && isDone(s.item); }))) {
        r.done = true;
        r.completedAt = r.completedAt || new Date().toISOString();
      }
    });
    return D.reminders;
  }

  function notifyDueReminders(D) {
    if (!global.Notification || Notification.permission !== "granted") return [];
    var sent = [];
    var now = today();
    (D && Array.isArray(D.reminders) ? D.reminders : []).forEach(function (r) {
      if (!r.done && r.dueDate === now && !r.notifiedAt) {
        try {
          new Notification(r.title || "Pengingat", { body: "Jatuh tempo hari ini.", tag: r.key || r.id });
          r.notifiedAt = new Date().toISOString();
          sent.push(r.key || r.id);
        } catch (_) {}
      }
    });
    return sent;
  }

  async function createBackup(D, options) {
    options = options || {};
    var api = options.api, folder = options.folder || "Ruang Akhir/Backups";
    var snapshot = schema.exportableSnapshot ? schema.exportableSnapshot(D) : clone(D);
    var checksum = schema.computeChecksum ? await schema.computeChecksum(snapshot) : "";
    var metadata = { id: "backup-" + Date.now(), createdAt: new Date().toISOString(), reason: options.reason || "manual", checksum: checksum, folder: folder };
    var result = snapshot;
    if (api) {
      if (typeof api.uploadJson === "function") result = await api.uploadJson(folder, "data-" + metadata.id + ".json", snapshot);
      else if (typeof api.createFile === "function") result = await api.createFile({ folder: folder, name: "data-" + metadata.id + ".json", content: JSON.stringify(snapshot) });
      metadata.file = result;
    }
    D.backups = Array.isArray(D.backups) ? D.backups : [];
    D.backups.unshift(metadata);
    D.backups = D.backups.slice(0, 20);
    return metadata;
  }

  function listBackups(D) {
    return (D && Array.isArray(D.backups) ? D.backups : []).slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  }

  async function restoreBackup(backupId, options) {
    options = options || {};
    var item = listBackups(options.D || D).filter(function (x) { return x.id === backupId; })[0];
    if (!item || !options.api) throw new Error("Backup tidak ditemukan.");
    if (typeof options.api.downloadJson === "function") return options.api.downloadJson(item.file || item.id);
    if (typeof options.api.readFile === "function") return options.api.readFile(item.file || item.id);
    throw new Error("API restore tidak tersedia.");
  }

  function formatDriveFilename(cat, originalName, version) {
    var name = cleanText(originalName || "berkas").replace(/\.[^.]+$/, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "berkas";
    var ext = (String(originalName || "").match(/(\.[^.]+)$/) || ["", ""])[1];
    return today() + "_" + cleanText(cat || "DOKUMEN").toUpperCase().replace(/\s+/g, "-") + "_" + name + "_v" + (version || 1) + ext;
  }

  function buildWeeklyDigest(D, weekStartIso) {
    var start = isoDate(weekStartIso) || today(), end = addDays(start, 6), tasks = D.tasks || [], guides = D.guide || [];
    var done = tasks.filter(isDone).length, overdue = tasks.filter(function (x) { return !isDone(x) && findDate(x) && findDate(x) < today(); }).length;
    var moods = (D.journal || []).filter(function (x) { return findDate(x) >= start && findDate(x) <= end && isFinite(Number(x.mood)); }).map(function (x) { return Number(x.mood); });
    var avg = moods.length ? moods.reduce(function (a, b) { return a + b; }, 0) / moods.length : null;
    var title = "Rekap Mingguan " + start + " - " + end;
    return { weekStart: start, weekEnd: end, title: title, markdown: "# " + title + "\n\n- Tugas selesai: " + done + "\n- Tugas tertunda: " + (tasks.length - done) + "\n- Tugas terlambat: " + overdue + "\n- Agenda bimbingan: " + guides.filter(function (x) { return findDate(x) >= start && findDate(x) <= end; }).length + "\n- Rata-rata mood: " + (avg == null ? "-" : avg.toFixed(2)), stats: { tasksDone: done, tasksPending: tasks.length - done, tasksOverdue: overdue, guides: guides.length, avgMood: avg, stages: D.stages || [], weeklyGoals: D.weeklyGoals || [] } };
  }

  function openPrintableLogbook(D) {
    var w = global.open("", "_blank");
    if (!w) return null;
    var p = D.profile || {}, rows = (D.guide || []).map(function (x) { return "<tr><td>" + htmlEscape(findDate(x) || "") + "</td><td>" + htmlEscape(x.topic || x.title || x.agenda || "") + "</td><td>" + htmlEscape(x.followUp || x.nextAction || x.tindakLanjut || "") + "</td></tr>"; }).join("");
    w.document.write("<!doctype html><html><head><meta charset='utf-8'><title>Logbook Bimbingan</title><style>@page{size:A4;margin:16mm}body{font-family:Arial;color:#111}h1{text-align:center}table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:8px;vertical-align:top}.sign{display:flex;justify-content:space-between;margin-top:70px;text-align:center}.sign div{width:40%}</style></head><body><h1>Logbook Bimbingan</h1><p>Nama: " + htmlEscape(p.name) + "<br>NIM: " + htmlEscape(p.sid) + "<br>Universitas: " + htmlEscape(p.uni) + "<br>Pembimbing: " + htmlEscape(D.ta) + "</p><table><thead><tr><th>Tanggal</th><th>Agenda/Catatan</th><th>Tindak Lanjut</th></tr></thead><tbody>" + rows + "</tbody></table><div class='sign'><div>Pembimbing<br><br><br>(________________)</div><div>Mahasiswa<br><br><br>(________________)</div></div></body></html>");
    w.document.close(); w.focus(); setTimeout(function () { w.print(); }, 100);
    return w;
  }

  function getRequirementTemplates() {
    return {
      "umum-skripsi": { sidang: ["Form pendaftaran sidang", "Naskah skripsi final", "Persetujuan pembimbing"], wisuda: ["Bebas perpustakaan", "Bebas administrasi", "Yudisium"] },
      "artikel-jurnal": { sidang: ["Artikel sesuai template jurnal", "Bukti submit artikel", "Persetujuan pembimbing"], wisuda: ["LoA atau bukti publikasi", "Bebas perpustakaan", "Yudisium"] },
      "tesis-pascasarjana": { sidang: ["Naskah tesis final", "Persetujuan pembimbing", "Bukti seminar hasil"], wisuda: ["Bebas administrasi", "Bebas perpustakaan", "Bukti publikasi", "Yudisium"] }
    };
  }

  function applyTemplate(D, key) {
    var t = getRequirementTemplates()[key];
    if (!t) throw new Error("Template tidak ditemukan.");
    D.req = D.req || {};
    ["sidang", "wisuda"].forEach(function (k) {
      D.req[k] = Array.isArray(D.req[k]) ? D.req[k] : [];
      t[k].forEach(function (label) {
        if (!D.req[k].some(function (x) { return String(x.title || x.name || x.label || x) === label; })) D.req[k].push({ id: key + "-" + k + "-" + D.req[k].length, title: label, done: false });
      });
    });
    return D;
  }

  async function extractActionItems(text, options) {
    options = options || {};
    if (options.workerUrl && global.fetch) {
      try {
        var r = await fetch(options.workerUrl.replace(/\/$/, "") + "/ai/summarize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text }) });
        if (r.ok) { var data = await r.json(); if (Array.isArray(data.items)) return data.items; }
      } catch (_) {}
    }
    return cleanText(text).split(/[.!?\n]+/).map(function (s) { return s.trim(); }).filter(function (s) { return /^(revisi|perbaiki|tambahkan|hapus|buat|cek|kirim|susun|jelaskan|analisis|update|tulis|lengkapi|pastikan)\b/i.test(s) || /\b(harus|perlu|wajib)\b/i.test(s); }).map(function (s, i) { return { id: "action-" + Date.now() + "-" + i, title: s, dueDate: null, sourceText: s, approved: true }; });
  }

  RA.automation = { generateReminders: generateReminders, notifyDueReminders: notifyDueReminders, createBackup: createBackup, listBackups: listBackups, restoreBackup: restoreBackup, formatDriveFilename: formatDriveFilename, buildWeeklyDigest: buildWeeklyDigest, openPrintableLogbook: openPrintableLogbook, getRequirementTemplates: getRequirementTemplates, applyTemplate: applyTemplate, extractActionItems: extractActionItems };
})(window);
