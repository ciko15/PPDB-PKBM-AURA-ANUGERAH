# Changelog SIGAP AURA

## [2.3.1] - 2026-12-25

### Perbaikan UI
- Warna teks, kartu ringkasan, tabel, kode API, badge status, dan form di menu Database & Kuota API Gemini disesuaikan agar terbaca di mode terang maupun gelap.

## [2.3.0] - 2026-12-25

### Integrasi API Key Menu Super Admin
- Copilot AI mengambil daftar API key Gemini langsung dari menu Database & Kuota API Gemini (Google Sheet API_Keys).
- Environment variable hanya menjadi fallback jika menu belum berisi key.
- Pemakaian Copilot AI menambah hitungan pemakaian key di menu (via action Apps Script incrementKeyUsage).
- Sisa kuota di Copilot mengikuti limit & pemakaian tiap key di menu.

## [2.2.0] - 2026-12-25

### Rotasi API Key Gemini & Kuota
- Mendukung banyak API key Gemini: `GEMINI_API_KEY=key1,key2` atau `GEMINI_API_KEY_1` / `GEMINI_API_KEY_2` dst.
- Otomatis pindah ke key berikutnya jika key limit/429/401/403.
- Pencatatan pemakaian & sisa kuota harian per key (Supabase `copilot_ai_usage` atau file lokal).
- Status sisa kuota tampil di tombol Mode AI Gemini (detail per key di tooltip).

## [2.1.2] - 2026-12-25

### Percakapan Kontekstual
- Pertanyaan lanjutan (mis. "contohnya?", "maksudnya?", "lanjutkan") otomatis memahami pertanyaan sebelumnya.
- Cache jawaban bersama memakai konteks pertanyaan sebelumnya agar tidak salah ambil jawaban.
- Mode AI Gemini menerima riwayat beberapa percakapan terakhir untuk jawaban yang menyambung.

## [2.1.1] - 2026-12-25

### Optimasi AI Gemini
- AI hanya dipakai untuk pertanyaan materi pembelajaran (multi_qa); info sekolah, hitungan, dan daftar mapel tetap lokal exact.
- Prompt ringkas, output maksimal 650 token, prioritas model lite.
- Batas 30 panggilan AI/hari per akun + cache jawaban bersama lintas pengguna.
- Guardrail pertanyaan di luar cakupan sekolah/pembelajaran.

## [2.1.0] - 2026-12-25

### Fitur Baru
- Mode AI Gemini opsional pada Copilot (toggle AI Gemini / Lokal) dengan fallback otomatis ke mesin lokal.
- Validasi angka/fakta jawaban AI terhadap jawaban lokal.
- Routing pertanyaan profil sekolah (NPSN, alamat, visi/misi, kepala sekolah, kontak, program) ke data Profil Lembaga.
- Perbaikan ringkasan materi per mapel, topik buku, dan pemecah singkatan.

## [2.0.0] - 2026-12-25

### Fitur Baru
- Tutor Belajar AI Lokal tanpa API AI (pencarian teks buku, ringkasan, kuis, catatan belajar).
- Ekstraksi teks seluruh buku + OCR lokal Tesseract untuk PDF scan.
- Sinkronisasi cache teks buku ke Supabase (`npm run sync:book-texts`).
- Copilot lintas buku dengan sumber: buku, informasi sekolah, forum Q&A, dan komentar kegiatan.
- Solver matematika deterministik: aritmatika, persentase, persamaan linear satu variabel.
- Deteksi dan tampilan rumus dari halaman buku.
- Cuplikan halaman asli buku (gambar/diagram) lewat popup kecil.
- Chat melayang bulat di menu Materi & Buku Pelajaran.
- Riwayat chat pribadi, arsip percakapan, dan riwayat pertanyaan bersama semua pengguna.
- Fitur komentar/tanya jawab pada menu Informasi Kegiatan & Warta PKBM.
- Penyimpanan riwayat baca & jam belajar ke backend/Supabase.
- API Vercel untuk reading history, copilot history, kegiatan comments, dan book texts.

### Perbaikan
- Kartu library buku dibuat seragam dan lebih ringkas.
- Popup Copilot tanpa background blur dan selalu tampil di atas overlay.
- Jawaban Copilot menjawab pertanyaan terlebih dahulu baru menampilkan korelasi referensi.
- Jawaban hitungan murni tidak lagi menambahkan referensi buku yang tidak relevan.
- Judul & mapel buku dikoreksi otomatis berdasarkan isi PDF.
- Versioning aplikasi ditambahkan (`version.json`, tampilan versi di UI, cache busting aset).
