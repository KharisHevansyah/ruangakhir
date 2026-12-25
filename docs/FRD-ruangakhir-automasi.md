# FRD — Automasi & Fitur Masa Depan Dashboard Akademik "Ruang Akhir"

> **Status:** Draf v1.0 (untuk review & approval sebelum implementasi)  
> **Tanggal:** 2026-12-25  
> **Model Penyusun:** `gpt-6.3-astra` (via `kelontong_chat` MCP; varian `-high` tidak tersedia pada `kelontong_list_models`)  
> **Target Proyek:** `/Users/kharishevansyah/.gemini/antigravity/scratch/ruangakhir`

---

## Konteks Kondisi Saat Ini (As-Is)

- **Arsitektur & Stack:** Single-file static web app (`index.html` + `config.js`), vanilla HTML/CSS/JS + Three.js, tema light/dark, tanpa backend.
- **9 Tab:** `Beranda`, `Progres TA`, `Tugas`, `Bimbingan`, `Berkas`, `Syarat`, `Jeda` (mood harian), `Kalender`, `Profil`.
- **Autentikasi:** Google OAuth 2.0 implicit flow (`response_type=token`) dengan scope `openid email https://www.googleapis.com/auth/drive.file` (tanpa refresh token otomatis).
- **Penyimpanan:** `Ruang Akhir/data.json` di Google Drive API (plus auto-folder kategori via `arrange()`), fallback `localStorage.ra` jika `CLIENT_ID` kosong.
- **Skema Data `D`:** `tasks`, `files`, `guide`, `stages` (11 tahap TA default), `journal`, `cats`, `mood`, `ob`, `owner`, `profile` (termasuk `sidang`), `req` (`sidang`/`wisuda`), `ta`.
- **Celah Utama:** Google Calendar baru berupa tautan manual (`calendar/render?action=TEMPLATE`), belum ada Web Notification, Service Worker/PWA, backup/versioning `data.json`, maupun scheduled job di luar browser.

---

## 1. Ringkasan Eksekutif, Tujuan, dan Non-Goals

### Ringkasan Eksekutif
- `Ruang Akhir` ditingkatkan dari dashboard statis menjadi pusat otomasi akademik berbasis Google Calendar dan Google Drive.
- Otomasi mencakup sinkronisasi jadwal, pengingat tenggat, pengelolaan berkas, rekap progres mingguan, serta eksekusi terjadwal di luar browser.
- Data utama tetap berasal dari objek `D`; integrasi eksternal menggunakan Google Calendar API dan Google Drive API.

### Tujuan
- Menyediakan kalender khusus **“Ruang Akhir”** untuk seluruh agenda TA.
- Mengurangi input manual untuk tugas, bimbingan, dan jadwal sidang.
- Menyediakan pengingat proaktif berdasarkan tenggat dan jadwal akademik.
- Menjamin berkas tersusun, terlacak versinya, dan dapat dipulihkan.
- Menyediakan status sinkronisasi, retry, dan deteksi konflik yang dapat diaudit.

### Non-Goals
- Menggantikan Google Calendar atau Google Drive sebagai sistem penyimpanan utama.
- Menyediakan backend akademik, LMS, atau sistem administrasi kampus.
- Mengotomasi pembuatan atau pengiriman email/WhatsApp tanpa persetujuan pengguna.
- Menyediakan notifikasi terjadwal hanya dengan mengandalkan browser yang tertutup.
- Mengubah data akademik resmi di luar ruang lingkup `D`, `tasks`, `guide`, `profile.sidang`, `files`, dan `req`.

---

## 2. Kebutuhan Fungsional — Automasi Google Calendar

| ID | Fitur | Deskripsi | Prioritas (P0/P1/P2) | Acceptance Criteria |
|---|---|---|---|---|
| FR-GCAL-01 | Dedicated calendar “Ruang Akhir” | Sistem membuat atau menemukan kalender Google Calendar khusus bernama **Ruang Akhir**, menyimpan `calendarId`, dan menggunakannya sebagai target seluruh event aplikasi. | P0 | Jika kalender belum ada, sistem membuat satu kalender; jika sudah ada, sistem menggunakan kalender yang sama; `calendarId` tersimpan di konfigurasi pengguna; event tidak dibuat pada kalender utama secara default. |
| FR-GCAL-02 | CRUD sync agenda | Sistem melakukan create, update, dan delete event untuk sumber `tasks`, `guide`, dan `profile.sidang`. Setiap record menyimpan `googleEventId`, `lastSyncedAt`, dan status sinkronisasi. | P0 | Create menghasilkan event dengan judul, waktu, deskripsi, dan referensi sumber; perubahan record memperbarui event terkait; penghapusan/penonaktifan record menghapus atau membatalkan event; proses idempoten dan tidak membuat duplikasi. |
| FR-GCAL-03 | Kebijakan arah sinkronisasi | Default menggunakan sinkronisasi **1 arah: Dashboard → Google Calendar**. Sinkronisasi **2 arah** bersifat opsional dan hanya diterapkan pada field yang dipetakan, seperti waktu, judul, deskripsi, dan status. | P0 | Mode sinkronisasi tersimpan per pengguna; mode 1 arah tidak mengubah `D` akibat perubahan di Calendar; mode 2 arah hanya memperbarui field yang diizinkan; perubahan pada field non-mapped di Calendar tidak menimpa data dashboard. |
| FR-GCAL-04 | Deteksi konflik jadwal | Sistem mendeteksi overlap antara event baru/berubah dengan event pada kalender “Ruang Akhir” dan, bila diaktifkan, kalender utama pengguna. | P1 | Konflik ditampilkan sebelum penyimpanan atau sinkronisasi; informasi minimal mencakup event bentrok, waktu, dan durasi; pengguna dapat memilih lanjut, ubah jadwal, atau batalkan; konflik tercatat pada status sinkronisasi. |
| FR-GCAL-05 | Reminder event otomatis | Sistem menetapkan reminder berdasarkan tipe agenda: tugas, bimbingan, dan sidang. Reminder dapat berupa notifikasi Google Calendar dan konfigurasi default dapat diubah pengguna. | P1 | Event baru memiliki reminder sesuai aturan; default minimal mendukung H-7/H-3/H-1 untuk tenggat dan reminder waktu mulai untuk agenda; perubahan konfigurasi diterapkan pada event berikutnya dan event yang disinkronkan ulang. |
| FR-GCAL-06 | Retry dan status sync | Sistem mencatat status `pending`, `synced`, `failed`, dan `conflict`, termasuk pesan error dan waktu percobaan. Kegagalan API diproses dengan retry berbasis exponential backoff. | P0 | Kegagalan tidak menghilangkan data lokal; sistem mencoba ulang minimal tiga kali dengan backoff; pengguna dapat menjalankan retry manual; status dan error terlihat pada UI; token kedaluwarsa meminta autentikasi ulang tanpa membuat duplikasi event. |

---

## 3. Kebutuhan Fungsional — Automasi Dashboard Lainnya

| ID | Fitur | Deskripsi | Prioritas (P0/P1/P2) | Acceptance Criteria |
|---|---|---|---|---|
| FR-AUTO-01 | Smart reminder H-7/H-3/H-1 | Sistem menghasilkan pengingat otomatis untuk tenggat `tasks`, jadwal bimbingan, sidang, dan syarat TA/wisuda berdasarkan tanggal pada `D`. | P0 | Pengingat dibuat pada H-7, H-3, dan H-1 sesuai tipe item; item selesai, dibatalkan, atau tanpa tanggal tidak menghasilkan pengingat; pengingat tidak duplikat; status pengingat tersimpan dan dapat ditampilkan di Beranda. |
| FR-AUTO-02 | Auto-organize dan versi berkas Drive | Sistem mengelompokkan berkas ke folder Drive berdasarkan kategori/tahap TA, menerapkan penamaan standar, dan menyimpan riwayat versi atau revisi. | P1 | Berkas baru dipindahkan atau disalin ke folder kategori yang benar; nama file mengikuti pola konfigurasi; file dengan nama sama tidak menimpa versi sebelumnya; metadata lokasi, versi, dan waktu unggah tersimpan; operasi gagal dapat diulang. |
| FR-AUTO-03 | Rekap mingguan otomatis | Sistem membuat rekap mingguan dari progres `stages`, `tasks`, `guide`, `journal`, dan `mood`, lalu menyimpannya pada Drive dan menampilkannya di dashboard. | P1 | Rekap mencakup periode minggu, tugas selesai/tertunda, tahap aktif, agenda bimbingan, hambatan, dan ringkasan jurnal; satu rekap dibuat per periode; hasil dapat ditelusuri ke data sumber; kegagalan pembuatan tercatat. |
| FR-AUTO-04 | Scheduled automation di luar browser | Sistem menyediakan worker terjadwal berbasis layanan eksternal/backend untuk menjalankan reminder, sinkronisasi Calendar, pengorganisasian berkas, dan rekap mingguan saat browser tertutup. | P0 | Job berjalan tanpa membuka `index.html`; jadwal dapat dikonfigurasi minimal harian dan mingguan; setiap job memiliki execution log, status, retry, dan idempotency key; autentikasi menggunakan mekanisme aman dengan refresh token atau kredensial layanan yang sesuai; kegagalan tidak menggandakan event, file, atau rekap. |

---

## 4. Kebutuhan Fungsional — Fitur Masa Depan (Roadmap)

| ID | Fitur | Deskripsi | Prioritas (P0/P1/P2) | Acceptance Criteria |
|---|---|---|---|---|
| FR-FUT-01 | PWA installable + offline queue & conflict resolution | Aplikasi dapat di-install sebagai PWA, berjalan offline, menyimpan perubahan dalam antrean lokal, lalu melakukan sinkronisasi ke `data.json` saat online. Konflik diselesaikan berdasarkan versi/waktu perubahan dengan opsi review manual. | P0 | Manifest dan service worker valid; aplikasi dapat di-install; perubahan offline tidak hilang; antrean tersinkron otomatis saat koneksi pulih; konflik terdeteksi dan hasil resolusi tercatat di `syncMeta`. |
| FR-FUT-02 | Export Logbook Bimbingan siap cetak | Mengekspor data `journal`, `guide`, profil, dan metadata TA menjadi logbook terformat untuk print/PDF atau Google Docs. | P1 | Tersedia preview cetak; format A4 memiliki header identitas, periode, daftar bimbingan, catatan, tindak lanjut, dan ruang tanda tangan; hasil PDF/print terbaca tanpa elemen UI; opsi ekspor Google Docs tersedia jika integrasi dikonfigurasi. |
| FR-FUT-03 | Template checklist syarat sidang/wisuda | Menyediakan template checklist berdasarkan kampus dan prodi, termasuk status, tenggat, bukti dokumen, dan catatan. Template dapat disesuaikan tanpa merusak data checklist yang sudah ada. | P1 | Pengguna dapat memilih kampus/prodi; item template otomatis dibuat ke `req.sidang` atau `req.wisuda`; status item dapat diubah; item custom dapat ditambahkan; perubahan template tidak menghapus progres pengguna. |
| FR-FUT-04 | Tracker artikel jurnal / LoA & target mingguan | Melacak artikel, jurnal tujuan, status submit/revisi/LoA, tenggat, tautan, serta target mingguan dan progresnya. | P1 | Pengguna dapat membuat dan mengubah entri artikel; status dan tanggal tercatat; target mingguan dapat ditandai selesai; progres dihitung dari target; artikel dan target tetap tersedia setelah reload/sinkronisasi. |
| FR-FUT-05 | AI assistant ringan untuk action items | Menganalisis catatan revisi pada `guide`, merangkum poin utama, lalu mengusulkan action items yang dapat dikonversi menjadi `tasks`. Pemrosesan hanya berjalan atas data yang dipilih pengguna. | P2 | Sistem menghasilkan ringkasan dan daftar action items dengan referensi catatan sumber; pengguna dapat mengedit, menyetujui, atau menolak setiap item; item yang disetujui menjadi `tasks`; kegagalan layanan tidak mengubah data asli. |
| FR-FUT-06 | Auto-backup & versioning `data.json` di Drive | Membuat salinan versi sebelum/ketika perubahan penting, menyimpan metadata versi, dan menyediakan pemulihan untuk mencegah data korup atau tertimpa. | P0 | Backup dibuat sesuai konfigurasi dan sebelum overwrite berisiko; setiap backup memiliki ID, timestamp, ukuran, dan checksum/status; tersedia daftar serta restore versi; restore memerlukan konfirmasi; data aktif tetap utuh jika upload gagal atau file korup. |

---

## 5. Perubahan Skema `data.json` (Backward-Compatible)

| Field Baru | Tipe Data | Default Value | Kegunaan |
|---|---|---|---|
| `gcalCalendarId` | `string \| null` | `null` | Menyimpan ID Google Calendar tujuan sinkronisasi agenda bimbingan, sidang, atau tenggat. |
| `gcalEventId` | `string \| null` atau `object` | `null` | Menyimpan ID event Google Calendar terkait (gunakan objek per jenis/ID entitas untuk banyak event). |
| `updatedAt` | `string \| null` (ISO 8601 UTC) | `null` | Timestamp perubahan terakhir keseluruhan data untuk sinkronisasi dan deteksi konflik. |
| `syncMeta` | `object` | `{ "deviceId": null, "lastSyncedAt": null, "lastSyncedVersion": null, "pendingChanges": [], "conflicts": [] }` | Metadata sinkronisasi offline/online, antrean perubahan, versi server terakhir, identitas perangkat, dan konflik. |
| `reminders` | `array<object>` | `[]` | Pengingat akademik: `{ "id": "string", "type": "string", "entityId": "string\|null", "dueAt": "ISO-8601", "enabled": true, "done": false }`. |
| `backups` | `array<object>` | `[]` | Indeks versi backup `data.json`: `{ "id": "string", "driveFileId": "string\|null", "createdAt": "ISO-8601", "size": "number\|null", "checksum": "string\|null", "reason": "string", "restorable": true }`. |
| `weeklyGoals` | `array<object>` | `[]` | Target mingguan: `{ "id": "string", "weekStart": "YYYY-MM-DD", "title": "string", "target": "number", "completed": "number", "status": "open\|done\|archived" }`. |
| `schemaVersion` | `number` | `1` | Versi skema untuk migrasi bertahap. Field lama dipertahankan; default diisi otomatis jika field baru belum ada. |

---

## 6. Kebutuhan Google Cloud Console & OAuth

### API yang Diaktifkan
- **Google Drive API** — membuat, membaca, memperbarui `Ruang Akhir/data.json` melalui `drive.file`.
- **Google Calendar API** — wajib untuk membaca/membuat/mengubah agenda kalender.
- **Google Identity Services (GIS)** — autentikasi OAuth modern di sisi klien (bukan API terpisah).

### Scope OAuth

| Scope | Fungsi | Konsekuensi |
|---|---|---|
| `openid email` | Identitas dasar & email pengguna | Risiko relatif rendah; tetap butuh consent screen |
| `https://www.googleapis.com/auth/drive.file` | Akses file Drive yang dibuat/dipilih aplikasi | Lebih terbatas & aman dibanding akses seluruh Drive |
| `https://www.googleapis.com/auth/calendar.app.created` | Akses kalender & event yang dibuat aplikasi | Paling privat; tidak membaca kalender utama pengguna |
| `https://www.googleapis.com/auth/calendar.events` | Membaca & mengelola event kalender | Lebih luas; berpotensi memicu verifikasi Google |

**Rekomendasi:**
- Gunakan `calendar.app.created` jika hanya mengelola kalender khusus “Ruang Akhir”.
- Gunakan `calendar.events` hanya jika perlu deteksi konflik pada kalender utama pengguna.
- Terapkan **incremental authorization** (minta scope Calendar hanya saat fitur sync diaktifkan).

### Consent Screen, Verifikasi, dan Sesi Token
- Konfigurasikan OAuth consent screen: nama aplikasi, logo, domain, email dukungan, privacy policy, dan authorized domains.
- Scope sensitif dapat memicu verifikasi Google, batas user di mode *Testing*, dan peringatan aplikasi belum terverifikasi.
- Pada implicit flow (`response_type=token`):
  - access token berlaku sekitar **±1 jam** tanpa refresh token;
  - simpan hanya di memory/`sessionStorage` (bukan `localStorage`);
  - tidak cocok untuk sinkronisasi background tanpa pengguna aktif.
- Untuk produksi jangka panjang/cron, gunakan **Authorization Code Flow + backend** agar refresh token dikelola aman.

---

## 7. Perbandingan Arsitektur

| Aspek | Pure Client-Side SPA/PWA | SPA + Google Apps Script | SPA + Serverless Ringan |
|---|---|---|---|
| Biaya | Terendah (hosting statis gratis/murah) | Rendah (kuota cukup untuk MVP) | Rendah (free tier Cloudflare Workers/Vercel Functions) |
| Refresh token | Tidak praktis pada implicit flow | Bisa via `PropertiesService` (dengan batas kuota & risiko) | Paling sesuai (refresh token terenkripsi di server) |
| Background cron/digest | Tidak andal (hanya saat browser terbuka) | Tersedia (time-driven trigger) | Tersedia (Cron/scheduled function) |
| Web Push | Butuh backend untuk pengiriman terjadwal | Terbatas oleh kuota | Paling fleksibel |
| Kompleksitas | Rendah | Sedang | Sedang–tinggi |
| **Rekomendasi** | **MVP & data lokal/Drive sederhana** | Prototipe cron ringan ekosistem Google | **Target produksi** untuk sync, digest, push, dan refresh token |

---

## 8. Keamanan, Privasi & Error Handling

- **Token & Auth:** simpan access token hanya di memory/`sessionStorage`. Saat `401`: hapus token, minta token baru, retry maksimal 1×, jika gagal tampilkan status sesi berakhir.
- **Rate Limit & Backoff:**
  - `429`: hormati `Retry-After`, exponential backoff + jitter (1s, 2s, 4s, 8s), maks 3–5 retry.
  - `5xx`: retry hanya untuk operasi idempoten, tampilkan status “sinkronisasi tertunda”.
  - Gunakan cache, debounce, batch request, dan incremental sync (`updatedMin`/syncToken).
- **Konflik Multi-Device:** gunakan optimistic concurrency dengan `schemaVersion`, `updatedAt`, `revision`/`etag`, `deviceId`. Merge otomatis untuk field berbeda; *last-write-wins* hanya fallback; backup sebelum overwrite berisiko.
- **Validasi & Sanitasi Kalender:** validasi `end > start`, timezone eksplisit, ISO 8601, cegah XSS/injection/`javascript:` URL, render plain text.
- **Privasi Data:** minimasi data, jangan simpan access token/secret di `data.json`, gunakan `drive.file`, HTTPS, CSP, dan jelaskan retensi/pencabutan akses di privacy policy.

---

## 9. Roadmap Fase Implementasi & Metrik Keberhasilan

| Fase | Ruang Lingkup | Metrik Keberhasilan |
|---|---|---|
| **Fase 1 (MVP)** | SPA/PWA statis, OAuth + `data.json`, dedicated calendar “Ruang Akhir”, CRUD sync 1 arah (`tasks`, `guide`, `profile.sidang`), fallback offline, error handling `401`/`429`. | Login sukses ≥95%; data pulih setelah reload/pindah perangkat; initial load p95 < 3s (4G); 0 kehilangan data normal. |
| **Fase 2 (Keandalan)** | Incremental sync, deteksi konflik (`revision`/`etag`), backup & versioning `data.json`, sync 2 arah opsional, deteksi konflik jadwal, logbook cetak, template syarat kampus, tracker jurnal. | Sinkronisasi sukses ≥98%; konflik terdeteksi ≥99%; recovery offline→online tanpa kehilangan antrean; sync p95 < 5s; error fatal <1% sesi. |
| **Fase 3 (Otomasi & Produksi)** | Serverless ringan (Workers/Vercel), Authorization Code Flow + refresh token terenkripsi, cron digest mingguan, Web Push, AI assistant action items, observability & hardening. | Digest/reminder tepat waktu ≥99%; push delivery ≥95%; API availability ≥99,5%; P95 serverless < 500ms; 0 temuan kritis security scan; MTTR < 60 menit. |
