(()=>{"use strict";
const w=window,RA=w.RA=w.RA||{},ui=RA.ui=RA.ui||{};
const $=s=>document.querySelector(s), esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function data() { return typeof D !== 'undefined' ? D : undefined; }
function val(name) {
  switch (name) {
    case 'D': return typeof D !== 'undefined' ? D : undefined;
    case 'token': return typeof token !== 'undefined' ? token : undefined;
    case 'folder': return typeof folder !== 'undefined' ? folder : undefined;
    case 'api': return typeof api !== 'undefined' ? api : undefined;
    case 'save': return typeof save !== 'undefined' ? save : undefined;
    case 'render': return typeof render !== 'undefined' ? render : undefined;
    case 'toast': return typeof toast !== 'undefined' ? toast : undefined;
    case 'CLIENT_ID': return typeof CLIENT_ID !== 'undefined' ? CLIENT_ID : undefined;
    case 'login': return window.login;
    default: return window[name];
  }
}
const call=(n,...a)=>{try{const f=val(n);return typeof f==="function"?f(...a):undefined}catch(e){toast(e.message||"Error");}};
const toast=m=>{const f=val("toast");if(typeof f==="function")f(m);else alert(m)};
const persist=()=>{call("save");call("render")};
const mod=(n)=>RA[n]||{};
function setup(){
 if($("#raAuto"))return;
 const b=document.createElement("button");
 b.id="raAutoButton";b.type="button";b.textContent="⚡ Automasi";
 b.style.cssText="position:fixed;right:16px;top:16px;z-index:40;border:0;border-radius:999px;background:var(--p);color:#fff;padding:11px 16px;box-shadow:0 4px 18px #0003;cursor:pointer";
 const m=document.createElement("div");m.id="raAuto";m.hidden=true;
 m.innerHTML=`<div class="ra-backdrop" data-close></div><section class="ra-sheet" role="dialog" aria-modal="true" aria-labelledby="raTitle">
 <header><h2 id="raTitle">Automasi & FRD</h2><button type="button" data-close aria-label="Tutup">×</button></header>
 <div class="ra-body">
 <label><input id="gconf" type="checkbox"> Sertakan kalender utama untuk deteksi konflik</label>
 <label>Mode sinkronisasi Google Calendar <select id="gmode"><option value="one-way">1 arah (Dashboard → Kalender)</option><option value="two-way">2 arah (Dashboard ↔ Kalender)</option></select></label>
 <div class="ra-actions"><button id="raAuth" class="pri">Hubungkan Kalender</button><button id="raSync">Sinkronkan</button><button id="raRemind">Buat Pengingat H-7/3/1</button><button id="raNotify">Notifikasi Browser</button><button id="raDigestBtn">Rekap Mingguan</button><button id="raLog">Logbook A4</button></div>
 <h3>Template Syarat Kampus</h3><div id="raTemplates"></div>
 <h3>Ekstrak Revisi → Tugas (AI / Rule)</h3><textarea id="raExtractText" rows="3" placeholder="Tempel catatan revisi bimbingan di sini"></textarea><button id="raExtract">Ekstrak Action Items</button><div id="raExtracted"></div>
 <h3>Cadangan Data (Drive)</h3><div class="ra-actions"><button id="raBackup">Backup Sekarang</button><button id="raRestore">Pulihkan</button></div><div id="raBackups"></div>
 <h3>Rekap Mingguan</h3><pre id="raDigest" style="white-space:pre-wrap;font-size:.85rem"></pre><div id="raStatus" style="font-size:.85rem;color:var(--mut)"></div>
 </div></section>`;
 const st=document.createElement("style");st.textContent=`#raAuto[hidden]{display:none}#raAuto{position:fixed;inset:0;z-index:39}.ra-backdrop{position:absolute;inset:0;background:#0006}.ra-sheet{position:absolute;bottom:0;left:0;right:0;max-height:90vh;overflow:auto;background:var(--card);color:var(--ink);border-top:1px solid var(--line);border-radius:18px 18px 0 0;padding:18px;box-shadow:0 -8px 30px #0003}.ra-sheet header{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}.ra-sheet header button{font-size:24px;background:none;border:0;color:var(--ink);cursor:pointer}.ra-body{display:grid;gap:10px}.ra-actions{display:flex;flex-wrap:wrap;gap:8px}.ra-sheet button{padding:8px 12px}.ra-sheet textarea,.ra-sheet select{width:100%;box-sizing:border-box}.ra-template,.ra-item{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0}`;
 document.head.appendChild(st);document.body.append(b,m);
 const open=()=>{m.hidden=false;const d=data();if(d&&mod("schema").migrateData)mod("schema").migrateData(d);if(d){$("#gconf").checked=!!d.gcalIncludePrimaryConflict;$("#gmode").value=d.gcalSyncMode||"one-way"}refresh()};
 const close=()=>m.hidden=true;
 b.onclick=open;m.addEventListener("click",e=>{if(e.target.matches("[data-close]"))close()});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!m.hidden)close()});
 $("#gconf").onchange=()=>{const d=data();if(d)d.gcalIncludePrimaryConflict=$("#gconf").checked;persist()};
 $("#gmode").onchange=()=>{const d=data();if(d)d.gcalSyncMode=$("#gmode").value;persist()};
 $("#raAuth").onclick=()=>{const d=data();if(!val("CLIENT_ID")){toast("CLIENT_ID belum diisi di config.js");return}mod("gcal").requestCalendarAuth?.(val("CLIENT_ID"),d?.gcalIncludePrimaryConflict)};
 $("#raSync").onclick=async()=>{const d=data(),tok=val("token");if(!d||!tok){toast("Silakan login Google terlebih dahulu");return}toast("Menyinkronkan ke Google Calendar...");const r=await mod("gcal").syncAll?.(d,tok,()=>toast("Sesi Google habis, silakan login ulang"));if(r){if(mod("schema").touchData)mod("schema").touchData(d,"calendar-sync");persist();toast(`Sinkronisasi: ${r.created||0} baru, ${r.updated||0} update, ${r.deleted||0} hapus, ${r.conflicts||0} konflik, ${r.failed||0} gagal`)}refresh()};
 $("#raRemind").onclick=()=>{const d=data();if(d){mod("automation").generateReminders?.(d);persist();toast("Pengingat H-7/3/1 diperbarui")}};
 $("#raNotify").onclick=async()=>{const d=data();if(!d)return;if(w.Notification&&Notification.permission==="default")await Notification.requestPermission();mod("automation").notifyDueReminders?.(d);toast("Cek notifikasi selesai")};
 $("#raDigestBtn").onclick=()=>{const r=mod("automation").buildWeeklyDigest?.(data());if(r)$("#raDigest").textContent=r.markdown||""};
 $("#raLog").onclick=()=>mod("automation").openPrintableLogbook?.(data());
 $("#raBackup").onclick=async()=>{const d=data();if(!d)return;if(!val("token")){toast("Login Google Drive dulu untuk backup");return}await mod("automation").createBackup?.(d,{api:val("api"),folder:val("folder"),reason:"manual"});persist();toast("Cadangan tersimpan di Google Drive");refresh()};
 $("#raRestore").onclick=async()=>{const d=data();const bs=await mod("automation").listBackups?.(d)||[];if(!bs.length){toast("Belum ada backup");return}const id=prompt("ID cadangan:\n"+bs.map(x=>x.id||x.driveFileId).join("\n"));if(id&&confirm("Ganti data saat ini dengan cadangan tersebut?")){const r=await mod("automation").restoreBackup?.(id,{api:val("api")});if(r&&d){Object.keys(d).forEach(k=>delete d[k]);Object.assign(d,r);persist();toast("Data dipulihkan")}}};
 $("#raExtract").onclick=async()=>{const r=await mod("automation").extractActionItems?.($("#raExtractText").value,{workerUrl:(w.RA_CONFIG&&RA_CONFIG.workerUrl)||""})||[];const box=$("#raExtracted");box.innerHTML="";r.forEach((x,i)=>{const el=document.createElement("div");el.className="ra-item";el.innerHTML=`<span>${esc(x.title)}</span><small>${esc(x.dueDate||"")}</small><button data-add="${i}">Tambahkan ke Tugas</button>`;box.append(el)});box.onclick=e=>{const i=e.target.dataset.add;if(i==null)return;const d=data();if(!d)return;d.tasks=d.tasks||[];const x=r[i],id=mod("schema").ensureEntityId?mod("schema").ensureEntityId(x,"task"):("task-"+Date.now());d.tasks.push({id,t:x.title,date:x.dueDate||"",d:false});persist();e.target.disabled=true;toast("Ditambahkan ke Tugas")}};
 function refresh(){const d=data(),a=mod("automation"),g=mod("gcal"),o=mod("offline"),os=o.getStatus?.()||{},gs=g.getSummary?.(d)||{};$("#raStatus").textContent=d?`Status: ${os.online===false?"Offline":"Online"} (antrean: ${os.queuedCount||0}) · Kalender: ${gs.synced||0} synced, ${gs.pending||0} pending, ${gs.conflict||0} konflik, ${gs.failed||0} gagal`:"Data belum dimuat";const ts=a.getRequirementTemplates?.()||[];$("#raTemplates").innerHTML=ts.map(x=>`<div class="ra-template"><span>${esc(x.label||x.name||x.key||x.id)}</span><button data-t="${esc(x.key||x.id)}">Terapkan</button></div>`).join("");$("#raTemplates").onclick=e=>{const k=e.target.dataset.t;if(k&&d){a.applyTemplate?.(d,k);persist();toast("Template diterapkan")}};const bs=a.listBackups?.(d)||[];Promise.resolve(bs).then(x=>$("#raBackups").innerHTML=(x||[]).map(v=>`<div class="ra-item"><small>${esc(v.createdAt||v.id||"Cadangan")} · ${esc(v.reason||"")}</small></div>`).join(""))}
 const off=mod("offline");off.initListeners?.({onOnline:refresh,onOffline:refresh,onSyncNeeded:refresh});
 if(w.navigator?.serviceWorker)navigator.serviceWorker.register("/sw.js").catch(()=>{});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",setup);else setup();
})();
