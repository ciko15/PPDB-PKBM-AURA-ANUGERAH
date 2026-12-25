#!/usr/bin/env node
/**
 * Ekstrak teks SEMUA buku PKBM menjadi cache terpusat untuk Tutor Belajar AI Lokal.
 *
 * Cara pakai:
 *   node scripts/extract-book-texts.mjs                # ekstrak semua buku dari buku_database_seed.json
 *   node scripts/extract-book-texts.mjs --from-sheet   # ambil katalog terbaru dari Google Sheet "Buku"
 *   node scripts/extract-book-texts.mjs --force        # ekstrak ulang semua walau sudah ada
 *   node scripts/extract-book-texts.mjs --only BK-001  # hanya satu buku (id atau kode)
 *   node scripts/extract-book-texts.mjs --limit 5      # batasi jumlah buku
 *   node scripts/extract-book-texts.mjs --ocr          # OCR lokal (Tesseract) untuk buku scan/gambar
 *   node scripts/extract-book-texts.mjs --ocr --only BK-030
 *   node scripts/extract-book-texts.mjs --ocr --ocr-workers 4 --ocr-lang ind+eng
 *
 * Output:
 *   server/data/book_texts/<bookId>.json  (teks per halaman)
 *   server/data/book_texts/manifest.json  (ringkasan semua buku)
 *
 * Semua proses lokal memakai pdfjs-dist. Tidak memakai API AI apa pun.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import dotenv from 'dotenv';

const require = createRequire(import.meta.url);
// Polyfill agar pdfjs-dist v4 bisa render canvas di Node.js < 20.16
if (typeof process.getBuiltinModule !== 'function') {
  process.getBuiltinModule = (id) => require(id);
}
const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
// Gunakan node-canvas untuk rendering halaman PDF (kompatibel dengan fill(path) pada pdfjs-dist)
const { createCanvas } = require('canvas');
const { createWorker } = require('tesseract.js');

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'server', 'data', 'book_texts');
const MANIFEST_FILE = path.join(OUT_DIR, 'manifest.json');
const SEED_FILE = path.join(ROOT_DIR, 'buku_database_seed.json');

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const getArg = (name, fallback = '') => {
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  const pref = args.find(a => a.startsWith(name + '='));
  return pref ? pref.slice(name.length + 1) : fallback;
};

const FORCE = hasFlag('--force');
const FROM_SHEET = hasFlag('--from-sheet');
const ONLY = getArg('--only', '').trim();
const LIMIT = parseInt(getArg('--limit', '0'), 10) || 0;
const DELAY_MS = parseInt(getArg('--delay', '350'), 10) || 0;
const CATALOG_FILE = getArg('--catalog', '');
const OUT_OVERRIDE = getArg('--out', '');
const OUT_DIR_FINAL = OUT_OVERRIDE ? path.resolve(ROOT_DIR, OUT_OVERRIDE) : OUT_DIR;
const MANIFEST_FILE_FINAL = path.join(OUT_DIR_FINAL, 'manifest.json');

// Opsi OCR lokal (Tesseract.js) untuk PDF hasil scan/gambar
const OCR_ENABLED = hasFlag('--ocr');
const OCR_WORKERS = Math.max(1, Math.min(8, parseInt(getArg('--ocr-workers', '2'), 10) || 2));
const OCR_SCALE = Math.max(1, Math.min(3.5, parseFloat(getArg('--ocr-scale', '2.0')) || 2.0));
const OCR_LANG = getArg('--ocr-lang', 'ind+eng');
const OCR_MAX_PAGES = parseInt(getArg('--ocr-max-pages', '0'), 10) || 0;
const PUSH_SUPABASE = hasFlag('--push-supabase');
const TESSDATA_CACHE_DIR = path.join(ROOT_DIR, 'server', 'data', 'tessdata');

// CanvasFactory khusus agar pdfjs-dist memakai @napi-rs/canvas yang sama (menghindari crash render)
class NodeCanvasFactory {
  create(width, height) {
    const canvas = createCanvas(width, height);
    return { canvas, context: canvas.getContext('2d') };
  }
  reset(canvasAndContext, width, height) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }
  destroy(canvasAndContext) {
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

let ocrWorkerPool = null;
async function getOcrWorkerPool() {
  if (ocrWorkerPool) return ocrWorkerPool;
  fs.mkdirSync(TESSDATA_CACHE_DIR, { recursive: true });
  console.log(`🔤 Menyiapkan ${OCR_WORKERS} worker OCR lokal (${OCR_LANG})...`);
  ocrWorkerPool = [];
  for (let i = 0; i < OCR_WORKERS; i++) {
    const worker = await createWorker(OCR_LANG, 1, {
      cachePath: TESSDATA_CACHE_DIR
    });
    ocrWorkerPool.push(worker);
  }
  return ocrWorkerPool;
}

async function terminateOcrPool() {
  if (!ocrWorkerPool) return;
  for (const w of ocrWorkerPool) {
    try { await w.terminate(); } catch (e) { }
  }
  ocrWorkerPool = null;
}

async function renderPdfPageToPng(doc, pageNumber, scale = 2.0) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const png = canvas.toBuffer('image/png');
  try { page.cleanup(); } catch (e) { }
  return png;
}

async function ocrPdfPages(pdfBuffer, pageNumbers, onProgress) {
  if (!pageNumbers.length) return new Map();
  const workers = await getOcrWorkerPool();
  const doc = await pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
    CanvasFactory: NodeCanvasFactory
  }).promise;

  const results = new Map();
  let nextIndex = 0;
  let done = 0;
  const targets = OCR_MAX_PAGES > 0 ? pageNumbers.slice(0, OCR_MAX_PAGES) : pageNumbers;

  async function workerLoop(worker) {
    while (true) {
      const myIdx = nextIndex++;
      if (myIdx >= targets.length) return;
      const pageNo = targets[myIdx];
      try {
        const png = await renderPdfPageToPng(doc, pageNo, OCR_SCALE);
        const out = await worker.recognize(png);
        const text = cleanBoilerplateText(String(out?.data?.text || ''))
          .replace(/\u000c/g, '')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        results.set(pageNo, text);
      } catch (e) {
        if (!globalThis.__ocrWarned) {
          globalThis.__ocrWarned = true;
          console.warn(`\n⚠️  OCR error hal. ${pageNo}: ${e.message}`);
        }
        results.set(pageNo, '');
      }
      done++;
      if (typeof onProgress === 'function') onProgress(done, targets.length, pageNo);
    }
  }

  await Promise.all(workers.map(w => workerLoop(w)));
  try { await doc.destroy(); } catch (e) { }
  return results;
}

async function extractBookTextsFromBuffer(pdfBuffer, options = {}) {
  const base = await extractPagesFromPdfBuffer(pdfBuffer);
  let evaluated = evaluatePages(base.pages);
  let pages = evaluated.pages;
  let ocrAppliedPages = [];
  if (options.ocr) {
    // OCR halaman yang belum punya teks materi
    const needOcr = [];
    for (const p of pages) {
      if ((p.text || '').trim().length < 25) needOcr.push(p.page);
    }
    if (needOcr.length) {
      const ocrMap = await ocrPdfPages(pdfBuffer, needOcr, options.onOcrProgress);
      pages = pages.map(p => {
        const ocrText = ocrMap.get(p.page);
        if (ocrText && ocrText.length > (p.text || '').length) {
          ocrAppliedPages.push(p.page);
          return { page: p.page, text: ocrText };
        }
        return p;
      });
      evaluated = evaluatePages(pages);
      pages = evaluated.pages;
    }
  }
  return {
    totalPages: base.totalPages,
    pages,
    textPages: evaluated.textPages,
    meaningfulChars: evaluated.meaningfulChars,
    hasText: evaluated.hasText,
    ocrAppliedPages
  };
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// Sinkronkan semua cache teks buku lokal ke Supabase (untuk deploy Vercel)
async function pushBookTextsToSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  if (!url || !key) {
    throw new Error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diset di environment/.env.');
  }
  if (!fs.existsSync(OUT_DIR_FINAL)) throw new Error('Folder output book_texts belum ada. Jalankan ekstraksi terlebih dahulu.');
  const files = fs.readdirSync(OUT_DIR_FINAL).filter(f => f.endsWith('.json') && f !== 'manifest.json');
  const rows = [];
  for (const file of files) {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(OUT_DIR_FINAL, file), 'utf8'));
      if (!r || !r.bookId) continue;
      rows.push({
        book_id: String(r.bookId),
        nama: r.nama || '',
        display_nama: r.displayNama || '',
        jenjang: r.jenjang || '',
        display_jenjang: r.displayJenjang || '',
        mapel: r.mapel || '',
        display_mapel: r.displayMapel || '',
        display_kelas: r.displayKelas || '',
        total_hal: parseInt(r.totalHal, 10) || r.totalPages || 0,
        total_pages: parseInt(r.totalPages, 10) || (Array.isArray(r.pages) ? r.pages.length : 0),
        text_pages: parseInt(r.textPages, 10) || 0,
        meaningful_chars: parseInt(r.meaningfulChars, 10) || 0,
        has_text: Boolean(r.hasText),
        ocr_applied: Boolean(r.ocrApplied),
        ocr_pages: Array.isArray(r.ocrPages) ? r.ocrPages : [],
        pages: Array.isArray(r.pages) ? r.pages : [],
        source: r.source || '',
        extracted_at: r.extractedAt || new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    } catch (e) { }
  }
  if (!rows.length) {
    console.log('ℹ️  Tidak ada file teks buku untuk diunggah.');
    return;
  }
  const baseUrl = String(url).replace(/\/+$/, '');
  console.log(`⬆️  Mengunggah ${rows.length} teks buku ke Supabase...`);
  for (let i = 0; i < rows.length; i += 5) {
    const batch = rows.slice(i, i + 5);
    const res = await fetch(`${baseUrl}/rest/v1/book_texts?on_conflict=book_id`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(batch)
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Supabase HTTP ${res.status}: ${txt.slice(0, 250)}`);
    }
    console.log(`   ✅ ${Math.min(i + 5, rows.length)}/${rows.length}`);
  }
  console.log('✅ Semua teks buku berhasil disinkronkan ke Supabase.');
}

// Tulis/merge satu entri manifest ke disk dengan aman (tidak menimpa update proses lain)
function upsertManifestEntry(entry) {
  if (!entry || !entry.bookId) return;
  let diskList = [];
  try {
    if (fs.existsSync(MANIFEST_FILE_FINAL)) {
      const parsed = JSON.parse(fs.readFileSync(MANIFEST_FILE_FINAL, 'utf8'));
      if (Array.isArray(parsed)) diskList = parsed;
    }
  } catch (e) { diskList = []; }
  const map = new Map();
  diskList.forEach(item => { if (item && item.bookId) map.set(String(item.bookId), item); });
  map.set(String(entry.bookId), entry);
  fs.writeFileSync(MANIFEST_FILE_FINAL, JSON.stringify([...map.values()], null, 2), 'utf8');
}

function buildPageTextFromItems(items) {
  let out = '';
  (items || []).forEach(it => {
    const str = it && it.str ? it.str : '';
    if (!str) {
      if (it && it.hasEOL) out += '\n';
      return;
    }
    out += str;
    if (it && it.hasEOL) out += '\n';
    else out += ' ';
  });
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Bersihkan baris boilerplate hasil cetak-halaman (URL, timestamp, nomor halaman)
function cleanBoilerplateText(text) {
  const lines = String(text || '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(l => l.trim())
    .filter(l => {
      if (!l) return false;
      if (/^https?:\/\//i.test(l)) return false;
      if (/^\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}[.:]\d{2}/.test(l)) return false;
      if (/^\d+\s*\/\s*\d+$/.test(l)) return false;
      if (/^(page|hal\.?|halaman)\s*\d+(\s*\/\s*\d+)?$/i.test(l)) return false;
      return true;
    });
  return lines.join('\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- Deteksi judul & mapel asli dari isi buku (memperbaiki metadata katalog yang tidak cocok) ----------
function fixOcrChars(s) {
  return String(s || '')
    .replace(/Ɵ/g, 'ti')
    .replace(/Ğ/g, 'G')
    .replace(/ƚ/g, 't')
    .replace(/\s+/g, ' ')
    .trim();
}

const SUBJECT_RULES = [
  [/Matema\s*tika|Matematika/i, 'Matematika'],
  [/Bahasa\s+Indonesia/i, 'Bahasa Indonesia'],
  [/Bahasa\s+Inggris|English/i, 'Bahasa Inggris'],
  [/Ilmu\s+Pengetahuan\s+Alam|\(IPA\)|\bIPA\b/i, 'IPA'],
  [/Ilmu\s+Pengetahuan\s+Sosial|\bIPS\b/i, 'IPS'],
  [/Fisika/i, 'Fisika'],
  [/Kimia/i, 'Kimia'],
  [/Biologi/i, 'Biologi'],
  [/Sejarah\s+Indonesia/i, 'Sejarah Indonesia'],
  [/Geografi/i, 'Geografi'],
  [/Sosiologi/i, 'Sosiologi'],
  [/Ekonomi/i, 'Ekonomi'],
  [/Prakarya(?:\s+dan\s+Kewirausahaan)?|Kewirausahaan/i, 'Prakarya'],
  [/Pendidikan\s+Pancasila\s+dan\s+Kewarganegaraan|\bPPKn\b/i, 'PPKn'],
  [/PJOK|Pendidikan\s+Jasmani/i, 'PJOK'],
  [/Seni\s+Budaya/i, 'Seni Budaya']
];

function detectBookMetadata(rawPages) {
  const pages = (rawPages || []).slice(0, 8).map(p => fixOcrChars(p.text));
  const result = { title: '', mapel: '', jenjang: '', kelas: '' };

  for (const p of pages) {
    if (!result.title) {
      let m = p.match(/Modul\s+Tema\s*\d+\s*[:\-]\s*([^=\n]+?)(?=\s*(?:=|Penulis|Penyusun|Diterbitkan|Editor|Kata Pengantar|Preface|Modul Dinamis|Petunjuk|$))/i);
      if (!m) m = p.match(/Modul\s+Tema\s*\d+\s*[:\-]\s*([^=\n]+?)(?=\s*(?:Kata Pengantar|Preface|$))/i);
      if (m && m[1]) {
        let t = fixOcrChars(m[1])
          .replace(/^(?:i{1,3}|iv)\s+/i, '')
          .replace(/^[.,:;\-\s]+/, '')
          .replace(/[\s=:;\-]+$/g, '')
          .replace(/\s+(?:wu|w|P|ii|iii|iv|as|m)$/i, '')
          .trim();
        t = t.replace(/^(?:Matematika|Bahasa\s+Indonesia|Bahasa\s+Inggris|Ilmu\s+Pengetahuan\s+Alam(?:\s*\(IPA\))?|Ilmu\s+Pengetahuan\s+Sosial(?:\s*\(IPS\))?|Prakarya(?:\s+dan\s+Kewirausahaan)?|Pendidikan\s+Pancasila\s+dan\s+Kewarganegaraan|Sejarah\s+Indonesia|Sosiologi|Geografi|Ekonomi|Fisika|Kimia|Biologi|PPKn|PJOK|Seni\s+Budaya)\s*(?:Paket\s+[ABC][^A-Z]*?)?(?:Modul\s+Tema\s*\d+\s*[:\-]?\s*)?/i, '').trim();
        if (t) t = t.charAt(0).toUpperCase() + t.slice(1);
        if (t.length >= 4 && t.length <= 110 && !/^(Hak Cipta|Kata Pengantar|Daftar Isi|Modul|Petunjuk|Pengantar|Halaman)/i.test(t) && !/[|©“”]/.test(t)) {
          result.title = t;
        }
      }
    }

    if (!result.mapel) {
      const lines = p.split(/\n+/);
      for (const line of lines) {
        if (!/Paket\s+[ABC]\b/i.test(line)) continue;
        const seg = line.slice(0, line.search(/Paket\s+[ABC]\b/i));
        for (const [re, name] of SUBJECT_RULES) {
          if (re.test(seg)) { result.mapel = name; break; }
        }
        if (result.mapel) break;
      }
      if (!result.mapel) {
        for (const [re, name] of SUBJECT_RULES) {
          if (re.test(p)) { result.mapel = name; break; }
        }
      }
    }

    if (!result.jenjang) {
      const jm = p.match(/Paket\s+([ABC])\b/i);
      if (jm) result.jenjang = 'Paket ' + jm[1].toUpperCase();
    }
    if (!result.kelas) {
      const km = p.match(/Kelas\s+(IV|V|VI|VII|VIII|IX|X|XI|XII)\b/i);
      if (km) result.kelas = 'Kelas ' + km[1].toUpperCase();
    }
    if (result.title && result.mapel && result.jenjang) break;
  }
  return result;
}

// Nilai apakah halaman benar-benar berisi teks materi (bukan cuma URL/header hasil print)
function evaluatePages(pages) {
  let textPages = 0;
  let meaningfulChars = 0;
  const cleanedPages = (pages || []).map(p => {
    const cleaned = cleanBoilerplateText(p.text);
    if (cleaned.length >= 25) textPages++;
    meaningfulChars += cleaned.length;
    return { page: parseInt(p.page, 10) || 1, text: cleaned };
  });
  const hasText = textPages >= 1 && meaningfulChars >= 300;
  return { pages: cleanedPages, textPages, meaningfulChars, hasText };
}

function extractDriveFileId(book) {
  if (book.id && (String(book.id).length > 20 || !String(book.id).startsWith('BK-'))) {
    return String(book.id);
  }
  const src = book.file || book.download || '';
  const m = String(src).match(/\/d\/([a-zA-Z0-9_-]+)/) || String(src).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

async function downloadPdf(book) {
  const fileId = extractDriveFileId(book);
  const urls = [];
  if (fileId) {
    urls.push(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`);
    urls.push(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`);
  }
  if (book.file && /^https?:\/\//i.test(book.file)) {
    if (book.file.includes('/preview')) {
      urls.push(book.file.replace('/preview', '/download'));
    } else {
      urls.push(book.file);
    }
  }
  const seen = new Set();
  let lastErr = null;
  for (const url of urls) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.slice(0, 5).toString() !== '%PDF-') {
        throw new Error('Respons bukan file PDF (mungkin butuh izin akses Google Drive)');
      }
      return buf;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('URL file PDF tidak ditemukan');
}

async function extractPagesFromPdfBuffer(buffer) {
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0
  });
  const doc = await loadingTask.promise;
  const totalPages = doc.numPages;
  const pages = [];
  for (let p = 1; p <= totalPages; p++) {
    let text = '';
    try {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      text = buildPageTextFromItems(content.items);
      page.cleanup();
    } catch (e) {
      text = '';
    }
    pages.push({ page: p, text });
  }
  try { await doc.destroy(); } catch (e) { }
  return { totalPages, pages };
}

async function loadCatalogFromSheet() {
  const credsPath = path.join(ROOT_DIR, 'server', 'config', 'credentials.json');
  if (!fs.existsSync(credsPath)) {
    throw new Error('server/config/credentials.json tidak ditemukan untuk --from-sheet');
  }
  const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
  const spreadsheetId = process.env.SPREADSHEET_ID || '1MGmf21rJRhLw29cxMEm2vLz2ogfLI0ebxjlOj_OfE-g';
  const auth = new JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });
  const doc = new GoogleSpreadsheet(spreadsheetId, auth);
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle['Buku'];
  if (!sheet) throw new Error('Sheet "Buku" tidak ditemukan di Spreadsheet');
  const rows = await sheet.getRows();
  return rows.map(r => {
    const raw = r.toObject();
    const id = String(raw['ID'] || '').trim();
    return {
      id,
      kode: raw['Kode'] || '',
      nama: raw['Nama'] || '',
      jenjang: raw['Jenjang'] || '',
      kategori: raw['Kategori'] || '',
      mapel: raw['Kategori'] || '',
      totalHal: parseInt(raw['TotalHal'] || 30, 10) || 30,
      file: raw['File'] || '',
      download: raw['File'] || '',
      keterangan: raw['Keterangan'] || ''
    };
  }).filter(b => b.id);
}

async function loadCatalog() {
  if (FROM_SHEET) {
    console.log('📥 Mengambil katalog buku dari Google Sheet "Buku"...');
    return await loadCatalogFromSheet();
  }
  if (CATALOG_FILE) {
    const p = path.resolve(ROOT_DIR, CATALOG_FILE);
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.bukuList)) return parsed.bukuList;
    throw new Error('Format katalog tidak dikenali (harus array buku atau {bukuList: [...]})');
  }
  if (!fs.existsSync(SEED_FILE)) throw new Error('buku_database_seed.json tidak ditemukan');
  const parsed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  return Array.isArray(parsed) ? parsed : (parsed.bukuList || []);
}

async function main() {
  fs.mkdirSync(OUT_DIR_FINAL, { recursive: true });

  // Mode khusus: hanya push cache teks buku lokal ke Supabase
  const onlyPush = PUSH_SUPABASE && !FORCE && !OCR_ENABLED && !FROM_SHEET && !ONLY && !LIMIT && !hasFlag('--recheck');
  if (onlyPush) {
    await pushBookTextsToSupabase();
    return;
  }

  // Mode --recheck: bersihkan & hitung ulang kualitas teks dari file yang sudah ada tanpa unduh ulang
  if (hasFlag('--recheck')) {
    const files = fs.readdirSync(OUT_DIR_FINAL).filter(f => f.endsWith('.json') && f !== 'manifest.json');
    const manifest = [];
    let usable = 0, unusable = 0;
    for (const file of files) {
      const filePath = path.join(OUT_DIR_FINAL, file);
      const record = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const evaluated = evaluatePages(record.pages || []);
      record.pages = evaluated.pages;
      record.totalPages = evaluated.pages.length;
      record.textPages = evaluated.textPages;
      record.meaningfulChars = evaluated.meaningfulChars;
      record.hasText = evaluated.hasText;
      const detectedMeta = detectBookMetadata(evaluated.pages);
      if (detectedMeta.title) record.displayNama = detectedMeta.title;
      if (detectedMeta.mapel) record.displayMapel = detectedMeta.mapel;
      if (detectedMeta.jenjang) record.displayJenjang = detectedMeta.jenjang;
      if (detectedMeta.kelas) record.displayKelas = detectedMeta.kelas;
      record.recheckedAt = new Date().toISOString();
      fs.writeFileSync(filePath, JSON.stringify(record), 'utf8');
      if (evaluated.hasText) usable++; else unusable++;
      manifest.push({
        bookId: record.bookId,
        kode: record.kode || '',
        nama: record.nama || '',
        displayNama: record.displayNama || '',
        jenjang: record.jenjang || '',
        displayJenjang: record.displayJenjang || '',
        mapel: record.mapel || '',
        displayMapel: record.displayMapel || '',
        displayKelas: record.displayKelas || '',
        totalHal: record.totalHal || record.totalPages,
        totalPages: record.totalPages,
        textPages: record.textPages,
        meaningfulChars: record.meaningfulChars,
        hasText: record.hasText,
        ocrApplied: Boolean(record.ocrApplied),
        ocrPages: record.ocrPages || [],
        extractedAt: record.extractedAt || null,
        sizeBytes: fs.statSync(filePath).size
      });
    }
    manifest.sort((a, b) => String(a.kode || '').localeCompare(String(b.kode || '')));
    fs.writeFileSync(MANIFEST_FILE_FINAL, JSON.stringify(manifest, null, 2), 'utf8');
    console.log(`🔍 Recheck selesai: ${usable} buku layak teks, ${unusable} buku tanpa teks materi (scan/gambar).`);
    console.log(`📄 Manifest diperbarui: ${path.relative(ROOT_DIR, MANIFEST_FILE_FINAL)}`);
    if (PUSH_SUPABASE) await pushBookTextsToSupabase();
    return;
  }

  let catalog = await loadCatalog();
  if (ONLY) {
    const key = ONLY.toLowerCase();
    catalog = catalog.filter(b => String(b.id).toLowerCase() === key || String(b.kode || '').toLowerCase() === key || String(b.nama || '').toLowerCase().includes(key));
  }
  if (LIMIT > 0) catalog = catalog.slice(0, LIMIT);

  console.log(`📚 Total katalog diekstrak: ${catalog.length} buku`);
  console.log(`📁 Output: ${path.relative(ROOT_DIR, OUT_DIR_FINAL)}`);

  const manifest = new Map();
  if (fs.existsSync(MANIFEST_FILE_FINAL)) {
    try {
      const old = JSON.parse(fs.readFileSync(MANIFEST_FILE_FINAL, 'utf8'));
      (Array.isArray(old) ? old : []).forEach(item => {
        if (item && item.bookId) manifest.set(String(item.bookId), item);
      });
    } catch (e) { }
  }

  let success = 0, skipped = 0, failed = 0, noText = 0;
  for (let i = 0; i < catalog.length; i++) {
    const book = catalog[i];
    const bookId = String(book.id || '').trim();
    const safeId = bookId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const outFile = path.join(OUT_DIR_FINAL, `${safeId}.json`);
    const label = `[${i + 1}/${catalog.length}] ${book.kode ? book.kode + ' · ' : ''}${book.nama || bookId}`;

    if (!bookId) {
      console.log(`⏭️  ${label} — ID buku kosong, dilewati`);
      skipped++;
      continue;
    }

    if (!FORCE && fs.existsSync(outFile)) {
      try {
        const existing = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        if (existing && Array.isArray(existing.pages) && existing.pages.length > 0) {
          const evaluated = evaluatePages(existing.pages);
          const needsOcrRetry = OCR_ENABLED && !evaluated.hasText && !existing.ocrApplied;
          if (!needsOcrRetry) {
            upsertManifestEntry({
              bookId,
              kode: book.kode || existing.kode || '',
              nama: book.nama || existing.nama || '',
              displayNama: existing.displayNama || '',
              jenjang: book.jenjang || existing.jenjang || '',
              displayJenjang: existing.displayJenjang || '',
              mapel: book.mapel || book.kategori || existing.mapel || '',
              displayMapel: existing.displayMapel || '',
              displayKelas: existing.displayKelas || '',
              totalHal: book.totalHal || existing.totalHal || existing.pages.length,
              totalPages: existing.pages.length,
              textPages: evaluated.textPages,
              meaningfulChars: evaluated.meaningfulChars,
              hasText: evaluated.hasText,
              ocrApplied: Boolean(existing.ocrApplied),
              ocrPages: existing.ocrPages || [],
              extractedAt: existing.extractedAt || null,
              sizeBytes: fs.statSync(outFile).size
            });
            console.log(`⏭️  ${label} — sudah ada (pakai --force untuk ekstrak ulang)`);
            skipped++;
            continue;
          }
        }
      } catch (e) { /* file rusak -> ekstrak ulang */ }
    }

    process.stdout.write(`⏳ ${label} — mengunduh & mengekstrak${OCR_ENABLED ? '+OCR' : ''}... `);
    try {
      const pdfBuffer = await downloadPdf(book);
      const extracted = await extractBookTextsFromBuffer(pdfBuffer, {
        ocr: OCR_ENABLED,
        onOcrProgress: (done, total, pageNo) => {
          if (done === total || done % 3 === 0) {
            process.stdout.write(`\r   🔤 OCR ${done}/${total} hal (hal. ${pageNo})... `);
          }
        }
      });
      if (OCR_ENABLED && extracted.ocrAppliedPages.length) process.stdout.write('\n');
      const { totalPages, pages, textPages, meaningfulChars, hasText } = extracted;
      const detectedMeta = detectBookMetadata(pages);
      const record = {
        bookId,
        kode: book.kode || '',
        nama: book.nama || '',
        displayNama: detectedMeta.title || '',
        jenjang: book.jenjang || '',
        displayJenjang: detectedMeta.jenjang || '',
        mapel: book.mapel || book.kategori || '',
        displayMapel: detectedMeta.mapel || '',
        displayKelas: detectedMeta.kelas || '',
        totalHal: book.totalHal || totalPages,
        totalPages,
        textPages,
        meaningfulChars,
        hasText,
        ocrApplied: extracted.ocrAppliedPages.length > 0,
        ocrPages: extracted.ocrAppliedPages,
        extractedAt: new Date().toISOString(),
        source: extracted.ocrAppliedPages.length > 0 ? 'pdfjs-dist+tesseract-ocr' : 'pdfjs-dist',
        pages
      };
      fs.writeFileSync(outFile, JSON.stringify(record), 'utf8');
      upsertManifestEntry({
        bookId,
        kode: record.kode,
        nama: record.nama,
        displayNama: record.displayNama,
        jenjang: record.jenjang,
        displayJenjang: record.displayJenjang,
        mapel: record.mapel,
        displayMapel: record.displayMapel,
        displayKelas: record.displayKelas,
        totalHal: record.totalHal,
        totalPages,
        textPages,
        meaningfulChars,
        hasText,
        ocrApplied: record.ocrApplied,
        ocrPages: record.ocrPages,
        extractedAt: record.extractedAt,
        sizeBytes: fs.statSync(outFile).size
      });
      if (hasText) {
        success++;
        console.log(`✅ ${textPages}/${totalPages} hal berteks${record.ocrApplied ? ` (OCR ${record.ocrPages.length} hal)` : ''} (${(fs.statSync(outFile).size / 1024).toFixed(0)} KB)`);
      } else {
        noText++;
        console.log(`⚠️  ${totalPages} hal, TIDAK ADA TEKS (kemungkinan PDF scan gambar)`);
      }
    } catch (err) {
      failed++;
      console.log(`❌ GAGAL: ${err.message}`);
    }

    if (DELAY_MS > 0 && i < catalog.length - 1) await sleep(DELAY_MS);
  }

  await terminateOcrPool();
  console.log('\n================ RINGKASAN ================');
  console.log(`✅ Berhasil diekstrak : ${success}`);
  console.log(`⏭️  Dilewati (sudah ada): ${skipped}`);
  console.log(`⚠️  PDF tanpa teks     : ${noText}`);
  console.log(`❌ Gagal              : ${failed}`);
  console.log(`📄 Manifest           : ${path.relative(ROOT_DIR, MANIFEST_FILE_FINAL)}`);
  console.log('Tips: jalankan ulang perintah yang sama untuk melanjutkan buku yang gagal/belum ada.');
  if (PUSH_SUPABASE) await pushBookTextsToSupabase();
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
