# Panduan Tutor Belajar AI Lokal & OCR Buku PKBM

Fitur ini berjalan **tanpa API AI** (offline-friendly). Semua materi buku diekstrak
dan diproses di perangkat/server sendiri.

## 1. Akses Semua Jenis Akun

Fitur Tutor Belajar AI dapat dipakai oleh **semua role akun**:

- **Siswa** → menu `Ruang Belajar Siswa → Ruang Baca Modul`
- **Guru / Petugas** → menu `Materi & Ujian CBT → Buku & Modul Belajar`
- **Admin** dan **Super Admin** → menu `Materi & Ujian CBT → Buku & Modul Belajar`

Cara membuka:
1. Klik tombol **ikon ✨ (Tutor AI)** pada kartu buku, atau
2. Buka buku dengan **Mulai Belajar / Baca Sekarang**, lalu klik tombol **Tutor AI** di header reader.

Fitur di dalam panel Tutor AI (sama untuk semua role):
- **Tanya** isi buku (jawaban + sumber halaman)
- **Ringkas** halaman / seluruh buku
- **Kuis** pilihan ganda otomatis
- **Catatan** belajar (tersimpan per akun)
- **Jam belajar** otomatis tercatat ke riwayat & statistik (per username, semua role)
- Cakupan jawaban bisa dipilih: **Buku ini** atau **Semua buku**

### Copilot Lintas Semua Buku
Menu **Copilot Belajar AI** punya chat tersendiri yang menjawab pertanyaan
menggunakan **semua buku yang sudah punya cache teks** (bukan hanya buku yang
sedang dibuka). Jawaban disusun per buku beserta chip sumber
`📘 Judul Buku · Hal. X` yang bisa diklik untuk membuka halaman sumber.
Indeks dibangun lokal di browser dari `/api/book-texts` + cache teks buku
(IndexedDB), lalu disimpan ulang sehingga pembukaan berikutnya lebih cepat.

## 2. Cache Teks Buku Terpusat

Lokasi: `server/data/book_texts/`

- `<bookId>.json` → teks per halaman
- `manifest.json` → ringkasan status semua buku (`hasText`, `textPages`, `ocrApplied`, dll)

Endpoint:
- `GET /api/book-text/:bookId` → ambil teks buku
- `POST /api/book-text/:bookId` → simpan teks hasil ekstraksi browser
- `GET /api/book-texts` → manifest semua buku

Urutan sumber teks di frontend:
`cache memori → IndexedDB → server /api/book-text → ekstrak PDF di browser → upload ke server`

## 3. Ekstraksi Semua Buku

Tooling ekstraksi/OCR (`canvas`, `pdfjs-dist`, `tesseract.js`) dipisah di `scripts/package.json`
agar tidak ikut terinstall di build Vercel. Install sekali di mesin lokal:

```bash
npm run install:extract
```

Lalu jalankan ekstraksi:

```bash
npm run extract:books          # dari buku_database_seed.json
npm run extract:books:sheet    # katalog terbaru dari Google Sheet "Buku"
```

Opsi:
```bash
node scripts/extract-book-texts.mjs --force          # ekstrak ulang semua
node scripts/extract-book-texts.mjs --only BK-001    # satu buku (id/kode)
node scripts/extract-book-texts.mjs --limit 5        # batasi jumlah
node scripts/extract-book-texts.mjs --recheck        # bersihkan & hitung ulang kualitas teks
```

## 3b. Buku Baru Otomatis Diproses

Saat Admin/Guru menambah buku baru atau mengganti URL file buku:

1. Frontend memanggil `POST /api/book-text/extract` → server lokal menjalankan
   script ekstraksi + OCR lokal di latar belakang (antrian per buku).
2. Jika endpoint server tidak tersedia (mis. deploy Vercel tanpa proses server),
   frontend otomatis mengekstrak teks PDF di browser lalu mengunggahnya ke
   `POST /api/book-text/:bookId` (Supabase/cache server).
3. Saat halaman dimuat, staff juga mengecek manifest `/api/book-texts` dan
   memproses otomatis buku yang belum punya cache teks.
4. Buku yang sudah punya cache teks layak (`hasText`) tidak diproses ulang.
   OCR otomatis aktif untuk buku baru (`AUTO_OCR_BOOKS=false` untuk mematikan).

## 4. OCR Lokal untuk Buku Scan/Gambar

Buku yang PDF-nya berupa scan/gambar (tidak punya teks materi) diproses dengan
**Tesseract.js** (OCR lokal, bukan API AI):

```bash
npm run extract:books:ocr
# atau buku tertentu:
node scripts/extract-book-texts.mjs --ocr --only BK-030
```

Opsi OCR:
- `--ocr-workers 4` → jumlah worker paralel (default 2)
- `--ocr-lang ind+eng` → bahasa OCR (default Indonesia + Inggris)
- `--ocr-scale 2.0` → resolusi render halaman sebelum OCR
- `--ocr-max-pages 2` → batas halaman (untuk uji coba)

File bahasa OCR (`*.traineddata`) di-cache di `server/data/tessdata/`
(tidak ikut di-commit, diunduh otomatis sekali saat OCR pertama).

## 5. Deploy Vercel + Supabase

1. Jalankan `supabase_book_texts.sql` di Supabase SQL Editor.
2. Set environment variable di Vercel:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Endpoint `api/book-text/[bookId].js` dan `api/book-texts.js` otomatis memakai Supabase.
4. Teks hasil ekstraksi lokal dapat diunggah lewat endpoint `POST /api/book-text/:bookId`
   atau (jika perlu) buat script sinkronisasi ke Supabase.

## 6. Mode AI Gemini + Rotasi 2 API Key

Isi environment (lokal `.env` dan Vercel):

```env
# Cara 1: dua key dalam satu variabel
GEMINI_API_KEY=key_pertama,key_kedua

# Cara 2: variabel terpisah
GEMINI_API_KEY_1=key_pertama
GEMINI_API_KEY_2=key_kedua

# Opsional
GEMINI_MODEL=gemini-2.5-flash-lite
GEMINI_DAILY_LIMIT=200
```

- Jika key pertama limit (429) / tidak valid (401/403), server otomatis memakai key berikutnya.
- Pemakaian harian per key dicatat di Supabase tabel `copilot_ai_usage` (jalankan `supabase_ai_usage.sql`) atau `server/data/copilot_ai_usage.json` di lokal.
- Sisa kuota tampil pada tombol `✨ AI Gemini` di Copilot.
- Default batas harian 200 request/key (sesuaikan `GEMINI_DAILY_LIMIT` dengan kuota gratis akun Anda).

### Sumber API Key Gemini untuk Copilot
- Prioritas utama: daftar API key di menu **Database & Kuota API Gemini (Super Admin)** yang tersimpan di Google Sheet `API_Keys` (diambil lewat Apps Script `getApiKeys`).
- Jika menu belum berisi key, baru memakai fallback environment (`GEMINI_API_KEY` / `GEMINI_API_KEY_1` dst).
- Agar pemakaian Copilot ikut menambah kolom pemakaian di menu, deploy ulang `backend/Controller.gs` (action `incrementKeyUsage`) dan `backend/Model.gs` ke Apps Script.
