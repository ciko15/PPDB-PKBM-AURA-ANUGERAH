/*
 * PKBM Tutor Engine - "AI" Lokal Tanpa API
 * ------------------------------------------------------------------
 * Semua proses berjalan 100% di perangkat siswa (offline-friendly):
 *  - Pencarian materi berbasis TF-IDF sederhana (retrieval)
 *  - Jawaban ekstraktif dari kalimat buku + sitasi halaman
 *  - Ringkasan bab/buku (extractive summarization)
 *  - Generator kuis (cloze / pilihan ganda) dari isi buku
 * Tidak ada panggilan jaringan / API AI eksternal apa pun.
 */
(function (global) {
  'use strict';

  const STOPWORDS = new Set([
    'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'dengan', 'untuk', 'pada', 'adalah',
    'dalam', 'sebagai', 'akan', 'oleh', 'karena', 'juga', 'atau', 'tersebut', 'tidak',
    'bisa', 'dapat', 'ada', 'agar', 'lebih', 'telah', 'sudah', 'serta', 'saat', 'para',
    'sebuah', 'seorang', 'suatu', 'bagi', 'tentang', 'secara', 'harus', 'merupakan',
    'nya', 'pun', 'lah', 'kah', 'per', 'para', 'ialah', 'yaitu', 'yakni', 'antara',
    'melalui', 'seperti', 'misalnya', 'contoh', 'jika', 'bila', 'maka', 'tetapi', 'namun',
    'hanya', 'masih', 'belum', 'kita', 'kami', 'anda', 'kamu', 'mereka', 'dia', 'ia',
    'saya', 'aku', 'apa', 'siapa', 'bagaimana', 'mengapa', 'kenapa', 'kapan', 'mana',
    'berapa', 'apakah', 'adakah', 'jelaskan', 'sebutkan', 'tuliskan', 'uraikan',
    'mohon', 'tolong', 'bantu', 'bisa', 'dong', 'sih', 'deh', 'kak', 'min', 'ya',
    'gimana', 'gmn', 'bagaimanakah', 'berapakah', 'mau', 'ingin', 'pengen', 'pengin', 'belajar',
    'kali', 'dikali', 'dikalikan', 'dikurangi', 'dibagi', 'ditambah', 'hasilnya', 'sebanyak', 'total',
    'pelajari', 'mempelajari', 'materi', 'soal', 'mengenai', 'terangkan', 'kasih',
    'boleh', 'infokan', 'info', 'informasi', 'tampilkan', 'lihat', 'daftar', 'sebutkan',
    'buku', 'pelajaran', 'mapel', 'mata', 'materinya', 'saja', 'ajah', 'ada', 'isi', 'topik',
    'kurikulum', 'judul', 'bab', 'halaman', 'kelas', 'contohnya', 'macam', 'jenis',
    'semester', 'ganjil', 'genap', 'ajaran', 'tema', 'revisi', 'edisi', 'pdf', 'file', 'link',
    'modul', 'subbab', 'unit', 'materi', 'pelajarannya', 'bukunya',
    'kalau', 'kalo', 'tanya', 'ditanya', 'menanyakan', 'cuman', 'cuma', 'kayak', 'kaya',
    'please', 'explain', 'eksplain', 'about', 'material', 'materials', 'subject', 'tell', 'give',
    'can', 'could', 'would', 'you', 'do', 'does', 'how', 'what', 'why', 'where', 'when', 'which',
    'regarding', 'related', 'me', 'my', 'i', 'we',
    'tahu', 'tau', 'nih', 'yaa', 'kok', 'bang', 'cara', 'minta', 'coba', 'boleh',
    'sama', 'juga', 'banget', 'sekali', 'tolong', 'bantuin', 'mohon', 'kak', 'min',
    'contohnya', 'misal', 'misalnya', 'seperti', 'terus', 'lalu', 'terus', 'gak',
    'nggak', 'enggak', 'tidak', 'bukan', 'sudah', 'udah', 'dah', 'masih', 'lagi',
    'the', 'a', 'an', 'of', 'in', 'on', 'to', 'and', 'is', 'are', 'was', 'were', 'for',
    'with', 'that', 'this', 'it', 'as', 'by', 'be', 'or', 'from', 'at'
  ]);

  // Sinonim / perluasan kata kunci agar pertanyaan awam tetap menemukan materi yang tepat
  const SYNONYM_GROUPS = [
    ['hitung', 'perhitungan', 'menghitung', 'dihitung', 'penghitungan', 'hitunglah', 'berhitung', 'aritmatika', 'aritmetika', 'bilangan', 'angka', 'operasi', 'penjumlahan', 'pengurangan', 'perkalian', 'pembagian', 'pecahan', 'persamaan', 'aljabar'],
    ['tambah', 'penjumlahan', 'menjumlahkan', 'menambah', 'plus'],
    ['kurang', 'pengurangan', 'mengurangi', 'minus', 'selisih'],
    ['kali', 'perkalian', 'mengalikan', 'dikali', 'mengkalikan'],
    ['bagi', 'pembagian', 'membagi', 'dibagi'],
    ['bilangan', 'angka', 'nomor', 'numerik', 'nilai'],
    ['pecahan', 'desimal', 'persen', 'persentase'],
    ['persamaan', 'aljabar', 'variabel', 'plsv', 'linear', 'pertidaksamaan'],
    ['matematika', 'hitung', 'bilangan', 'operasi'],
    ['fotosintesis', 'klorofil'],
    ['ekosistem', 'ekologi'],
    ['pancasila', 'sila', 'ideologi'],
    ['pasar', 'penjual', 'pembeli', 'transaksi', 'jual', 'beli'],
    ['energi', 'kalor', 'termokimia', 'panas'],
    ['makhluk', 'organisme', 'biologi'],
    ['sejarah', 'peristiwa', 'masa lalu', 'kronologi'],
    ['negara', 'pemerintahan', 'warga', 'hukum', 'kewajiban', 'hak'],
    ['sosial', 'masyarakat', 'interaksi', 'kelompok'],
    ['geografi', 'bumi', 'litosfer', 'iklim', 'cuaca', 'peta'],
    ['tata', 'surat', 'kalimat', 'paragraf', 'teks', 'bahasa']
  ];
  const SYNONYM_MAP = Object.create(null);
  for (const group of SYNONYM_GROUPS) {
    for (const word of group) {
      const key = cleanToken(word);
      if (!key) continue;
      if (!SYNONYM_MAP[key]) SYNONYM_MAP[key] = new Set();
      for (const other of group) {
        const o = cleanToken(other);
        if (o && o !== key) SYNONYM_MAP[key].add(o);
      }
    }
  }

  // Stemming ringan bahasa Indonesia untuk mencocokkan perhitungan ↔ menghitung ↔ hitungan
  function stemToken(tok) {
    let t = String(tok || '').toLowerCase();
    if (t.length <= 4) return t;
    const suffixes = ['kannya', 'annya', 'kan', 'nya', 'lah', 'kah', 'an', 'i'];
    for (const suf of suffixes) {
      if (t.length > suf.length + 3 && t.endsWith(suf)) {
        t = t.slice(0, -suf.length);
        break;
      }
    }
    const prefixes = ['menge', 'penge', 'meng', 'meny', 'peng', 'peny', 'mem', 'men', 'pem', 'pen', 'per', 'ber', 'ter', 'me', 'pe', 'di', 'ke', 'se'];
    for (const pre of prefixes) {
      if (t.length > pre.length + 3 && t.startsWith(pre)) {
        t = t.slice(pre.length);
        break;
      }
    }
    return t;
  }

  const LOW_WEIGHT_TOKENS = new Set(['dasar', 'umum', 'sederhana', 'mudah', 'awal', 'pokok', 'inti', 'penting', 'utama', 'macam', 'jenis', 'bentuk']);

  function buildQueryTerms(queryTokens) {
    const map = new Map();
    const add = (term, weight) => {
      const t = cleanToken(term);
      if (!t || t.length < 2) return;
      const prev = map.get(t) || 0;
      if (weight > prev) map.set(t, weight);
    };
    const queue = [];
    for (const qt of queryTokens) {
      const w = LOW_WEIGHT_TOKENS.has(qt) ? 0.3 : 1;
      add(qt, w);
      queue.push({ term: qt, weight: w, depth: 0 });
    }
    // Perluas sinonim hingga 2 tingkat (mis. perhitungan → hitung → bilangan/operasi)
    while (queue.length) {
      const cur = queue.shift();
      if (cur.depth > 1) continue;
      const st = stemToken(cur.term);
      if (st && st !== cur.term) {
        const ws = cur.weight * 0.92;
        const prev = map.get(st) || 0;
        if (ws > prev) {
          map.set(st, ws);
          queue.push({ term: st, weight: ws, depth: cur.depth + 1 });
        }
      }
      const syns = SYNONYM_MAP[cur.term] || SYNONYM_MAP[st];
      if (syns) {
        const decay = cur.depth === 0 ? 0.78 : 0.55;
        for (const s of syns) {
          const ws = cur.weight * decay;
          const prev = map.get(s) || 0;
          if (ws > prev) {
            map.set(s, ws);
            if (cur.depth === 0) queue.push({ term: s, weight: ws, depth: 1 });
          }
        }
      }
    }
    return [...map.entries()].map(([term, weight]) => ({ term, weight, stem: stemToken(term) }));
  }

  // Kata yang terlalu generik untuk dijadikan kunci kuis
  const QUIZ_STOP = new Set([
    ...STOPWORDS,
    'halaman', 'bab', 'modul', 'materi', 'pembelajaran', 'peserta', 'didik', 'siswa',
    'guru', 'tutor', 'sekolah', 'pkbm', 'kelas', 'paket', 'kesetaraan', 'kurikulum',
    'indonesia', 'tahun', 'satu', 'dua', 'tiga', 'empat', 'lima', 'pertama', 'kedua',
    'ketiga', 'banyak', 'sangat', 'setiap', 'semua', 'berbagai', 'dll', 'dsb', 'dst'
  ]);

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9à-ÿ]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanToken(tok) {
    // Simpan kata utuh (tanpa stemming) agar cocok untuk pencarian prefix & tampilan kuis
    return String(tok || '').toLowerCase().replace(/[^a-z0-9à-ÿ]/gi, '');
  }

  function tokenize(str) {
    const out = [];
    const parts = normalizeText(str).split(' ').filter(Boolean);
    for (const p of parts) {
      if (p.length < 2) continue;
      if (STOPWORDS.has(p)) continue;
      const c = cleanToken(p);
      if (c.length < 2 || STOPWORDS.has(c)) continue;
      out.push(c);
    }
    return out;
  }

  function splitSentences(text) {
    const raw = String(text || '')
      .replace(/\r/g, '\n')
      .replace(/\u00ad/g, '')
      .replace(/-\s*\n\s*/g, '')
      .replace(/[ \t]+/g, ' ');
    const rawLines = raw.split(/\n+/).map(s => s.trim()).filter(Boolean);
    // Gabungkan baris yang terpotong wrap PDF/OCR menjadi satu kalimat utuh
    const mergedLines = [];
    let currentLine = '';
    for (const line of rawLines) {
      if (!currentLine) { currentLine = line; continue; }
      // Lewati nomor halaman berdiri sendiri
      if (/^\d{1,3}$/.test(line) && !/[.!?]$/.test(currentLine)) continue;
      const prevEndsSentence = /[.!?]$/.test(currentLine);
      const prevEndsClause = /[,;:\-]$/.test(currentLine);
      const nextStartsLower = /^[a-zà-ÿ("'‘“]/.test(line);
      if (!prevEndsSentence && (nextStartsLower || prevEndsClause)) {
        currentLine += ' ' + line;
      } else {
        mergedLines.push(currentLine);
        currentLine = line;
      }
    }
    if (currentLine) mergedLines.push(currentLine);

    const sentences = [];
    for (const line of mergedLines) {
      // Pecah berdasarkan tanda baca akhir kalimat tanpa lookbehind agar kompatibel luas
      let buf = '';
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        buf += ch;
        let isEnd = (ch === '.' || ch === '!' || ch === '?') &&
          (i === line.length - 1 || /\s/.test(line[i + 1] || ''));
        if (isEnd && ch === '.') {
          // Jangan pecah pada singkatan umum (No. 54, RT. 003, Drs. H., M.Pd., dll.)
          const before = buf.slice(0, -1).trimEnd();
          const mWord = before.match(/([A-Za-z]+)$/);
          const lastWord = mWord ? mWord[1] : '';
          const isAbbrev = /^[A-Z]$/.test(lastWord) || /^(no|nomor|rt|rw|jl|jln|kec|kab|kel|desa|drs|dra|prof|ir|telp|telpon|fax|dll|dsb|dst|dkk|vs|nip|npsn|pd|si|spd|mpd|ssi|st|se|mm|mh)$/i.test(lastWord);
          if (isAbbrev) isEnd = false;
        }
        if (isEnd) {
          sentences.push(buf.trim());
          buf = '';
        }
      }
      if (buf.trim()) sentences.push(buf.trim());
    }
    const result = [];
    for (const s of sentences) {
      let clean = s.replace(/\s+/g, ' ').trim();
      if (clean.length < 20) continue;
      const letterCount = (clean.match(/[a-zA-Z]/g) || []).length;
      const dotCount = (clean.match(/[.…·•]/g) || []).length;
      // Lewati baris daftar isi / titik-titik / heading yang minim huruf
      if (letterCount < 12) continue;
      if (dotCount / clean.length > 0.2) continue;
      const compact = clean.replace(/\s+/g, '');
      if (compact.length > 0 && (letterCount / compact.length) < 0.55) continue;
      // Lewati baris header/noise OCR yang didominasi kata sangat pendek
      const wordsCheck = clean.split(/\s+/);
      const veryShort = wordsCheck.filter(w => w.replace(/[^a-zA-Z]/g, '').length <= 2).length;
      if (wordsCheck.length >= 4 && (veryShort / wordsCheck.length) > 0.5) continue;
      // Lewati baris ALL CAPS yang terlalu panjang (judul/bab)
      if (clean === clean.toUpperCase() && clean.length < 90) continue;
      // Lewati kutipan daftar pustaka / bibliografi
      if (/^(kemdikbud|kemendikbud|kementerian|depdiknas|depdikbud|balitbang|direktorat|pusat\s+penelitian|penerbit|jakarta|bandung|surabaya|yogyakarta|bogor|semarang|malang)\b/i.test(clean) &&
        /(\(\d{4}\)|\b(19|20)\d{2}\b|isbn|press|penerbit|kurikulum|kemdikbud|kemendikbud|jakarta|bandung|yogyakarta|surabaya)/i.test(clean)) continue;
      if (/\(\d{4}\)/.test(clean) && /(jakarta|bandung|surabaya|yogyakarta|penerbit|press|kemdikbud|kemendikbud|kurikulum)/i.test(clean)) continue;
      if (/\bISBN\b|Daftar\s+Pustaka|Bibliografi/i.test(clean)) continue;
      // Lewati baris header berulang buku/modul
      if (/(Modul\s+Tema|Setara\s+(SD|SMP|SMA)|Paket\s+[ABC]\s+Setara|Tingkatan\s+(I|II|III|IV|V|VI))\b/i.test(clean) &&
        clean.length <= 160 && !/[.!?]$/.test(clean)) continue;
      if (clean.length > 420) {
        // Pecah kalimat panjang berdasarkan koma/titik koma
        const pieces = clean.split(/[;:]\s+|,\s+(?=[A-Z])/);
        for (const piece of pieces) {
          const p = piece.trim();
          if (p.length >= 20) result.push(p.slice(0, 400));
        }
      } else {
        result.push(clean);
      }
    }
    return result;
  }

  function createRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleWithRng(arr, rng) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ==================== SUBJEK / MAPEL / JENJANG ====================
  const SUBJECT_GROUPS = {
    'Matematika': ['Matematika'],
    'IPA': ['IPA', 'Fisika', 'Kimia', 'Biologi'],
    'IPS': ['IPS', 'Geografi', 'Sosiologi', 'Ekonomi', 'Sejarah Indonesia'],
    'Bahasa Indonesia': ['Bahasa Indonesia'],
    'Bahasa Inggris': ['Bahasa Inggris'],
    'PPKn': ['PPKn'],
    'Prakarya': ['Prakarya'],
    'PJOK': ['PJOK'],
    'Seni Budaya': ['Seni Budaya']
  };
  const SUBJECT_TOKEN_SET = new Set([
    'matematika', 'matematikan', 'matematik', 'mtk', 'ipa', 'ips', 'sains', 'bahasa', 'indonesia',
    'inggris', 'english', 'ppkn', 'pancasila', 'kewarganegaraan', 'prakarya', 'kewirausahaan',
    'pjok', 'penjas', 'seni', 'budaya', 'sd', 'mi', 'smp', 'mts', 'sma', 'smk', 'ma', 'paket',
    'a', 'b', 'c', 'sekolah', 'dasar', 'menengah', 'pertama', 'atas'
  ]);
  const LEVEL_LABELS = { 'Paket A': 'SD/MI', 'Paket B': 'SMP/MTs', 'Paket C': 'SMA/SMK' };

  function detectSubjectsInQuery(qNorm) {
    const found = [];
    const rules = [
      [/\b(matematik\w*|mtk)\b/, 'Matematika'],
      [/\b(ipa|sains|ilmu pengetahuan alam)\b/, 'IPA'],
      [/\b(ips|ilmu pengetahuan sosial)\b/, 'IPS'],
      [/\bbahasa\s+indonesia\b/, 'Bahasa Indonesia'],
      [/\b(bahasa\s+inggris|english|inggris)\b/, 'Bahasa Inggris'],
      [/\b(ppkn|pancasila|kewarganegaraan)\b/, 'PPKn'],
      [/\b(prakarya|kewirausahaan)\b/, 'Prakarya'],
      [/\b(pjok|penjas)\b/, 'PJOK'],
      [/\bseni\s+budaya\b/, 'Seni Budaya']
    ];
    for (const [re, subject] of rules) {
      if (re.test(qNorm)) found.push(subject);
    }
    return found;
  }

  function detectSchoolInfoIntent(qNorm) {
    if (/\b(buku|materi|pelajaran|modul|soal|rumus|bab|ringkasan|kuis)\b/i.test(qNorm)) return false;
    return /\b(npsn|nss|alamat|visi|misi|kepala sekolah|kepala pkbm|kontak|telepon|telp|whatsapp|wa|email|surel|profil sekolah|profil pkbm|profil lembaga|legalitas|akte|notaris|yayasan|koordinat|lokasi|peta|jam operasional|jam buka|program sekolah|program pkbm|deskripsi sekolah|tentang sekolah|tentang pkbm|info sekolah|informasi sekolah|sejarah sekolah|identitas sekolah|nama sekolah|nama lembaga|nama pkbm)\b/i.test(qNorm);
  }

  function detectLevelInQuery(qNorm) {
    if (/\b(sd|mi|sekolah\s+dasar|paket\s+a)\b/i.test(qNorm)) return 'Paket A';
    if (/\b(smp|mts|sekolah\s+menengah\s+pertama|paket\s+b)\b/i.test(qNorm)) return 'Paket B';
    if (/\b(sma|smk|sekolah\s+menengah\s+atas|paket\s+c)\b/i.test(qNorm)) return 'Paket C';
    // Dukung penyebutan "kelas 4/5/6" (SD), "kelas 7/8/9" (SMP), "kelas 10/11/12" (SMA)
    const km = qNorm.match(/\bkelas\s+(\d{1,2}|iv|v|vi|vii|viii|ix|x|xi|xii)\b/i);
    if (km) {
      const raw = km[1].toLowerCase();
      const mapRoman = { iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
      const n = /^\d+$/.test(raw) ? parseInt(raw, 10) : (mapRoman[raw] || 0);
      if (n >= 1 && n <= 6) return 'Paket A';
      if (n >= 7 && n <= 9) return 'Paket B';
      if (n >= 10 && n <= 12) return 'Paket C';
    }
    return '';
  }

  function isSubjectOrLevelToken(tok) {
    if (!tok) return false;
    if (SUBJECT_TOKEN_SET.has(tok)) return true;
    if (/^matematik/.test(tok)) return true;
    return false;
  }

  function chunkMatchesSubject(ch, subjectKeys) {
    if (!ch || (ch.sourceType && ch.sourceType !== 'book')) return false;
    const mapel = normalizeText(ch.mapel || '');
    const bookName = normalizeText(ch.bookName || '');
    for (const key of subjectKeys) {
      const aliases = SUBJECT_GROUPS[key] || [key];
      for (const alias of aliases) {
        const a = normalizeText(alias);
        if (!a) continue;
        if (mapel === a || mapel.includes(a) || bookName.includes(a)) return true;
      }
    }
    return false;
  }

  // Perbaiki tampilan kata kunci yang ter-encode pergeseran huruf +3 dari PDF tertentu
  function decodeShiftedKeyword(index, tok) {
    if (!tok) return tok;
    const shifted = String(tok).replace(/[a-z]/g, ch => {
      const code = ch.charCodeAt(0) - 97;
      return String.fromCharCode(((code - 3 + 26) % 26) + 97);
    });
    if (shifted === tok || shifted.length < 4) return tok;
    const shiftCount = (index.globalTf && index.globalTf[shifted]) || 0;
    if (shiftCount >= 1 || STOPWORDS.has(shifted)) return shifted;
    return tok;
  }

  function buildSubjectOverviewAnswer(index, subjectKeys, level, poolBase) {
    const subjectLabel = subjectKeys.join(' / ');
    const allBooksPool = poolBase.filter(ch => (ch.sourceType || 'book') === 'book' && chunkMatchesSubject(ch, subjectKeys));
    const bookMap = new Map();
    for (const ch of allBooksPool) {
      const key = ch.bookId || ch.bookName;
      if (!bookMap.has(key)) {
        bookMap.set(key, {
          bookId: ch.bookId || '',
          bookName: ch.bookName || 'Buku',
          mapel: ch.mapel || subjectLabel,
          jenjang: ch.jenjang || '',
          firstPage: ch.page || 1
        });
      } else {
        const b = bookMap.get(key);
        if (Number(ch.page) && (!b.firstPage || Number(ch.page) < Number(b.firstPage))) b.firstPage = Number(ch.page);
      }
    }
    const allBooks = [...bookMap.values()];
    const levelLabel = level ? (LEVEL_LABELS[level] || level) : '';
    if (!allBooks.length) {
      const availableMapel = [...new Set(index.chunks.filter(c => (!c.sourceType || c.sourceType === 'book') && c.mapel).map(c => c.mapel))];
      return {
        ok: true,
        intent: 'subject_list',
        answer: `Belum ada buku dengan mapel ${subjectLabel} di perpustakaan saat ini.\n\nMapel yang tersedia: ${availableMapel.join(', ') || '-'}.`,
        sources: [],
        keywords: [subjectLabel],
        suggestions: []
      };
    }
    const levelOrder = { 'Paket A': 1, 'Paket B': 2, 'Paket C': 3 };
    allBooks.sort((a, b) => {
      const oa = levelOrder[a.jenjang] || 9;
      const ob = levelOrder[b.jenjang] || 9;
      if (oa !== ob) return oa - ob;
      return String(a.bookName).localeCompare(String(b.bookName));
    });
    const levelBooks = level ? allBooks.filter(b => String(b.jenjang || '').toLowerCase() === level.toLowerCase()) : [];
    if (level && !levelBooks.length) {
      return {
        ok: false,
        intent: 'subject_list',
        answer: `Belum ada buku ${subjectLabel} untuk jenjang ${levelLabel} (${level}) di perpustakaan.`,
        sources: [],
        keywords: [],
        suggestions: []
      };
    }
    const booksToShow = level ? levelBooks : allBooks;
    const lines = [];
    if (level) {
      lines.push(`Berikut materi ${subjectLabel} untuk jenjang ${levelLabel} (${level}) yang tersedia di perpustakaan:`);
    } else {
      lines.push(`Berikut materi ${subjectLabel} yang tersedia di perpustakaan:`);
    }
    const getBookTopics = (b, limit = 4) => {
      const bookKey = b.bookId || b.bookName;
      const mapelTokens = new Set(normalizeText(subjectLabel + ' ' + (b.mapel || '')).split(' '));
      const raw = (index.bookKeywords && index.bookKeywords[bookKey] ? index.bookKeywords[bookKey] : [])
        .map(tok => decodeShiftedKeyword(index, tok))
        .filter(tok => {
          if (tok.length < 4 || mapelTokens.has(tok) || QUIZ_STOP.has(tok)) return false;
          if (!/[aeiou]/.test(tok)) return false;
          if (/^matema/.test(tok)) return false;
          return true;
        });
      return [...new Set(raw)].slice(0, limit);
    };
    booksToShow.forEach((b, i) => {
      const topics = getBookTopics(b, 4);
      lines.push(`${i + 1}. 📘 ${b.bookName} — ${b.mapel} · ${b.jenjang || '-'}`);
      if (topics.length) lines.push(`   Topik utama: ${topics.join(', ')}`);
    });
    lines.push('');
    const firstTopic = booksToShow[0]
      ? getBookTopics(booksToShow[0], 6).find(t => t.length >= 5 && !isSubjectOrLevelToken(t))
      : null;
    lines.push(`Klik salah satu sumber di bawah untuk mulai membaca. Anda juga bisa bertanya tentang topik tertentu${firstTopic ? `, misalnya: "jelaskan tentang ${firstTopic}"` : ''}.`);
    const sources = booksToShow.map(b => ({
      bookId: b.bookId,
      bookName: b.bookName,
      mapel: b.mapel,
      page: b.firstPage || 1,
      sourceType: 'book',
      sourceLabel: ''
    }));
    const suggestions = [];
    booksToShow.slice(0, 2).forEach(b => {
      const kw = getBookTopics(b, 6).find(t => t.length >= 5 && !isSubjectOrLevelToken(t));
      if (kw) suggestions.push(`Jelaskan tentang ${kw}`);
    });
    return {
      ok: true,
      intent: 'subject_list',
      answer: lines.join('\n'),
      sources,
      keywords: [subjectLabel, levelLabel].filter(Boolean),
      suggestions: [...new Set(suggestions)].slice(0, 3),
      booksCount: booksToShow.length
    };
  }

  function answerSchoolInfoQuery(index, question, qNorm) {
    const pages = Array.isArray(index.schoolInfoPages) ? index.schoolInfoPages : [];
    if (!pages.length) return null;
    const rules = [
      [/\b(npsn|nss|legalitas|akte|notaris|izin|terakreditasi|akreditasi)\b/i, ['NPSN', 'Legalitas']],
      [/\b(alamat|lokasi|koordinat|peta|dimana|di\s+mana|letak)\b/i, ['Alamat']],
      [/\bvisi\b/i, ['Visi']],
      [/\bmisi\b/i, ['Misi']],
      [/\bkepala\s+(sekolah|pkbm|lembaga)\b/i, ['Kepala Sekolah']],
      [/\b(kontak|telepon|telp|whatsapp|wa|email|surel|hubungi|nomer\s+hp|nomor\s+hp)\b/i, ['Kontak']],
      [/\bnama\s+(sekolah|lembaga|pkbm|yayasan)\b/i, ['Nama Lembaga']],
      [/\b(program|deskripsi|profil|tentang\s+(sekolah|pkbm|lembaga))\b/i, ['Deskripsi', 'Nama Lembaga']],
      [/\b(kegiatan|acara|agenda|pengumuman)\b/i, ['Kegiatan']]
    ];
    let wantedKeys = [];
    for (const [re, keys] of rules) {
      if (re.test(qNorm)) wantedKeys.push(...keys);
    }
    wantedKeys = [...new Set(wantedKeys)];

    let matched = [];
    if (wantedKeys.length) {
      matched = pages.filter(p => {
        const label = String(p.label || '').toLowerCase();
        return wantedKeys.some(k => {
          const key = k.toLowerCase();
          if (key === 'kegiatan') return label.startsWith('kegiatan');
          return label.includes(key);
        });
      });
    }

    // Jika tidak ada label yang cocok persis, coba cocokkan kata kunci isi halaman info sekolah
    if (!matched.length) {
      const tokensQ = tokenize(question).filter(t => !isSubjectOrLevelToken(t));
      if (tokensQ.length) {
        const scored = pages.map(p => {
          const normText = normalizeText(p.text);
          let sc = 0;
          for (const t of tokensQ) {
            if (normText.includes(t)) sc += 1;
          }
          return { p, sc };
        }).filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc);
        if (scored.length) matched = scored.slice(0, 2).map(x => x.p);
      }
    }

    // Pertanyaan umum "profil sekolah" / "info PKBM" -> tampilkan ringkasan info utama
    const isGeneralProfileQuery = /\b(profil|tentang|info|informasi)\s+(sekolah|pkbm|lembaga)\b/i.test(qNorm)
      && !/\b(npsn|alamat|visi|misi|kepala|kontak|telepon|email|program|kegiatan|legalitas|akreditasi)\b/i.test(qNorm);
    if (isGeneralProfileQuery || (!matched.length && /\b(profil|tentang|info|informasi)\s+(sekolah|pkbm|lembaga)\b/i.test(qNorm))) {
      const summaryPages = pages.filter(p => /Nama Lembaga|NPSN|Alamat|Visi|Misi|Deskripsi|Kepala Sekolah|Kontak/i.test(p.label));
      if (summaryPages.length) matched = summaryPages.slice(0, 8);
    }

    if (!matched.length) {
      return {
        ok: false,
        intent: 'school_info',
        answer: 'Maaf, informasi sekolah tentang hal tersebut belum tersedia di Profil Lembaga PKBM. Coba tanyakan NPSN, alamat, visi/misi, kepala sekolah, kontak, atau program sekolah.',
        sources: [],
        keywords: [],
        suggestions: ['Berapa NPSN PKBM?', 'Di mana alamat PKBM?', 'Apa visi dan misi PKBM?', 'Berapa kontak sekolah?']
      };
    }

    matched.sort((a, b) => Number(a.page) - Number(b.page));
    const lines = matched.map(p => String(p.text || '').trim()).filter(Boolean);
    const sources = matched.map(p => ({
      bookId: p.bookId,
      bookName: p.bookName,
      mapel: p.mapel,
      page: p.page,
      sourceType: 'school_info',
      sourceLabel: p.label
    }));
    return {
      ok: true,
      intent: 'school_info',
      answer: lines.join('\n'),
      sources,
      keywords: ['Informasi Sekolah'],
      suggestions: []
    };
  }

  // ==================== EKSTRAKSI RUMUS & SOLVER MATEMATIKA DETERMINISTIK ====================
  function extractFormulaLines(text) {
    const lines = String(text || '').replace(/\r/g, '\n').split(/\n+/).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const formulas = [];
    for (let l of lines) {
      if (l.length < 4 || l.length > 160) continue;
      if (!l.includes('=')) continue;
      if (/^https?:/i.test(l)) continue;
      if (/\.{5,}|…{2,}/.test(l)) continue;
      if (!/[a-zA-Z]/.test(l)) continue;
      const badChars = (l.match(/[\u0080-\u024F]/g) || []).length;
      if (badChars / l.length > 0.1) continue;
      if (/[£$€©®™]/.test(l)) continue;
      const afterEq = l.split('=').slice(1).join('=').trim();
      if (!afterEq || /^[:;]/.test(afterEq)) continue;
      const hasNumber = /[0-9]/.test(l);
      const hasMathOp = /[+\-*/^=×÷±√Δα°%≠≤≥]/.test(l);
      if (!hasNumber || !hasMathOp) continue;
      if (/^(diketahui|misalkan|jika|apabila|contoh|jawab|penyelesaian|soal|buatlah|tentukan)\b/i.test(l) && l.length > 50 && !/[+\-×÷±√]/.test(l)) continue;
      if (/[{}]/.test(l) && /[0-9]\s*,/.test(l)) continue; // himpunan/daftar koordinat
      if (!formulas.includes(l)) formulas.push(l);
      if (formulas.length >= 6) break;
    }
    return formulas;
  }

  function formatMathNumber(n) {
    if (!isFinite(n)) return String(n);
    const rounded = Math.round(n * 10000) / 10000;
    return String(rounded).replace('.', ',');
  }

  function evaluateArithmeticExpression(expr) {
    let s = String(expr || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
    if (!s || !/^[0-9+\-*/().^]+$/.test(s)) return null;
    let pos = 0;
    function parseExpression() {
      let v = parseTerm();
      while (pos < s.length) {
        const ch = s[pos];
        if (ch === '+' || ch === '-') {
          pos++;
          const r = parseTerm();
          v = ch === '+' ? v + r : v - r;
        } else break;
      }
      return v;
    }
    function parseTerm() {
      let v = parseFactor();
      while (pos < s.length) {
        const ch = s[pos];
        if (ch === '*' || ch === '/') {
          pos++;
          const r = parseFactor();
          if (ch === '/' && r === 0) throw new Error('div0');
          v = ch === '*' ? v * r : v / r;
        } else break;
      }
      return v;
    }
    function parseFactor() {
      if (s[pos] === '+') { pos++; return parseFactor(); }
      if (s[pos] === '-') { pos++; return -parseFactor(); }
      let val = parsePrimary();
      if (s[pos] === '^') {
        pos++;
        const exp = parseFactor();
        val = Math.pow(val, exp);
      }
      return val;
    }
    function parsePrimary() {
      if (s[pos] === '(') {
        pos++;
        const v = parseExpression();
        if (s[pos] !== ')') throw new Error('paren');
        pos++;
        return v;
      }
      const start = pos;
      while (pos < s.length && /[0-9.]/.test(s[pos])) pos++;
      if (start === pos) throw new Error('num');
      const num = parseFloat(s.slice(start, pos));
      if (isNaN(num)) throw new Error('num');
      return num;
    }
    try {
      const val = parseExpression();
      if (pos !== s.length || !isFinite(val)) return null;
      return val;
    } catch (e) {
      return null;
    }
  }

  function parseLinearSide(str) {
    let s = String(str || '').replace(/\s+/g, '').replace(/−/g, '-').replace(/\*/g, '');
    if (!s || !/^[0-9a-zA-Z+\-.,/]+$/.test(s)) return null;
    s = s.replace(/,/g, '.');
    const terms = s.match(/[+-]?[^+-]+/g);
    if (!terms) return null;
    let a = 0;
    let b = 0;
    let varName = null;
    for (let term of terms) {
      let sign = 1;
      if (term[0] === '+') term = term.slice(1);
      else if (term[0] === '-') { sign = -1; term = term.slice(1); }
      if (!term) return null;
      if (/^[0-9.]+$/.test(term)) {
        const n = parseFloat(term);
        if (isNaN(n)) return null;
        b += sign * n;
        continue;
      }
      const vm = term.match(/^([0-9.]*)([a-zA-Z])$/);
      if (vm) {
        const coef = vm[1] === '' ? 1 : parseFloat(vm[1]);
        if (isNaN(coef)) return null;
        const v = vm[2];
        if (varName && varName !== v) return null;
        varName = v;
        a += sign * coef;
        continue;
      }
      return null;
    }
    return { a, b, varName };
  }

  function solveLinearEquation(text) {
    const cleaned = String(text || '')
      .replace(/\b(selesaikan|selesaikanlah|tentukan|tentukanlah|hitung|hitunglah|berapa|nilai|persamaan|dari|soal|tolong|carilah|adalah)\b/gi, ' ')
      .trim();
    const parts = cleaned.split('=');
    if (parts.length !== 2) return null;
    const L = parseLinearSide(parts[0]);
    const R = parseLinearSide(parts[1]);
    if (!L || !R) return null;
    if (!L.varName && !R.varName) return null;
    if (L.varName && R.varName && L.varName !== R.varName) return null;
    const varName = L.varName || R.varName;
    const a = L.a - R.a;
    const b = R.b - L.b;
    if (a === 0) return null;
    const x = b / a;
    return {
      summary: `Nilai ${varName} yang memenuhi persamaan ${parts[0].trim()} = ${parts[1].trim()} adalah ${varName} = ${formatMathNumber(x)}.`,
      formula: `${parts[0].trim()} = ${parts[1].trim()}`,
      steps: [
        `${formatMathNumber(a)}${varName} = ${formatMathNumber(b)}`,
        `${varName} = ${formatMathNumber(b)} / ${formatMathNumber(a)}`
      ],
      result: `${varName} = ${formatMathNumber(x)}`
    };
  }

  function solveMathQuery(question) {
    const q = String(question || '');
    const ql = q.toLowerCase();
    // Persen: "20% dari 150"
    let m = ql.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:dari|dalam|atas)\s*(\d+(?:[.,]\d+)?)/);
    if (m) {
      const p = parseFloat(m[1].replace(',', '.'));
      const n = parseFloat(m[2].replace(',', '.'));
      const res = (p / 100) * n;
      return {
        summary: `${m[1]}% dari ${m[2]} adalah ${formatMathNumber(res)}.`,
        formula: `${m[1]}% × ${m[2]}`,
        steps: [`${m[1]}% = ${formatMathNumber(p / 100)}`, `${formatMathNumber(p / 100)} × ${m[2]} = ${formatMathNumber(res)}`],
        result: formatMathNumber(res)
      };
    }
    // Persamaan linear satu variabel: "3x - 5 = 10"
    const eqCandidates = q.match(/[0-9a-zA-Z+\-*/.,\s]{1,40}=[0-9a-zA-Z+\-*/.,\s]{1,40}/g) || [];
    for (const cand of eqCandidates) {
      const solvedEq = solveLinearEquation(cand);
      if (solvedEq) return solvedEq;
    }
    // Aritmatika langsung: "berapa 12 + 7 * 3"
    let normalized = ql
      .replace(/\bkali(?:kan)?\b/g, '*')
      .replace(/\bditambah\b/g, '+')
      .replace(/\bdikurang(?:i)?\b/g, '-')
      .replace(/\bdibagi\b/g, '/')
      .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    const wantsCalc = /(hitung|berapa|hasil|tentukan|jumlah|selesaikan)/i.test(normalized) || /[0-9]\s*[+\-*/^]\s*[0-9]/.test(normalized);
    if (wantsCalc) {
      normalized = normalized.replace(/[?=]/g, ' ').replace(/[a-zA-Z]+/g, ' ').replace(/\s+/g, ' ').trim();
      const em = normalized.match(/[0-9()+\-*/^.\s]{3,}/);
      if (em) {
        const expr = em[0].trim();
        if (/[+\-*/^]/.test(expr) && /[0-9]/.test(expr) && /[0-9]\s*[+\-*/^]\s*[0-9]/.test(expr)) {
          const val = evaluateArithmeticExpression(expr);
          if (val !== null) {
            const displayExpr = expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/\s+/g, ' ').trim();
            const resultText = formatMathNumber(val);
            return {
              summary: `${displayExpr} hasilnya ${resultText}.`,
              formula: displayExpr,
              steps: [`${displayExpr} = ${resultText}`],
              result: resultText
            };
          }
        }
      }
    }
    return null;
  }

  function buildIndex(pages) {
    const safePages = (Array.isArray(pages) ? pages : [])
      .map(p => ({
        ...p,
        page: Number(p.page) || 1,
        text: String(p.text || ''),
        bookId: String(p.bookId || ''),
        bookName: String(p.bookName || p.nama || ''),
        mapel: String(p.mapel || ''),
        jenjang: String(p.jenjang || '')
      }))
      .sort((a, b) => a.page - b.page);

    const chunks = [];
    const df = Object.create(null);
    const globalTf = Object.create(null);
    const bookTf = Object.create(null);
    const formulasByPage = new Map();
    const schoolInfoPages = [];
    const pageMap = new Map();
    let orderCounter = 0;

    for (const p of safePages) {
      pageMap.set(p.page, p.text);
      const bookKey = p.bookId || p.bookName || 'book';
      if (!bookTf[bookKey]) bookTf[bookKey] = Object.create(null);
      const fKey = `${p.bookId || ''}|${p.page}`;
      const fLines = extractFormulaLines(p.text);
      if (fLines.length) formulasByPage.set(fKey, fLines);
      if (p.sourceType === 'school_info') {
        schoolInfoPages.push({
          page: p.page,
          label: p.sourceLabel || p.bookName || 'Informasi Sekolah',
          text: p.text,
          bookId: p.bookId || 'SOURCE-SCHOOL-INFO',
          bookName: p.bookName || 'Informasi Sekolah PKBM',
          mapel: p.mapel || 'Profil & Informasi Lembaga'
        });
      }
      const pageMeta = {
        page: p.page,
        bookId: p.bookId,
        bookName: p.bookName,
        mapel: p.mapel,
        jenjang: p.jenjang,
        sourceType: p.sourceType || 'book',
        sourceLabel: p.sourceLabel || ''
      };
      const sentences = splitSentences(p.text);
      let hasChunkForPage = false;
      for (const sent of sentences) {
        const tokens = tokenize(sent);
        if (tokens.length < 3) continue;
        const tf = Object.create(null);
        for (const tok of tokens) {
          tf[tok] = (tf[tok] || 0) + 1;
          globalTf[tok] = (globalTf[tok] || 0) + 1;
          bookTf[bookKey][tok] = (bookTf[bookKey][tok] || 0) + 1;
        }
        for (const tok of Object.keys(tf)) {
          df[tok] = (df[tok] || 0) + 1;
        }
        chunks.push({
          ...pageMeta,
          order: orderCounter++,
          sentence: sent,
          tokens,
          stems: tokens.map(stemToken),
          tf,
          length: tokens.length
        });
        hasChunkForPage = true;
      }
      // Jika halaman tidak punya kalimat (misal teks tanpa tanda baca), tetap index sebagai 1 chunk
      if (!hasChunkForPage) {
        const tokens = tokenize(p.text);
        if (tokens.length >= 2) {
          const tf = Object.create(null);
          for (const tok of tokens) {
            tf[tok] = (tf[tok] || 0) + 1;
            globalTf[tok] = (globalTf[tok] || 0) + 1;
            bookTf[bookKey][tok] = (bookTf[bookKey][tok] || 0) + 1;
          }
          for (const tok of Object.keys(tf)) df[tok] = (df[tok] || 0) + 1;
          chunks.push({
            ...pageMeta,
            order: orderCounter++,
            sentence: p.text.replace(/\s+/g, ' ').trim().slice(0, 400),
            tokens,
            stems: tokens.map(stemToken),
            tf, length: tokens.length
          });
        }
      }
    }

    // Buang kalimat header/boilerplate yang berulang di banyak halaman buku yang sama
    const sentenceBookPages = new Map();
    for (const ch of chunks) {
      const sKey = normalizeText(ch.sentence).slice(0, 110);
      const bk = `${ch.bookId || ch.bookName || ''}`;
      if (!sentenceBookPages.has(sKey)) sentenceBookPages.set(sKey, new Map());
      const pageMapForSentence = sentenceBookPages.get(sKey);
      if (!pageMapForSentence.has(bk)) pageMapForSentence.set(bk, new Set());
      pageMapForSentence.get(bk).add(ch.page);
    }
    const keptChunks = chunks.filter(ch => {
      const sKey = normalizeText(ch.sentence).slice(0, 110);
      const pm = sentenceBookPages.get(sKey);
      const bk = `${ch.bookId || ch.bookName || ''}`;
      const pages = pm && pm.get(bk) ? pm.get(bk) : null;
      if (pages && pages.size >= 3 && ch.sentence.length <= 200) return false;
      return true;
    });
    chunks.length = 0;
    chunks.push(...keptChunks);

    const N = Math.max(1, chunks.length);
    const idf = Object.create(null);
    for (const tok of Object.keys(df)) {
      idf[tok] = Math.log(1 + N / (1 + df[tok]));
    }

    const keywords = Object.keys(globalTf)
      .filter(tok => tok.length >= 4 && !QUIZ_STOP.has(tok))
      .map(tok => ({
        token: tok,
        count: globalTf[tok],
        score: globalTf[tok] * (idf[tok] || 1)
      }))
      .sort((a, b) => b.score - a.score);

    // Topik/kata kunci utama per buku (untuk ringkasan daftar buku per mapel)
    const bookKeywords = Object.create(null);
    for (const bookKey of Object.keys(bookTf)) {
      const tf = bookTf[bookKey];
      const arr = Object.keys(tf)
        .filter(tok => tok.length >= 4 && !QUIZ_STOP.has(tok))
        .map(tok => ({ tok, score: tf[tok] * (idf[tok] || 1) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 8)
        .map(x => x.tok);
      bookKeywords[bookKey] = arr;
    }

    return {
      pages: safePages,
      pageMap,
      chunks,
      idf,
      df,
      globalTf,
      bookTf,
      bookKeywords,
      formulasByPage,
      schoolInfoPages,
      keywords,
      hasText: chunks.length > 0
    };
  }

  // Cocokkan token kueri dengan token dokumen (raw + stem, prefix 4+ karakter)
  function tokenMatchScore(queryTok, queryStem, chunk) {
    let best = 0;
    const tokens = chunk.tokens || [];
    const stems = chunk.stems || [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === queryTok) return 1;
      if (queryStem && stems[i] && stems[i] === queryStem) {
        best = Math.max(best, 0.96);
        continue;
      }
      if (queryTok.length >= 4 && tok.length >= 4) {
        if (tok.startsWith(queryTok) || queryTok.startsWith(tok)) {
          best = Math.max(best, 0.78);
        } else if (tok.includes(queryTok) || queryTok.includes(tok)) {
          best = Math.max(best, 0.5);
        } else if (queryStem.length >= 4 && stems[i] && stems[i].length >= 4) {
          if (stems[i] === queryStem) best = Math.max(best, 0.95);
          else if (stems[i].startsWith(queryStem) || queryStem.startsWith(stems[i])) best = Math.max(best, 0.75);
        }
      }
    }
    return best;
  }

  function scoreChunk(index, chunk, queryTokens, queryNorm, queryTerms) {
    const terms = queryTerms || buildQueryTerms(queryTokens);
    let score = 0;
    for (const item of terms) {
      const match = tokenMatchScore(item.term, item.stem, chunk);
      if (!match) continue;
      const tf = chunk.tf[item.term] || 1;
      const idf = index.idf[item.term] || Math.log(1 + 1.2 / 2) || 0.5;
      score += item.weight * match * (1 + Math.log(1 + tf)) * Math.max(0.3, idf);
    }
    if (queryNorm && queryNorm.length >= 6 && normalizeText(chunk.sentence).includes(queryNorm)) {
      score += 2.5;
    }
    // Penalti kualitas kalimat (heading/noise OCR/terlalu pendek)
    const sent = chunk.sentence || '';
    let quality = 1;
    if (chunk.length < 6) quality *= 0.75;
    if (sent.length < 45) quality *= 0.8;
    if (/\?\s*$/.test(sent)) quality *= 0.85;
    if (/:\s*$/.test(sent)) quality *= 0.65;
    const letters = (sent.match(/[a-zA-Z]/g) || []).length;
    const compact = sent.replace(/\s+/g, '');
    if (compact.length && letters / compact.length < 0.68) quality *= 0.7;
    const words = sent.split(/\s+/);
    const oddShort = words.filter(w => w.replace(/[^a-zA-Z]/g, '').length <= 2).length;
    if (words.length >= 4 && oddShort / words.length > 0.35) quality *= 0.65;
    // Turunkan kalimat meta/instruksional modul agar bukan itu yang jadi jawaban utama
    if (/\b(modul ini|kegiatan ini|tujuan pembelajaran|setelah mempelajari|peserta didik|warga belajar|kalian|anda akan|bahan ajar|petunjuk penggunaan|lembar kerja)\b/i.test(sent)) {
      quality *= 0.62;
    }
    // Normalisasi ringan agar kalimat panjang tidak selalu menang
    return (score * quality) / Math.sqrt(Math.max(4, chunk.length));
  }

  function getChunksInScope(index, pageNumbers) {
    if (!pageNumbers || !pageNumbers.length) return index.chunks;
    const set = new Set(pageNumbers.map(Number));
    return index.chunks.filter(c => set.has(c.page));
  }

  function uniqueSources(chunks) {
    const pages = [];
    for (const c of chunks) {
      if (!pages.includes(c.page)) pages.push(c.page);
    }
    return pages;
  }

  function extractiveSummary(index, pageNumbers, maxSentences) {
    const scope = getChunksInScope(index, pageNumbers);
    if (!scope.length) return null;
    const limit = Math.max(2, Math.min(maxSentences || 5, 8));
    const scored = scope.map(chunk => {
      // Skor berbasis kata kunci penting + panjang kalimat yang wajar
      let s = 0;
      for (const tok of chunk.tokens) {
        if (tok.length < 4 || QUIZ_STOP.has(tok)) continue;
        s += (index.idf[tok] || 0.4) * (1 + Math.log(1 + (index.globalTf[tok] || 1)));
      }
      const lenPenalty = chunk.length > 45 ? 0.7 : 1;
      const bonus = /adalah|merupakan|yaitu|meliputi|terdiri|didefinisikan|berfungsi/i.test(chunk.sentence) ? 1.3 : 1;
      return { chunk, score: (s / Math.sqrt(Math.max(6, chunk.length))) * lenPenalty * bonus };
    }).sort((a, b) => b.score - a.score);

    const picked = [];
    const seen = new Set();
    for (const item of scored) {
      const key = normalizeText(item.chunk.sentence).slice(0, 60);
      if (seen.has(key)) continue;
      // Hindari kalimat yang terlalu mirip dengan yang sudah dipilih
      let tooSimilar = false;
      for (const p of picked) {
        const pKey = normalizeText(p.sentence);
        const cKey = normalizeText(item.chunk.sentence);
        const cTokens = new Set(item.chunk.tokens);
        let overlap = 0;
        for (const t of p.tokens) if (cTokens.has(t)) overlap++;
        const minLen = Math.min(p.tokens.length, item.chunk.tokens.length);
        if (minLen > 0 && overlap / minLen > 0.72) { tooSimilar = true; break; }
        if (cKey.includes(pKey) || pKey.includes(cKey)) { tooSimilar = true; break; }
      }
      if (tooSimilar) continue;
      picked.push(item.chunk);
      seen.add(key);
      if (picked.length >= limit) break;
    }
    // Kembalikan sesuai urutan halaman/kemunculan
    picked.sort((a, b) => a.page - b.page);

    const scopeKeywords = [];
    const counts = Object.create(null);
    for (const c of scope) {
      for (const tok of c.tokens) {
        if (tok.length < 4 || QUIZ_STOP.has(tok)) continue;
        counts[tok] = (counts[tok] || 0) + 1;
      }
    }
    Object.keys(counts)
      .map(tok => ({ tok, count: counts[tok], idf: index.idf[tok] || 0.4 }))
      .sort((a, b) => (b.count * b.idf) - (a.count * a.idf))
      .slice(0, 8)
      .forEach(item => scopeKeywords.push(item.tok));

    return {
      paragraphs: picked.map(c => c.sentence),
      sources: uniqueSources(picked),
      keywords: scopeKeywords
    };
  }

  function answerQuestion(index, question, options) {
    const opts = options || {};
    const qNorm = normalizeText(question);
    const qTokens = tokenize(question);

    if (!index || !index.hasText) {
      return {
        ok: false,
        answer: 'Teks buku ini belum terbaca oleh Tutor Lokal (kemungkinan berupa scan gambar/PDF terkunci). Coba gunakan fitur Ringkas atau Catatan, atau pilih buku lain yang teksnya bisa diekstrak.',
        sources: [],
        keywords: [],
        suggestions: []
      };
    }

    const isSummaryIntent = /(ringkas|rangkum|kesimpulan|intisari|poin penting|hal penting|inti materi)/i.test(qNorm);
    if (isSummaryIntent) {
      const currentPage = Number(opts.currentPage) || null;
      const scopePages = /buku ini|seluruh|semua|modul ini/i.test(qNorm)
        ? index.pages.map(p => p.page)
        : (currentPage ? [currentPage] : index.pages.map(p => p.page));
      const sum = extractiveSummary(index, scopePages, 5) || extractiveSummary(index, null, 5);
      if (sum) {
        const lines = sum.paragraphs.map(s => '• ' + s);
        return {
          ok: true,
          intent: 'summary',
          answer: `Ringkasan materi:\n${lines.join('\n')}\n\nKata kunci: ${sum.keywords.join(', ')}`,
          sources: sum.sources,
          keywords: sum.keywords,
          suggestions: []
        };
      }
    }

    if (!qTokens.length) {
      return {
        ok: false,
        answer: 'Silakan tulis pertanyaan yang lebih spesifik, misalnya: "Apa yang dimaksud dengan fotosintesis?" atau "Sebutkan poin penting halaman ini."',
        sources: [],
        keywords: [],
        suggestions: ['Apa inti materi halaman ini?', 'Sebutkan poin penting halaman ini', 'Apa saja istilah penting dalam buku ini?']
      };
    }

    const queryTermsSingle = buildQueryTerms(qTokens);
    const scored = index.chunks.map(chunk => ({
      chunk,
      score: scoreChunk(index, chunk, qTokens, qNorm, queryTermsSingle)
    })).sort((a, b) => b.score - a.score);

    const top = scored.filter(s => s.score > 0.05);
    // Boost halaman aktif bila skor dekat
    if (opts.currentPage && top.length) {
      const cp = Number(opts.currentPage);
      for (const item of top) {
        if (item.chunk.page === cp) item.score *= 1.12;
      }
      top.sort((a, b) => b.score - a.score);
    }

    const bestScore = top.length ? top[0].score : 0;
    if (!top.length || bestScore < 0.12) {
      // Berikan saran istilah dari buku
      const suggestions = (index.keywords || []).slice(0, 5).map(k => `Apa yang dimaksud dengan ${k.token}?`);
      return {
        ok: false,
        answer: 'Maaf, saya belum menemukan bagian buku yang cocok dengan pertanyaan tersebut. Coba gunakan kata kunci lain yang ada di buku ini.',
        sources: [],
        keywords: (index.keywords || []).slice(0, 5).map(k => k.token),
        suggestions
      };
    }

    // Ambil hingga 3 kalimat relevan dari halaman berbeda / tidak duplikat
    const picked = [];
    const usedPages = new Set();
    for (const item of top) {
      if (picked.length >= 3) break;
      if (item.score < bestScore * 0.28) break;
      const sentNorm = normalizeText(item.chunk.sentence);
      if (picked.some(p => normalizeText(p.sentence) === sentNorm)) continue;
      if (picked.length >= 1 && usedPages.has(item.chunk.page) && item.score < bestScore * 0.75) continue;
      picked.push(item.chunk);
      usedPages.add(item.chunk.page);
    }

    const sources = uniqueSources(picked);
    const isBulletIntent = /(sebutkan|poin|daftar|apa saja|macam|jenis)/i.test(qNorm);
    const body = isBulletIntent
      ? picked.map(c => '• ' + c.sentence).join('\n')
      : picked.map(c => c.sentence).join(' ');

    const sourceLabel = sources.length === 1
      ? `Hal. ${sources[0]}`
      : `Hal. ${sources.join(', ')}`;

    return {
      ok: true,
      intent: 'qa',
      answer: `${body}\n\n📖 Sumber: ${sourceLabel} (jawaban disusun langsung dari teks buku, tanpa API AI).`,
      sources,
      keywords: qTokens.slice(0, 5),
      suggestions: []
    };
  }

  // ==================== MULTI-BOOK COPILOT (LINTAS SEMUA BUKU) ====================
  function answerMultiQuestion(index, question, options) {
    const opts = options || {};
    const qNorm = normalizeText(question);
    const qTokens = tokenize(question);

    if (!index || !index.hasText) {
      return {
        ok: false,
        answer: 'Belum ada teks buku yang bisa dibaca oleh Copilot Lokal. Pastikan buku sudah diproses teks/OCR-nya.',
        sources: [],
        keywords: [],
        suggestions: []
      };
    }

    // Cek pertanyaan hitung/aritmatika murni SEBELUM pencarian buku
    const solvedMathEarly = solveMathQuery(question);
    if (solvedMathEarly) {
      const genericMathWords = new Set([
        'hitung', 'hitunglah', 'menghitung', 'perhitungan', 'hasil', 'hasilnya', 'berapa', 'berapakah',
        'tentukan', 'nilai', 'rumus', 'persamaan', 'selesaikan', 'operasi', 'dasar', 'kali', 'dikali',
        'dikalikan', 'ditambah', 'dikurangi', 'dibagi', 'sebanyak', 'total', 'jumlah', 'sama', 'dengan',
        'dari', 'di', 'adalah', 'itu', 'ini', 'ya', 'kak', 'min', 'tolong', 'dong', 'sih', 'mau', 'tanya'
      ]);
      const formulaCompactEarly = String(solvedMathEarly.formula || '').toLowerCase().replace(/\s+/g, '');
      const topicTokens = qTokens.filter(t => {
        if (/^\d+([.,]\d+)?$/.test(t)) return false;
        if (/^[+\-*/^()%.,]+$/.test(t)) return false;
        if (genericMathWords.has(t) || LOW_WEIGHT_TOKENS.has(t)) return false;
        if (formulaCompactEarly && formulaCompactEarly.includes(t)) return false;
        return true;
      });
      if (!topicTokens.length) {
        const mathParts = [
          solvedMathEarly.summary || `Hasilnya ${solvedMathEarly.result}.`,
          '',
          'Langkah perhitungan:',
          ...solvedMathEarly.steps.map(s => '• ' + s)
        ];
        return {
          ok: true,
          intent: 'math_qa',
          answer: mathParts.join('\n'),
          sources: [],
          keywords: [],
          suggestions: []
        };
      }
    }

    if (!qTokens.length) {
      return {
        ok: false,
        answer: 'Silakan tulis pertanyaan materi, misalnya: "Jelaskan tentang fotosintesis" atau "Apa hubungan ekonomi dan pasar?"',
        sources: [],
        keywords: [],
        suggestions: ['Jelaskan tentang Pancasila', 'Apa itu ekosistem?', 'Bagaimana proses fotosintesis?']
      };
    }

    // Batasi pencarian ke buku tertentu jika pengguna memilih sumber dari Library
    const scopeBookIds = Array.isArray(opts.bookIds) && opts.bookIds.length
      ? new Set(opts.bookIds.map(id => String(id)))
      : null;
    let pool = scopeBookIds
      ? index.chunks.filter(ch => scopeBookIds.has(String(ch.bookId)))
      : index.chunks;

    if (!pool.length) {
      return {
        ok: false,
        intent: 'multi_qa',
        answer: 'Buku yang dipilih belum memiliki teks materi yang bisa dibaca Copilot. Coba pilih buku lain dari Library atau gunakan Semua Buku.',
        sources: [],
        keywords: [],
        suggestions: []
      };
    }

    // Deteksi pertanyaan tentang profil/informasi sekolah -> jawab langsung dari data Profil Lembaga
    let strictSchoolInfoIntent = false;
    if (detectSchoolInfoIntent(qNorm)) {
      const schoolAnswer = answerSchoolInfoQuery(index, question, qNorm);
      if (schoolAnswer) return schoolAnswer;
      const infoPool = pool.filter(ch => (ch.sourceType || 'book') === 'school_info');
      if (infoPool.length) {
        pool = infoPool;
        strictSchoolInfoIntent = true;
      }
    }

    // Deteksi mapel & jenjang dari pertanyaan (mis. "materi matematika SD", "bahasa inggris", "IPA")
    const subjectKeys = strictSchoolInfoIntent ? [] : detectSubjectsInQuery(qNorm);
    const levelKey = detectLevelInQuery(qNorm);
    if (subjectKeys.length) {
      const topicTokens = qTokens.filter(t => !isSubjectOrLevelToken(t) && !/^\d+$/.test(t));
      // Jika hanya menanyakan mapel/jenjang tanpa topik spesifik -> tampilkan daftar buku mapel tsb
      if (!topicTokens.length) {
        return buildSubjectOverviewAnswer(index, subjectKeys, levelKey, pool);
      }
      const subjectPool = pool.filter(ch => chunkMatchesSubject(ch, subjectKeys));
      if (!subjectPool.length) {
        return buildSubjectOverviewAnswer(index, subjectKeys, levelKey, pool);
      }
      pool = subjectPool;
      if (levelKey) {
        const levelPool = pool.filter(ch => normalizeText(ch.jenjang || '') === levelKey.toLowerCase());
        if (!levelPool.length) {
          return {
            ok: false,
            intent: 'subject_list',
            answer: `Belum ada buku ${subjectKeys.join(' / ')} untuk jenjang ${LEVEL_LABELS[levelKey] || levelKey} (${levelKey}) di perpustakaan.`,
            sources: [],
            keywords: [],
            suggestions: []
          };
        }
        pool = levelPool;
      }
    }

    const queryTermsMulti = buildQueryTerms(qTokens);

    // Hitung relevansi topik per buku (agregat seluruh kata materi di buku tsb)
    const bookTopicScore = Object.create(null);
    const bookKeysInPool = new Set();
    pool.forEach(ch => bookKeysInPool.add(ch.bookId || ch.bookName || 'unknown'));
    let maxBookTopicScore = 0;
    bookKeysInPool.forEach(bookKey => {
      const btf = index.bookTf ? index.bookTf[bookKey] : null;
      if (!btf) { bookTopicScore[bookKey] = 0; return; }
      let s = 0;
      let matchedTerms = 0;
      for (const item of queryTermsMulti) {
        const cnt = btf[item.term] || 0;
        if (cnt > 0 && item.weight >= 0.5) {
          s += item.weight * Math.log(1 + cnt);
          matchedTerms++;
        }
      }
      // Bonus jika buku memuat banyak variasi istilah terkait
      s *= (1 + Math.min(0.5, matchedTerms * 0.04));
      bookTopicScore[bookKey] = s;
      if (s > maxBookTopicScore) maxBookTopicScore = s;
    });

    const solvedMath = solvedMathEarly;
    const isMathIntent = /(hitung|berapa|tentukan|hasil|rumus|selesaikan|nilai|persamaan|operasi)/i.test(qNorm);

    const scored = pool.map(chunk => {
      let score = scoreChunk(index, chunk, qTokens, qNorm, queryTermsMulti);
      const bookKey = chunk.bookId || chunk.bookName || 'unknown';
      if (maxBookTopicScore > 0) {
        const topicRel = bookTopicScore[bookKey] / maxBookTopicScore;
        // Boost buku yang secara keseluruhan membahas topik pertanyaan
        score *= (1 + 0.95 * topicRel);
      }
      // Boost kecil jika judul buku disebut persis dalam pertanyaan (khusus sumber buku)
      if ((chunk.sourceType || 'book') === 'book' && chunk.bookName) {
        const bookTokens = tokenize(chunk.bookName);
        for (const qt of qTokens) {
          if (qt.length >= 4 && bookTokens.some(bt => bt === qt)) {
            score += 0.12;
            break;
          }
        }
      }
      // Kalau pertanyaan hitungan/rumus, prioritaskan kalimat penyelesaian/rumus dan turunkan bobot kalimat soal
      if (isMathIntent) {
        if (/(penyelesaian|jawab|jadi|diketahui|ditanya|rumus|contoh|diperoleh|hasil)/i.test(chunk.sentence)) score *= 1.22;
        if (/\?\s*$/.test(chunk.sentence)) score *= 0.78;
      }
      return { chunk, score };
    }).sort((a, b) => b.score - a.score);

    const bestScore = scored.length ? scored[0].score : 0;

    // Cek kecukupan bukti: jika kata kunci topik tidak cukup cocok, lebih baik bilang tidak ada daripada menjawab ngawur
    let topMatchedOriginal = 0;
    const meaningfulQueryTokens = qTokens.filter(t => !/^\d+$/.test(t) && !isSubjectOrLevelToken(t));
    if (scored.length && scored[0].chunk) {
      const topCh = scored[0].chunk;
      topMatchedOriginal = meaningfulQueryTokens.filter(t => tokenMatchScore(t, stemToken(t), topCh) >= 0.5).length;
    }
    const requiredMatched = meaningfulQueryTokens.length >= 3
      ? Math.ceil(meaningfulQueryTokens.length * 0.5)
      : (meaningfulQueryTokens.length >= 2 ? 1 : 0);
    const weakCoverage = meaningfulQueryTokens.length >= 2 && topMatchedOriginal < requiredMatched;

    if (!scored.length || bestScore < 0.15 || weakCoverage) {
      if (strictSchoolInfoIntent) {
        return {
          ok: false,
          intent: 'school_info',
          answer: 'Maaf, informasi sekolah tentang hal tersebut belum tersedia di Profil Lembaga PKBM. Coba tanyakan NPSN, alamat, visi/misi, kepala sekolah, kontak, atau program sekolah.',
          sources: [],
          keywords: [],
          suggestions: ['Berapa NPSN PKBM?', 'Di mana alamat PKBM?', 'Apa visi dan misi PKBM?', 'Berapa kontak sekolah?']
        };
      }
      if (solvedMath) {
        const mathParts = [
          solvedMath.summary || `Hasilnya ${solvedMath.result}.`,
          '',
          'Langkah perhitungan:',
          ...solvedMath.steps.map(s => '• ' + s),
          '',
          'Belum ada materi buku yang cocok untuk dikaitkan sebagai referensi.'
        ];
        return {
          ok: true,
          intent: 'math_qa',
          answer: mathParts.join('\n'),
          sources: [],
          keywords: [],
          suggestions: []
        };
      }
      const suggestions = (index.keywords || []).slice(0, 5).map(k => `Apa yang dimaksud dengan ${k.token}?`);
      return {
        ok: false,
        intent: 'multi_qa',
        answer: 'Maaf, informasi/materi tersebut tidak tersedia di buku atau data yang ada.',
        sources: [],
        keywords: [],
        suggestions
      };
    }

    // Kelompokkan kutipan terbaik per buku, beragam lintas buku, tapi tetap ketat relevansinya
    const selected = [];
    const perBookCount = Object.create(null);
    const seenSentences = new Set();
    const threshold = bestScore * 0.38;

    const topBookKey = scored.length ? (scored[0].chunk.bookId || scored[0].chunk.bookName || 'unknown') : null;
    const topBookTopic = topBookKey ? (bookTopicScore[topBookKey] || 0) : 0;

    for (const item of scored) {
      if (item.score < threshold) break;
      if (selected.length >= 6) break;
      const ch = item.chunk;
      const sentKey = normalizeText(ch.sentence).slice(0, 80);
      if (seenSentences.has(sentKey)) continue;
      const bookKey = ch.bookId || ch.bookName || 'unknown';
      if ((perBookCount[bookKey] || 0) >= 3) continue;
      const distinctBooks = new Set(selected.map(s => s.bookId || s.bookName || 'unknown'));
      // Buku lain hanya ikut jika relevansi topiknya memang dekat dengan buku terbaik
      if (!distinctBooks.has(bookKey)) {
        if (distinctBooks.size >= 3) continue;
        const relTopic = topBookTopic > 0 ? (bookTopicScore[bookKey] || 0) / topBookTopic : 1;
        if (distinctBooks.size >= 1 && relTopic < 0.55) continue;
        if (distinctBooks.size >= 2 && (relTopic < 0.72 || item.score < bestScore * 0.68)) continue;
      }
      selected.push(ch);
      seenSentences.add(sentKey);
      perBookCount[bookKey] = (perBookCount[bookKey] || 0) + 1;
    }

    if (!selected.length) selected.push(scored[0].chunk);

    // Susun grup per buku
    const groupsMap = new Map();
    const chunkScoreByKey = new Map();
    scored.forEach(item => {
      const key = item.chunk.bookId || item.chunk.bookName || 'unknown';
      if (!chunkScoreByKey.has(key)) chunkScoreByKey.set(key, item.score);
    });
    for (const ch of selected) {
      const key = ch.bookId || ch.bookName || 'unknown';
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          bookId: ch.bookId || '',
          bookName: ch.bookName || 'Buku',
          mapel: ch.mapel || '',
          jenjang: ch.jenjang || '',
          sourceType: ch.sourceType || 'book',
          pageLabels: new Map(),
          sentences: [],
          pages: [],
          pageBlocks: new Map(),
          bestScore: chunkScoreByKey.get(key) || 0
        });
      }
      const g = groupsMap.get(key);
      g.sentences.push({ order: ch.order, text: ch.sentence, page: ch.page });
      if (!g.pages.includes(ch.page)) g.pages.push(ch.page);
      if (ch.sourceLabel) g.pageLabels.set(ch.page, ch.sourceLabel);
      if (!g.pageBlocks.has(ch.page)) g.pageBlocks.set(ch.page, []);
      g.pageBlocks.get(ch.page).push({ order: ch.order, text: ch.sentence });
    }

    const groups = [...groupsMap.values()].map(g => {
      g.sentences.sort((a, b) => a.order - b.order);
      g.pages.sort((a, b) => a.page - b.page);
      g.pageBlocks = g.pages.map(page => ({
        page,
        label: g.pageLabels.get(page) || '',
        sentences: (g.pageBlocks.get(page) || []).sort((a, b) => a.order - b.order).map(s => s.text)
      }));
      return g;
    }).sort((a, b) => b.bestScore - a.bestScore);

    const sources = [];
    for (const g of groups) {
      for (const page of g.pages) {
        sources.push({
          bookId: g.bookId,
          bookName: g.bookName,
          mapel: g.mapel,
          page,
          sourceType: g.sourceType || 'book',
          sourceLabel: g.pageLabels.get(page) || ''
        });
      }
    }

    const isBulletIntent = /(sebutkan|poin|daftar|apa saja|macam|jenis)/i.test(qNorm);

    // 1) Susun jawaban langsung lebih dulu (dari kutipan teratas), baru korelasinya ke buku referensi
    const isBrokenHeading = (s) => /[:;]\s*\d*\.?\s*$/.test(s) || /\bberikut\s*:?\s*[\d.\s]*$/i.test(s);
    const cleanLeadPool = selected.filter(ch => !isBrokenHeading(ch.sentence));
    const leadPool = cleanLeadPool.length ? cleanLeadPool : selected;
    const leadRank = (ch) => {
      let sc = 0;
      const s = ch.sentence;
      if (/(adalah|merupakan|yaitu|ialah|berarti|didefinisikan|merujuk|terdiri dari)/i.test(s)) sc += 3;
      if (/^(apa|bagaimana|mengapa|jelaskan|sebutkan)/i.test(s)) sc -= 1;
      if (/\b(tentu kalian|kalian bisa|mari kita|pada modul ini|modul ini|tujuan pembelajaran|setelah mempelajari|peserta didik diharapkan|warga belajar diharapkan|kegiatan ini|petunjuk penggunaan)\b/i.test(s)) sc -= 2.5;
      if (s.length >= 55 && s.length <= 280) sc += 1;
      if (/\.\s*$/.test(s)) sc += 0.5;
      return sc;
    };
    const rankedLeadPool = [...leadPool].sort((a, b) => leadRank(b) - leadRank(a));
    const leadChunks = [];
    for (const ch of rankedLeadPool) {
      if (leadChunks.length >= 2) break;
      const key = normalizeText(ch.sentence);
      if (leadChunks.some(l => normalizeText(l.sentence) === key)) continue;
      leadChunks.push(ch);
    }
    if (!leadChunks.length) leadChunks.push(selected[0]);
    const leadKeys = new Set(leadChunks.map(c => normalizeText(c.sentence)));
    const directAnswer = isBulletIntent
      ? leadChunks.map(c => '• ' + c.sentence).join('\n')
      : leadChunks.map(c => c.sentence).join(' ');

    // 2) Referensi sumber: kutipan halaman/rumus yang belum dipakai di jawaban langsung
    const referenceBlocks = [];
    for (const g of groups) {
      const lines = [];
      const sourceType = g.sourceType || 'book';
      const isBookSource = sourceType === 'book';
      for (const block of g.pageBlocks) {
        const remaining = (block.sentences || []).filter(s => !leadKeys.has(normalizeText(s)));
        const fKey = `${g.bookId || ''}|${block.page}`;
        const formulas = index.formulasByPage ? index.formulasByPage.get(fKey) : null;
        const pagePrefix = isBookSource
          ? `📄 Hal. ${block.page}`
          : `📄 ${block.label || (sourceType === 'forum' ? 'Tanya Jawab' : sourceType === 'school_info' ? 'Informasi Sekolah' : 'Sumber')}`;
        if (remaining.length) {
          const body = isBulletIntent ? '\n' + remaining.map(s => '• ' + s).join('\n') : `"${remaining.join(' ')}"`;
          lines.push(`${pagePrefix}: ${body}`);
        }
        if (formulas && formulas.length) {
          lines.push(`🧮 Rumus di ${isBookSource ? 'halaman ' + block.page : (block.label || 'halaman')}: ${formulas.slice(0, 3).join(' ; ')}`);
        }
        if (!remaining.length && !(formulas && formulas.length)) {
          lines.push(`${pagePrefix}: dikutip untuk jawaban di atas`);
        }
      }
      const sourceIcon = sourceType === 'school_info' ? '🏫' : sourceType === 'forum' ? '💬' : sourceType === 'kegiatan_comment' ? '🗣️' : '📘';
      referenceBlocks.push(`${sourceIcon} ${g.bookName}${g.mapel ? ` (${g.mapel})` : ''}${lines.length ? '\n' + lines.join('\n') : ''}`);
    }

    const parts = [];
    if (solvedMath) {
      parts.push(solvedMath.summary || `Hasilnya ${solvedMath.result}.`);
      parts.push('');
      parts.push('Langkah perhitungan:');
      solvedMath.steps.forEach(s => parts.push('• ' + s));
      parts.push('');
      parts.push('Kaitannya dengan materi referensi:');
    }
    parts.push(directAnswer);
    parts.push('');
    parts.push('📚 Kaitannya dengan sumber referensi:');
    parts.push(referenceBlocks.join('\n'));
    if (groups.length > 1) {
      parts.push('');
      const allBookSources = groups.every(g => !g.sourceType || g.sourceType === 'book');
      parts.push(allBookSources
        ? `Materi ini dibahas di ${groups.length} buku: ${groups.map(g => g.bookName).join(', ')}.`
        : `Informasi ini dikaitkan dari ${groups.length} sumber: ${groups.map(g => g.bookName).join(', ')}.`);
    }

    const scopeKeywords = [];
    const kwCounts = Object.create(null);
    for (const ch of selected) {
      for (const tok of ch.tokens) {
        if (tok.length < 4 || QUIZ_STOP.has(tok)) continue;
        kwCounts[tok] = (kwCounts[tok] || 0) + 1;
      }
    }
    Object.keys(kwCounts).sort((a, b) => kwCounts[b] - kwCounts[a]).slice(0, 8).forEach(t => scopeKeywords.push(t));

    return {
      ok: true,
      intent: 'multi_qa',
      answer: parts.join('\n').trim(),
      sources,
      keywords: scopeKeywords,
      suggestions: [],
      booksCount: groups.length
    };
  }

  function generateQuiz(index, pageNumbers, count, seed) {
    if (!index || !index.hasText) return [];
    const scope = getChunksInScope(index, pageNumbers);
    if (!scope.length) return [];
    const rng = createRng(seed || Date.now());

    const keywordPool = (index.keywords || [])
      .map(k => k.token)
      .filter(t => t.length >= 4 && !QUIZ_STOP.has(t));
    const poolFallback = [];
    for (const c of scope) for (const t of c.tokens) {
      if (t.length >= 4 && !QUIZ_STOP.has(t) && !poolFallback.includes(t)) poolFallback.push(t);
    }
    const distractorPool = keywordPool.length >= 4 ? keywordPool : poolFallback;
    if (distractorPool.length < 3) return [];

    const candidates = scope.filter(c => {
      if (c.sentence.length < 45 || c.sentence.length > 320) return false;
      const goodWords = c.tokens.filter(t => t.length >= 4 && !QUIZ_STOP.has(t));
      return goodWords.length >= 2;
    });

    const shuffled = shuffleWithRng(candidates, rng);
    const questions = [];
    const usedSentences = new Set();
    const usedAnswers = new Set();
    const targetCount = Math.max(1, Math.min(count || 5, 8));

    for (const chunk of shuffled) {
      if (questions.length >= targetCount) break;
      const sentKey = normalizeText(chunk.sentence).slice(0, 50);
      if (usedSentences.has(sentKey)) continue;

      // Pilih kata kunci yang muncul persis di kalimat (case-insensitive)
      const words = chunk.sentence.split(/\s+/);
      const wordCandidates = [];
      words.forEach((w, idx) => {
        const clean = cleanToken(w);
        if (clean.length < 4 || QUIZ_STOP.has(clean)) return;
        // Hindari kata di awal kalimat dan kata kapital nama diri jika memungkinkan
        const plain = w.replace(/[^a-zA-Z0-9à-ÿ]/gi, '');
        if (!plain || plain.length < 4) return;
        if (usedAnswers.has(clean)) return;
        // Prefer kata yang juga ada di daftar kata kunci penting buku
        const isKey = (index.keywords || []).some(k => k.token === clean);
        if (!isKey && idx === 0) return;
        wordCandidates.push({ raw: plain, clean, idx, isKey });
      });
      if (!wordCandidates.length) continue;

      const ranked = wordCandidates.sort((a, b) => {
        if (a.isKey !== b.isKey) return a.isKey ? -1 : 1;
        return b.raw.length - a.raw.length;
      });
      const answerWord = ranked[0];
      if (!answerWord) continue;
      const answerDisplay = answerWord.raw.toLowerCase();

      // Ganti semua kemunculan kata jawaban pada kalimat dengan garis kosong
      const escaped = answerWord.raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
      const questionText = chunk.sentence.replace(regex, '______');
      if (!questionText.includes('______')) continue;

      const seenDistractors = new Set([answerDisplay]);
      const distractors = [];
      for (const d of shuffleWithRng(distractorPool, rng)) {
        if (distractors.length >= 3) break;
        if (seenDistractors.has(d)) continue;
        if (normalizeText(chunk.sentence).includes(d)) continue;
        seenDistractors.add(d);
        distractors.push(d);
      }
      if (distractors.length < 3) continue;

      const optionsRaw = shuffleWithRng([answerDisplay, ...distractors], rng);
      const correctIndex = optionsRaw.indexOf(answerDisplay);
      const options = optionsRaw.map(opt => opt.charAt(0).toUpperCase() + opt.slice(1));

      questions.push({
        type: 'cloze',
        question: questionText,
        options,
        correctIndex,
        answerText: answerDisplay,
        explanation: chunk.sentence,
        page: chunk.page
      });
      usedSentences.add(sentKey);
      usedAnswers.add(answerWord.clean);
    }

    return questions;
  }

  global.PKBM_TUTOR = {
    normalizeText,
    tokenize,
    splitSentences,
    buildIndex,
    answerQuestion,
    answerMultiQuestion,
    extractiveSummary,
    generateQuiz,
    buildQueryTerms,
    scoreChunk,
    solveMathQuery,
    extractFormulaLines
  };
})(typeof window !== 'undefined' ? window : globalThis);
