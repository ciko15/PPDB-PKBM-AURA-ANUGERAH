
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import webpush from 'web-push';
import { handleCopilotApi } from './server/copilot-api.js';

dotenv.config();

// Konfigurasi VAPID Keys Web Push Notifications (iPhone & Android)
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_MAILTO = process.env.VAPID_MAILTO || 'mailto:admin.pkbm@aura-anugerah.sch.id';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_MAILTO, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  console.warn('⚠️ Peringatan: VAPID_PUBLIC_KEY atau VAPID_PRIVATE_KEY belum disetel di .env');
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;
const SPREADSHEET_ID = process.env.SPREADSHEET_ID || '1MGmf21rJRhLw29cxMEm2vLz2ogfLI0ebxjlOj_OfE-g';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(__dirname));

// Google Sheets Auth setup
const credsPath = path.join(__dirname, 'server', 'config', 'credentials.json');
let serviceAccountAuth = null;
let doc = null;

if (fs.existsSync(credsPath)) {
  const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
  serviceAccountAuth = new JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  doc = new GoogleSpreadsheet(SPREADSHEET_ID, serviceAccountAuth);
} else {
  console.warn('⚠️ File credentials.json tidak ditemukan di server/config/credentials.json');
}

async function getSheet(sheetTitle) {
  if (!doc) throw new Error('Google Spreadsheet belum terkonfigurasi atau credentials.json tidak ditemukan.');
  await doc.loadInfo();
  let sheet = doc.sheetsByTitle[sheetTitle];
  if (!sheet) {
    if (sheetTitle === 'Users') {
      sheet = await doc.addSheet({
        title: 'Users',
        headerValues: ['Username', 'Password', 'Nama Lengkap', 'Role']
      });
      await sheet.addRow({
        'Username': 'admin',
        'Password': 'admin',
        'Nama Lengkap': 'Administrator',
        'Role': 'Admin'
      });
    } else if (sheetTitle === 'Data_Siswa') {
      sheet = await doc.addSheet({
        title: 'Data_Siswa',
        headerValues: [
          'No.', 'Tanggal Daftar', 'NISN', 'NIK', 'No. Kartu Keluarga', 'Urut KK',
          'Kabupaten/Kota', 'Kecamatan', 'Desa Kelurahan', 'Nama Lengkap',
          'Tempat Lahir', 'Tanggal Lahir', 'Nama Ayah Kandung', 'Tahun Lahir Ayah',
          'NIK Ayah', 'Nama Ibu Kandung', 'Tahun Lahir Ibu', 'NIK Ibu',
          'Jenjang', 'Syarat', 'Dok Berkas', 'Kelas', 'Foto',
          'Status Validasi', 'Catatan AI', 'URL Ijazah', 'URL KK',
          'Bukti Pembayaran', 'Status Aktif', 'Didaftarkan Oleh',
          'Jenis Kelamin', 'Tahun Lulus', 'Nama Wali'
        ]
      });
    } else if (sheetTitle === 'Kegiatan') {
      sheet = await doc.addSheet({
        title: 'Kegiatan',
        headerValues: [
          'ID', 'Judul', 'Tanggal', 'Kategori', 'Deskripsi', 'Gambar', 'Video',
          'Author', 'AuthorRole', 'TargetDisplay', 'CreatedAt', 'UpdatedAt'
        ]
      });
    } else if (sheetTitle === 'Pengaturan') {
      sheet = await doc.addSheet({
        title: 'Pengaturan',
        headerValues: ['Key', 'Value_JSON', 'Updated_At']
      });
    } else if (sheetTitle === 'Buku') {
      sheet = await doc.addSheet({
        title: 'Buku',
        headerValues: ['ID', 'Nama', 'Jenjang', 'Kategori', 'TotalHal', 'MinProgress', 'File', 'Keterangan', 'Dibaca', 'Updated_At']
      });
    } else if (sheetTitle === 'Hasil_Ujian') {
      sheet = await doc.addSheet({
        title: 'Hasil_Ujian',
        headerValues: ['ID', 'Tanggal', 'SiswaID', 'NamaSiswa', 'Program', 'BukuJudul', 'Nilai', 'Predikat', 'Catatan', 'Penguji', 'Created_At']
      });
    } else if (sheetTitle === 'Bank_Soal') {
      sheet = await doc.addSheet({
        title: 'Bank_Soal',
        headerValues: ['ID', 'Kode', 'Token', 'Jenjang', 'Kelas', 'BukuID', 'Judul', 'DurasiMenit', 'KKM', 'JenisUjian', 'StatusUjian', 'ButuhKartu', 'Pembuat', 'Tanggal', 'SoalList_JSON', 'Updated_At']
      });
    } else {
      throw new Error(`Sheet ${sheetTitle} tidak ditemukan di Spreadsheet.`);
    }
  }
  return sheet;
}

async function handleLogin(username, password) {
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '').trim();

  // 1. Cek dari sheet Users (Guru, Admin, Super Admin)
  const userSheet = await getSheet('Users');
  const userRows = await userSheet.getRows();
  for (const row of userRows) {
    const raw = row.toObject();
    if (String(raw['Username'] || '').trim() === cleanUser && String(raw['Password'] || '').trim() === cleanPass) {
      return {
        username: raw['Username'],
        nama: raw['Nama Lengkap'],
        role: raw['Role']
      };
    }
  }

  // 2. Cek dari sheet Data_Siswa (Login Peserta Didik)
  // Username: NIK atau NISN
  // Password: Tanggal Lahir (YYYY-MM-DD atau DDMMYYYY) atau 6 digit NIK terakhir
  try {
    const siswaSheet = await getSheet('Data_Siswa');
    const siswaRows = await siswaSheet.getRows();

    for (const r of siswaRows) {
      const raw = r.toObject();
      const sNik = String(raw['NIK'] || '').trim();
      const sNisn = String(raw['NISN'] || '').trim();
      const sNama = raw['Nama Lengkap'] || 'Peserta Didik';
      const sTglLahir = String(raw['Tanggal Lahir'] || '').trim().split('T')[0]; // e.g. 2003-09-21

      // Format password yang valid untuk siswa:
      // a. Persis sama dengan tanggal lahir di database (e.g. 2003-09-21)
      // b. Tanpa tanda hubung (e.g. 20030921 atau 21092003)
      // c. 6 digit NIK terakhir
      const parts = sTglLahir.split('-');
      const ddmmyyyy = parts.length === 3 ? `${parts[2]}${parts[1]}${parts[0]}` : '';
      const yyyymmdd = parts.join('');
      const last6Nik = sNik.length >= 6 ? sNik.slice(-6) : '';

      // Cek apakah siswa ini sudah pernah membuat password khusus di tabel Users
      const customUserRow = userRows.find(u => {
        const uRaw = u.toObject();
        return (String(uRaw['Username'] || '').trim() === sNik || (sNisn && String(uRaw['Username'] || '').trim() === sNisn));
      });
      const customPass = customUserRow ? String(customUserRow.get('Password') || '').trim() : '';

      const matchUser = (cleanUser === sNik || (sNisn && cleanUser === sNisn));
      const matchPass = (
        (customPass && cleanPass === customPass) ||
        cleanPass === sTglLahir ||
        (ddmmyyyy && cleanPass === ddmmyyyy) ||
        (yyyymmdd && cleanPass === yyyymmdd) ||
        (last6Nik && cleanPass === last6Nik)
      );

      if (matchUser && matchPass) {
        return {
          username: sNik || sNisn,
          nama: (customUserRow && customUserRow.get('Nama Lengkap')) ? customUserRow.get('Nama Lengkap') : sNama,
          role: 'Siswa',
          dataSiswa: {
            id: raw['No.'] || '',
            nik: sNik,
            nisn: sNisn,
            nama: (customUserRow && customUserRow.get('Nama Lengkap')) ? customUserRow.get('Nama Lengkap') : sNama,
            program: raw['Jenjang'] || '',
            tempatLahir: raw['Tempat Lahir'] || '',
            tglLahir: sTglLahir,
            namaIbu: raw['Nama Ibu Kandung'] || '',
            desaKelurahan: raw['Desa Kelurahan'] || '',
            kecamatan: raw['Kecamatan'] || '',
            kabKota: raw['Kabupaten/Kota'] || '',
            alamat: `${raw['Desa Kelurahan'] || ''}, ${raw['Kecamatan'] || ''}, ${raw['Kabupaten/Kota'] || ''}`.replace(/^,\s*|,\s*$/g, ''),
            noHp: raw['No. HP'] || raw['Telepon'] || raw['No HP'] || '',
            foto: raw['Foto'] || '',
            statusValidasi: raw['Status Validasi'] || 'Pending',
            catatanAI: raw['Catatan AI'] || '',
            statusAktif: raw['Status Aktif'] || 'Aktif'
          }
        };
      }
    }
  } catch (err) {
    console.error('Error saat verifikasi login siswa:', err.message);
  }

  throw new Error('Username atau password salah. Untuk Siswa, masukkan Username: NIK/NISN dan Password: Tanggal Lahir (contoh: 21092003 atau YYYY-MM-DD).');
}

async function handleGetUsers() {
  const userSheet = await getSheet('Users');
  const userRows = await userSheet.getRows();
  const result = [];
  const registeredUsernames = new Set();

  userRows.forEach(r => {
    const raw = r.toObject();
    const uname = String(raw['Username'] || '').trim();
    if (uname) {
      registeredUsernames.add(uname);
      result.push({
        username: uname,
        nama: raw['Nama Lengkap'] || '',
        role: raw['Role'] || 'Guru',
        source: 'Users'
      });
    }
  });

  // Tambahkan Peserta Didik (Siswa) yang terdaftar di Data_Siswa
  try {
    const siswaSheet = await getSheet('Data_Siswa');
    const siswaRows = await siswaSheet.getRows();

    siswaRows.forEach(r => {
      const raw = r.toObject();
      const sNik = String(raw['NIK'] || '').trim();
      const sNisn = String(raw['NISN'] || '').trim();
      const sNama = raw['Nama Lengkap'] || 'Peserta Didik';
      const username = sNik || sNisn || `siswa_${raw['No.'] || ''}`;

      if (username && !registeredUsernames.has(username)) {
        registeredUsernames.add(username);
        result.push({
          username: username,
          nama: sNama,
          role: 'Siswa',
          program: raw['Jenjang'] || 'Kesetaraan',
          noHp: raw['No. HP'] || raw['Telepon'] || raw['No HP'] || '',
          alamat: `${raw['Desa Kelurahan'] || ''}, ${raw['Kecamatan'] || ''}, ${raw['Kabupaten/Kota'] || ''}`.replace(/^,\s*|,\s*$/g, ''),
          foto: raw['Foto'] || '',
          tglLahir: raw['Tanggal Lahir'] || '',
          idSiswa: raw['No.'] || '',
          source: 'Data_Siswa'
        });
      }
    });
  } catch (err) {
    console.warn('Gagal memuat daftar siswa untuk kelola pengguna:', err.message);
  }

  return result;
}

async function handleAddUser(username, password, nama, role) {
  const sheet = await getSheet('Users');
  const rows = await sheet.getRows();
  if (rows.some(r => r.get('Username') === username)) {
    throw new Error('Username sudah terdaftar.');
  }
  await sheet.addRow({
    'Username': username,
    'Password': password,
    'Nama Lengkap': nama,
    'Role': role
  });
  return { message: 'Pengguna berhasil ditambahkan.' };
}

async function handleUpdateUser(username, nama, password, extraData = {}) {
  const cleanUser = String(username || '').trim();
  const sheet = await getSheet('Users');
  const rows = await sheet.getRows();
  let target = rows.find(r => String(r.get('Username') || '').trim() === cleanUser);

  // Jika belum ada di tabel Users (misal Siswa dari Data_Siswa), buat record baru di Users
  if (!target) {
    await sheet.addRow({
      'Username': cleanUser,
      'Password': password || 'pkbm123456',
      'Nama Lengkap': nama || cleanUser,
      'Role': extraData.role || 'Siswa'
    });
  } else {
    if (nama) target.set('Nama Lengkap', nama);
    if (password) target.set('Password', password);
    await target.save();
  }

  // Jika ada pembaruan data pendukung siswa (No HP, Alamat, Foto)
  try {
    const siswaSheet = await getSheet('Data_Siswa');
    const siswaRows = await siswaSheet.getRows();
    const siswaTarget = siswaRows.find(r => {
      const sNik = String(r.get('NIK') || '').trim();
      const sNisn = String(r.get('NISN') || '').trim();
      const sId = String(r.get('No.') || '').trim();
      return (cleanUser === sNik || (sNisn && cleanUser === sNisn) || (extraData.idSiswa && String(extraData.idSiswa) === sId));
    });

    if (siswaTarget) {
      if (nama) siswaTarget.set('Nama Lengkap', nama);
      if (extraData.noHp !== undefined) {
        try { siswaTarget.set('No. HP', extraData.noHp); } catch (e) { }
      }
      if (extraData.alamat !== undefined) {
        // Simpan ke Desa Kelurahan atau field alamat
        try { siswaTarget.set('Desa Kelurahan', extraData.alamat); } catch (e) { }
      }
      if (extraData.foto !== undefined) {
        try { siswaTarget.set('Foto', extraData.foto); } catch (e) { }
      }
      await siswaTarget.save();
    }
  } catch (err) {
    console.warn('Gagal sinkronisasi data siswa di Data_Siswa:', err.message);
  }

  return { message: 'Data profil & password pengguna berhasil diperbarui.' };
}

async function handleDeleteUser(username) {
  const sheet = await getSheet('Users');
  const rows = await sheet.getRows();
  const target = rows.find(r => r.get('Username') === username);
  if (target) {
    await target.delete();
  }
  return { message: 'Pengguna berhasil dihapus.' };
}

async function handleGetSiswa(pendingOnly) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();
  const list = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const statusValidasi = row.get('Status Validasi') || '';

    if (!pendingOnly || statusValidasi === 'Pending' || statusValidasi === '') {
      list.push({
        id: row.get('No.') || '',
        tglDaftar: row.get('Tanggal Daftar') || '',
        nisn: row.get('NISN') || '',
        nik: row.get('NIK') || '',
        noKk: row.get('No. Kartu Keluarga') || '',
        urutKk: row.get('Urut KK') || '',
        kabKota: row.get('Kabupaten/Kota') || '',
        kecamatan: row.get('Kecamatan') || '',
        desaKelurahan: row.get('Desa Kelurahan') || '',
        nama: row.get('Nama Lengkap') || '',
        tempatLahir: row.get('Tempat Lahir') || '',
        tglLahir: row.get('Tanggal Lahir') || '',
        namaAyah: row.get('Nama Ayah Kandung') || '',
        tahunLahirAyah: row.get('Tahun Lahir Ayah') || '',
        nikAyah: row.get('NIK Ayah') || '',
        namaIbu: row.get('Nama Ibu Kandung') || '',
        tahunLahirIbu: row.get('Tahun Lahir Ibu') || '',
        nikIbu: row.get('NIK Ibu') || '',
        jenjang: row.get('Jenjang') || '',
        program: row.get('Jenjang') || '',
        syarat: row.get('Syarat') || '',
        dokBerkas: row.get('Dok Berkas') || '',
        kelas: row.get('Kelas') || '',
        urlFoto: row.get('Foto') || '',
        status: statusValidasi,
        koreksiAI: row.get('Catatan AI') || '',
        urlIjazah: row.get('URL Ijazah') || '',
        urlKK: row.get('URL KK') || '',
        urlBayar: row.get('Bukti Pembayaran') || '',
        statusAktif: row.get('Status Aktif') || 'Tidak Aktif',
        createdBy: row.get('Didaftarkan Oleh') || '',
        jk: row.get('Jenis Kelamin') || '',
        tahunLulus: row.get('Tahun Lulus') || '',
        namaWali: row.get('Nama Wali') || '',
        rowIndex: i + 2
      });
    }
  }
  return list;
}

async function handleRegisterSiswa(dataObj) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();

  const inputNik = String(dataObj.nik || '').trim();
  const inputNisn = String(dataObj.nisn || '').trim();

  for (const r of rows) {
    const existingNik = String(r.get('NIK') || '').trim();
    const existingNisn = String(r.get('NISN') || '').trim();
    if (inputNik && inputNik === existingNik) {
      throw new Error(`Data kembar: NIK sudah terdaftar atas nama ${r.get('Nama Lengkap')}.`);
    }
    if (inputNisn && inputNisn === existingNisn) {
      throw new Error(`Data kembar: NISN sudah terdaftar atas nama ${r.get('Nama Lengkap')}.`);
    }
  }

  const id = dataObj.id || ('S' + Date.now());
  const tglDaftar = dataObj.tglDaftar || new Date().toISOString().split('T')[0];

  await sheet.addRow({
    'No.': id,
    'Tanggal Daftar': tglDaftar,
    'NISN': dataObj.nisn || '',
    'NIK': dataObj.nik || '',
    'No. Kartu Keluarga': dataObj.noKk || '',
    'Urut KK': dataObj.urutKk || '',
    'Kabupaten/Kota': dataObj.kabKota || '',
    'Kecamatan': dataObj.kecamatan || '',
    'Desa Kelurahan': dataObj.desaKelurahan || '',
    'Nama Lengkap': dataObj.nama || '',
    'Tempat Lahir': dataObj.tempatLahir || '',
    'Tanggal Lahir': dataObj.tglLahir || '',
    'Nama Ayah Kandung': dataObj.namaAyah || '',
    'Tahun Lahir Ayah': dataObj.tahunLahirAyah || '',
    'NIK Ayah': dataObj.nikAyah || '',
    'Nama Ibu Kandung': dataObj.namaIbu || '',
    'Tahun Lahir Ibu': dataObj.tahunLahirIbu || '',
    'NIK Ibu': dataObj.nikIbu || '',
    'Jenjang': dataObj.jenjang || dataObj.program || '',
    'Syarat': dataObj.syarat || '',
    'Dok Berkas': dataObj.dokBerkas || '',
    'Kelas': dataObj.kelas || '',
    'Foto': dataObj.fotoFile ? 'Data Terlampir (Base64)' : '',
    'Status Validasi': 'Pending',
    'Catatan AI': '',
    'URL Ijazah': dataObj.ijazahFile ? 'Data Terlampir (Base64)' : '',
    'URL KK': dataObj.kkFile ? 'Data Terlampir (Base64)' : '',
    'Bukti Pembayaran': dataObj.bayarFile ? 'Data Terlampir (Base64)' : '',
    'Status Aktif': 'Tidak Aktif',
    'Didaftarkan Oleh': dataObj.createdBy || '',
    'Jenis Kelamin': dataObj.jk || '',
    'Tahun Lulus': dataObj.tahunLulus || '',
    'Nama Wali': dataObj.namaWali || ''
  });

  return { message: 'Pendaftaran Siswa Berhasil Disimpan!' };
}

async function handleUpdateSiswa(dataObj) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();

  const target = rows.find(r => String(r.get('No.')) === String(dataObj.id));
  if (!target) throw new Error('Data siswa tidak ditemukan.');

  const inputNik = String(dataObj.nik || '').trim();
  const inputNisn = String(dataObj.nisn || '').trim();

  for (const r of rows) {
    if (String(r.get('No.')) === String(dataObj.id)) continue;
    const existingNik = String(r.get('NIK') || '').trim();
    const existingNisn = String(r.get('NISN') || '').trim();
    if (inputNik && inputNik === existingNik) {
      throw new Error(`Data kembar: NIK sudah terdaftar atas nama ${r.get('Nama Lengkap')}.`);
    }
    if (inputNisn && inputNisn === existingNisn) {
      throw new Error(`Data kembar: NISN sudah terdaftar atas nama ${r.get('Nama Lengkap')}.`);
    }
  }

  if (dataObj.tglDaftar !== undefined) target.set('Tanggal Daftar', dataObj.tglDaftar);
  if (dataObj.nisn !== undefined) target.set('NISN', dataObj.nisn);
  if (dataObj.nik !== undefined) target.set('NIK', dataObj.nik);
  if (dataObj.noKk !== undefined) target.set('No. Kartu Keluarga', dataObj.noKk);
  if (dataObj.urutKk !== undefined) target.set('Urut KK', dataObj.urutKk);
  if (dataObj.kabKota !== undefined) target.set('Kabupaten/Kota', dataObj.kabKota);
  if (dataObj.kecamatan !== undefined) target.set('Kecamatan', dataObj.kecamatan);
  if (dataObj.desaKelurahan !== undefined) target.set('Desa Kelurahan', dataObj.desaKelurahan);
  if (dataObj.nama !== undefined) target.set('Nama Lengkap', dataObj.nama);
  if (dataObj.tempatLahir !== undefined) target.set('Tempat Lahir', dataObj.tempatLahir);
  if (dataObj.tglLahir !== undefined) target.set('Tanggal Lahir', dataObj.tglLahir);
  if (dataObj.namaAyah !== undefined) target.set('Nama Ayah Kandung', dataObj.namaAyah);
  if (dataObj.tahunLahirAyah !== undefined) target.set('Tahun Lahir Ayah', dataObj.tahunLahirAyah);
  if (dataObj.nikAyah !== undefined) target.set('NIK Ayah', dataObj.nikAyah);
  if (dataObj.namaIbu !== undefined) target.set('Nama Ibu Kandung', dataObj.namaIbu);
  if (dataObj.tahunLahirIbu !== undefined) target.set('Tahun Lahir Ibu', dataObj.tahunLahirIbu);
  if (dataObj.nikIbu !== undefined) target.set('NIK Ibu', dataObj.nikIbu);
  if (dataObj.jenjang !== undefined || dataObj.program !== undefined) {
    target.set('Jenjang', dataObj.jenjang || dataObj.program);
  }
  if (dataObj.syarat !== undefined) target.set('Syarat', dataObj.syarat);
  if (dataObj.dokBerkas !== undefined) target.set('Dok Berkas', dataObj.dokBerkas);
  if (dataObj.kelas !== undefined) target.set('Kelas', dataObj.kelas);
  if (dataObj.jk !== undefined) target.set('Jenis Kelamin', dataObj.jk);
  if (dataObj.tahunLulus !== undefined) target.set('Tahun Lulus', dataObj.tahunLulus);
  if (dataObj.namaWali !== undefined) target.set('Nama Wali', dataObj.namaWali);

  if (dataObj.fotoFile) target.set('Foto', 'Data Terlampir (Base64)');
  if (dataObj.ijazahFile) target.set('URL Ijazah', 'Data Terlampir (Base64)');
  if (dataObj.kkFile) target.set('URL KK', 'Data Terlampir (Base64)');
  if (dataObj.bayarFile) target.set('Bukti Pembayaran', 'Data Terlampir (Base64)');

  await target.save();
  return { message: 'Data Siswa Berhasil Diperbarui!' };
}

async function handleUpdateStatus(idSiswa, status, koreksiAI) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();
  const target = rows.find(r => String(r.get('No.')) === String(idSiswa));
  if (!target) throw new Error('Data siswa tidak ditemukan.');

  target.set('Status Validasi', status);
  if (koreksiAI !== undefined) target.set('Catatan AI', koreksiAI || '');
  await target.save();
  return { success: true, message: 'Status Validasi berhasil diupdate!' };
}

async function handleUpdateStatusAktif(idSiswa, statusAktif) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();
  const target = rows.find(r => String(r.get('No.')) === String(idSiswa));
  if (!target) throw new Error('Data siswa tidak ditemukan.');

  target.set('Status Aktif', statusAktif);
  await target.save();
  return { success: true, message: 'Status Aktif berhasil diupdate!' };
}

async function handleDeleteSiswa(idSiswa) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();
  const target = rows.find(r => String(r.get('No.')) === String(idSiswa));
  if (!target) throw new Error('Data siswa tidak ditemukan.');

  await target.delete();
  return { success: true, message: 'Data Siswa berhasil dihapus!' };
}

async function handleImportSiswaBatch(dataList) {
  const sheet = await getSheet('Data_Siswa');
  const rows = await sheet.getRows();
  const existingMap = new Map();

  for (const r of rows) {
    const nik = String(r.get('NIK') || '').trim();
    const nisn = String(r.get('NISN') || '').trim();
    if (nik) existingMap.set('NIK:' + nik, r);
    if (nisn) existingMap.set('NISN:' + nisn, r);
  }

  let appendCount = 0;
  let updateCount = 0;
  const newRows = [];

  for (const item of dataList) {
    const inputNik = String(item.nik || '').trim();
    const inputNisn = String(item.nisn || '').trim();

    let existingRow = null;
    if (inputNik && existingMap.has('NIK:' + inputNik)) {
      existingRow = existingMap.get('NIK:' + inputNik);
    } else if (inputNisn && existingMap.has('NISN:' + inputNisn)) {
      existingRow = existingMap.get('NISN:' + inputNisn);
    }

    const tglDaftar = item.tglDaftar || new Date().toISOString().split('T')[0];

    if (existingRow) {
      if (item.tglDaftar) existingRow.set('Tanggal Daftar', item.tglDaftar);
      if (item.nisn) existingRow.set('NISN', item.nisn);
      if (item.nik) existingRow.set('NIK', item.nik);
      if (item.noKk) existingRow.set('No. Kartu Keluarga', item.noKk);
      if (item.urutKk) existingRow.set('Urut KK', item.urutKk);
      if (item.kabKota) existingRow.set('Kabupaten/Kota', item.kabKota);
      if (item.kecamatan) existingRow.set('Kecamatan', item.kecamatan);
      if (item.desaKelurahan) existingRow.set('Desa Kelurahan', item.desaKelurahan);
      if (item.nama) existingRow.set('Nama Lengkap', item.nama);
      if (item.tempatLahir) existingRow.set('Tempat Lahir', item.tempatLahir);
      if (item.tglLahir) existingRow.set('Tanggal Lahir', item.tglLahir);
      if (item.namaAyah) existingRow.set('Nama Ayah Kandung', item.namaAyah);
      if (item.tahunLahirAyah) existingRow.set('Tahun Lahir Ayah', item.tahunLahirAyah);
      if (item.nikAyah) existingRow.set('NIK Ayah', item.nikAyah);
      if (item.namaIbu) existingRow.set('Nama Ibu Kandung', item.namaIbu);
      if (item.tahunLahirIbu) existingRow.set('Tahun Lahir Ibu', item.tahunLahirIbu);
      if (item.nikIbu) existingRow.set('NIK Ibu', item.nikIbu);
      if (item.jenjang || item.program) existingRow.set('Jenjang', item.jenjang || item.program);
      if (item.syarat) existingRow.set('Syarat', item.syarat);
      if (item.dokBerkas) existingRow.set('Dok Berkas', item.dokBerkas);
      if (item.kelas) existingRow.set('Kelas', item.kelas);
      if (item.jk) existingRow.set('Jenis Kelamin', item.jk);
      if (item.tahunLulus) existingRow.set('Tahun Lulus', item.tahunLulus);
      if (item.namaWali) existingRow.set('Nama Wali', item.namaWali);
      await existingRow.save();
      updateCount++;
    } else {
      const id = item.id || ('S' + Date.now() + '_' + appendCount);
      newRows.push({
        'No.': id,
        'Tanggal Daftar': tglDaftar,
        'NISN': item.nisn || '',
        'NIK': item.nik || '',
        'No. Kartu Keluarga': item.noKk || '',
        'Urut KK': item.urutKk || '',
        'Kabupaten/Kota': item.kabKota || '',
        'Kecamatan': item.kecamatan || '',
        'Desa Kelurahan': item.desaKelurahan || '',
        'Nama Lengkap': item.nama || '',
        'Tempat Lahir': item.tempatLahir || '',
        'Tanggal Lahir': item.tglLahir || '',
        'Nama Ayah Kandung': item.namaAyah || '',
        'Tahun Lahir Ayah': item.tahunLahirAyah || '',
        'NIK Ayah': item.nikAyah || '',
        'Nama Ibu Kandung': item.namaIbu || '',
        'Tahun Lahir Ibu': item.tahunLahirIbu || '',
        'NIK Ibu': item.nikIbu || '',
        'Jenjang': item.jenjang || item.program || '',
        'Syarat': item.syarat || '',
        'Dok Berkas': item.dokBerkas || '',
        'Kelas': item.kelas || '',
        'Foto': '',
        'Status Validasi': 'Pending',
        'Catatan AI': '',
        'URL Ijazah': '',
        'URL KK': '',
        'Bukti Pembayaran': '',
        'Status Aktif': 'Tidak Aktif',
        'Didaftarkan Oleh': item.createdBy || '',
        'Jenis Kelamin': item.jk || '',
        'Tahun Lulus': item.tahunLulus || '',
        'Nama Wali': item.namaWali || ''
      });
      appendCount++;
    }
  }

  if (newRows.length > 0) {
    await sheet.addRows(newRows);
  }

  return { message: `Berhasil memproses data: ${appendCount} data baru ditambahkan, ${updateCount} data diperbarui.` };
}

async function handleAICheck(dataSiswa, jenisDokumen) {
  if (!GEMINI_API_KEY) {
    await new Promise(r => setTimeout(r, 1200));
    return {
      status: 'TIDAK_COCOK',
      koreksi: 'Simulasi AI (Node backend): NIK pada dokumen tidak sesuai dengan inputan. Pastikan penulisan NIK sudah benar.'
    };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;
  const urlGambar = jenisDokumen === 'ijazah' ? dataSiswa.urlIjazah : dataSiswa.urlKK;

  let base64Data = '';
  let mimeType = 'image/jpeg';

  if (urlGambar && urlGambar.startsWith('data:')) {
    const parts = urlGambar.split(',');
    mimeType = parts[0].match(/:(.*?);/)[1];
    base64Data = parts[1];
  } else if (urlGambar && (urlGambar.startsWith('http://') || urlGambar.startsWith('https://'))) {
    const res = await fetch(urlGambar);
    const buf = await res.arrayBuffer();
    base64Data = Buffer.from(buf).toString('base64');
    mimeType = res.headers.get('content-type') || 'image/jpeg';
  } else {
    return { status: 'ERROR', koreksi: 'Format gambar atau URL tidak valid.' };
  }

  const promptText = `Berikut adalah data pendaftaran calon siswa Kejar Paket (Sekolah Non-Formal):\n` +
    `1. NIK: ${dataSiswa.nik}\n` +
    `2. Nama Lengkap: ${dataSiswa.nama}\n` +
    `3. Tempat Lahir: ${dataSiswa.tempatLahir}\n` +
    `4. Tanggal Lahir: ${dataSiswa.tglLahir}\n` +
    `5. Nama Ibu Kandung: ${dataSiswa.namaIbu}\n\n` +
    `Dan terlampir adalah gambar foto dokumen pendukungnya (KK atau Ijazah).\n` +
    `Tugasmu:\n` +
    `1. Ekstrak 5 data spesifik di atas (NIK, Nama Lengkap, Tempat Lahir, Tanggal Lahir, Nama Ibu Kandung) dari dokumen yang terlampir.\n` +
    `2. Bandingkan kelima data tersebut dengan input data teks di atas secara SANGAT TELITI dan KETAT.\n` +
    `3. Kelima data tersebut HARUS sama persis dengan data di dokumen pendukung.\n` +
    `4. Jika ada ketidaksesuaian ejaan, salah ketik, atau perbedaan angka/huruf sekecil apapun, jelaskan secara spesifik field mana yang salah dan sebutkan data yang benar berdasarkan gambar dokumen.\n` +
    `Kembalikan respons murni dalam format JSON (tanpa markdown), dengan properti:\n` +
    `{"status": "COCOK" | "TIDAK_COCOK", "koreksi": "Penjelasan detail jika tidak cocok (kosongkan jika cocok)"}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: promptText },
          { inline_data: { mime_type: mimeType, data: base64Data } }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: 'application/json'
    }
  };

  const geminiRes = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const resJson = await geminiRes.json();
  if (resJson.candidates && resJson.candidates.length > 0) {
    const text = resJson.candidates[0].content.parts[0].text;
    return JSON.parse(text);
  }
  return { status: 'ERROR', koreksi: 'Gemini AI tidak mengembalikan respons yang valid.' };
}

// =================== KEGIATAN & WARTA HANDLERS ===================
async function handleGetKegiatan() {
  const sheet = await getSheet('Kegiatan');
  const rows = await sheet.getRows();
  const list = [];
  
  // Baca dari baris paling baru ke lama
  for (let i = rows.length - 1; i >= 0; i--) {
    const raw = rows[i].toObject();
    if (!raw['ID']) continue;
    list.push({
      id: raw['ID'],
      judul: raw['Judul'] || '',
      tanggal: String(raw['Tanggal'] || '').split('T')[0],
      kategori: raw['Kategori'] || 'Akademik',
      deskripsi: raw['Deskripsi'] || '',
      gambar: raw['Gambar'] || '',
      video: raw['Video'] || '',
      author: raw['Author'] || 'Petugas',
      authorRole: raw['AuthorRole'] || 'Petugas',
      target_display: raw['TargetDisplay'] || 'both',
      createdAt: raw['CreatedAt'] || '',
      updatedAt: raw['UpdatedAt'] || ''
    });
  }
  return list;
}

async function handleSaveKegiatan(keg) {
  if (!keg || !keg.judul) throw new Error('Judul kegiatan wajib diisi.');
  const sheet = await getSheet('Kegiatan');
  const rows = await sheet.getRows();
  const kegId = keg.id || ('keg-' + Date.now());
  const now = new Date().toISOString();

  let target = rows.find(r => String(r.get('ID') || '').trim() === String(kegId).trim());
  if (target) {
    if (keg.judul !== undefined) target.set('Judul', keg.judul);
    if (keg.tanggal !== undefined) target.set('Tanggal', keg.tanggal);
    if (keg.kategori !== undefined) target.set('Kategori', keg.kategori);
    if (keg.deskripsi !== undefined) target.set('Deskripsi', keg.deskripsi);
    if (keg.gambar !== undefined) target.set('Gambar', keg.gambar);
    if (keg.video !== undefined) target.set('Video', keg.video);
    if (keg.target_display !== undefined) target.set('TargetDisplay', keg.target_display);
    target.set('UpdatedAt', now);
    await target.save();
    return { id: kegId, message: 'Kegiatan berhasil diperbarui.' };
  }

  await sheet.addRow({
    'ID': kegId,
    'Judul': keg.judul || '',
    'Tanggal': keg.tanggal || now.split('T')[0],
    'Kategori': keg.kategori || 'Akademik',
    'Deskripsi': keg.deskripsi || '',
    'Gambar': keg.gambar || '',
    'Video': keg.video || '',
    'Author': keg.author || 'Petugas',
    'AuthorRole': keg.authorRole || 'Petugas',
    'TargetDisplay': keg.target_display || 'both',
    'CreatedAt': now,
    'UpdatedAt': now
  });
  return { id: kegId, message: 'Kegiatan baru berhasil disimpan ke Database.' };
}

async function handleDeleteKegiatan(id) {
  if (!id) throw new Error('ID kegiatan diperlukan.');
  const sheet = await getSheet('Kegiatan');
  const rows = await sheet.getRows();
  const target = rows.find(r => String(r.get('ID') || '').trim() === String(id).trim());
  if (target) {
    await target.delete();
    return { message: 'Kegiatan berhasil dihapus dari Database.' };
  }
  return { message: 'Data kegiatan tidak ditemukan.' };
}

// =================== PENGATURAN / TK INFO HANDLERS ===================
async function handleGetAppSetting(key) {
  const sheet = await getSheet('Pengaturan');
  const rows = await sheet.getRows();
  const row = rows.find(r => String(r.get('Key') || '').trim() === String(key).trim());
  if (row) {
    try {
      return JSON.parse(row.get('Value_JSON'));
    } catch (e) {
      return row.get('Value_JSON');
    }
  }
  return null;
}

async function handleSaveAppSetting(key, val) {
  if (!key) throw new Error('Key pengaturan diperlukan.');
  const sheet = await getSheet('Pengaturan');
  const rows = await sheet.getRows();
  const now = new Date().toISOString();
  const valJson = typeof val === 'object' ? JSON.stringify(val) : String(val);

  const row = rows.find(r => String(r.get('Key') || '').trim() === String(key).trim());
  if (row) {
    row.set('Value_JSON', valJson);
    row.set('Updated_At', now);
    await row.save();
    return { message: 'Pengaturan berhasil diperbarui.' };
  }

  await sheet.addRow({
    'Key': key,
    'Value_JSON': valJson,
    'Updated_At': now
  });
  return { message: 'Pengaturan berhasil disimpan.' };
}

// =================== BUKU PELAJARAN HANDLERS ===================
async function handleGetBuku() {
  const sheet = await getSheet('Buku');
  const rows = await sheet.getRows();
  return rows.map(r => {
    const raw = r.toObject();
    return {
      id: raw['ID'],
      nama: raw['Nama'] || '',
      jenjang: raw['Jenjang'] || '',
      kategori: raw['Kategori'] || '',
      totalHal: parseInt(raw['TotalHal'] || 30, 10),
      minProgress: raw['MinProgress'] !== undefined && raw['MinProgress'] !== '' ? parseInt(raw['MinProgress'], 10) : 50,
      file: raw['File'] || '',
      keterangan: raw['Keterangan'] || '',
      dibaca: parseInt(raw['Dibaca'] || 0, 10)
    };
  }).filter(b => b.id);
}

async function handleSaveBukuBatch(bukuList) {
  if (!Array.isArray(bukuList)) throw new Error('Daftar buku harus berupa array.');
  const sheet = await getSheet('Buku');
  const oldRows = await sheet.getRows();
  const oldBookMap = new Map();
  oldRows.forEach(r => {
    const id = String(r.get('ID') || '').trim();
    if (id) oldBookMap.set(id, String(r.get('File') || '').trim());
  });

  await sheet.clearRows();
  const now = new Date().toISOString();

  for (const b of bukuList) {
    await sheet.addRow({
      'ID': b.id || '',
      'Nama': b.nama || '',
      'Jenjang': b.jenjang || '',
      'Kategori': b.kategori || '',
      'TotalHal': b.totalHal || 30,
      'MinProgress': b.minProgress !== undefined ? b.minProgress : 50,
      'File': b.file || '',
      'Keterangan': b.keterangan || '',
      'Dibaca': b.dibaca || 0,
      'Updated_At': now
    });
  }

  // Jika sebelumnya sudah ada data buku, otomatis proses teks/OCR untuk buku yang baru ditambah/diubah file-nya
  if (oldBookMap.size > 0) {
    for (const b of bukuList) {
      const id = String(b.id || '').trim();
      if (!id) continue;
      const fileNow = String(b.file || '').trim();
      const isNewBook = !oldBookMap.has(id);
      const fileChanged = !isNewBook && oldBookMap.get(id) !== fileNow;
      if (isNewBook || fileChanged) {
        try { triggerAutoExtractBookText(b); } catch (e) { }
      }
    }
  }

  return { message: `${bukuList.length} buku berhasil disinkronkan.` };
}

// =================== HASIL UJIAN HANDLERS ===================
async function handleGetHasilUjian() {
  const sheet = await getSheet('Hasil_Ujian');
  const rows = await sheet.getRows();
  const list = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const raw = rows[i].toObject();
    if (!raw['ID']) continue;
    list.push({
      id: raw['ID'],
      tanggal: raw['Tanggal'] || '',
      siswaId: raw['SiswaID'] || '',
      namaSiswa: raw['NamaSiswa'] || '',
      program: raw['Program'] || '',
      bukuJudul: raw['BukuJudul'] || '',
      nilai: parseInt(raw['Nilai'] || 0, 10),
      predikat: raw['Predikat'] || '',
      catatan: raw['Catatan'] || '',
      penguji: raw['Penguji'] || ''
    });
  }
  return list;
}

async function handleSaveHasilUjian(ujian) {
  if (!ujian) throw new Error('Data ujian diperlukan.');
  const sheet = await getSheet('Hasil_Ujian');
  const id = ujian.id || ('EX-' + Date.now());
  const now = new Date().toISOString();

  await sheet.addRow({
    'ID': id,
    'Tanggal': ujian.tanggal || now.split('T')[0],
    'SiswaID': ujian.siswaId || '',
    'NamaSiswa': ujian.namaSiswa || '',
    'Program': ujian.program || '',
    'BukuJudul': ujian.bukuJudul || '',
    'Nilai': ujian.nilai || 0,
    'Predikat': ujian.predikat || '',
    'Catatan': ujian.catatan || '',
    'Penguji': ujian.penguji || '',
    'Created_At': now
  });
  return { id: id, message: 'Hasil ujian berhasil disimpan ke database.' };
}

// =================== BANK SOAL CBT HANDLERS ===================
async function handleGetBankSoal() {
  const sheet = await getSheet('Bank_Soal');
  const rows = await sheet.getRows();
  return rows.map(r => {
    const raw = r.toObject();
    let soals = [];
    try { soals = JSON.parse(raw['SoalList_JSON'] || '[]'); } catch (e) { }
    return {
      id: raw['ID'],
      kode: raw['Kode'] || '',
      token: raw['Token'] || '',
      jenjang: raw['Jenjang'] || '',
      kelas: raw['Kelas'] || '',
      bukuId: raw['BukuID'] || '',
      judul: raw['Judul'] || '',
      durasiMenit: parseInt(raw['DurasiMenit'] || 15, 10),
      kkm: parseInt(raw['KKM'] || 70, 10),
      jenisUjian: raw['JenisUjian'] || 'Evaluasi Modul',
      statusUjian: raw['StatusUjian'] || 'AKTIF',
      butuhKartu: raw['ButuhKartu'] === '1' || raw['ButuhKartu'] === true,
      pembuat: raw['Pembuat'] || '',
      tanggal: raw['Tanggal'] || '',
      soalList: soals
    };
  }).filter(p => p.id);
}

async function handleSaveBankSoalBatch(paketList) {
  if (!Array.isArray(paketList)) throw new Error('Daftar bank soal harus berupa array.');
  const sheet = await getSheet('Bank_Soal');
  await sheet.clearRows();
  const now = new Date().toISOString();

  for (const p of paketList) {
    await sheet.addRow({
      'ID': p.id || '',
      'Kode': p.kode || '',
      'Token': p.token || '',
      'Jenjang': p.jenjang || '',
      'Kelas': p.kelas || '',
      'BukuID': p.bukuId || '',
      'Judul': p.judul || '',
      'DurasiMenit': p.durasiMenit || 15,
      'KKM': p.kkm || 70,
      'JenisUjian': p.jenisUjian || 'Evaluasi Modul',
      'StatusUjian': p.statusUjian || 'AKTIF',
      'ButuhKartu': p.butuhKartu ? '1' : '0',
      'Pembuat': p.pembuat || '',
      'Tanggal': p.tanggal || '',
      'SoalList_JSON': JSON.stringify(p.soalList || []),
      'Updated_At': now
    });
  }
  return { message: `${paketList.length} paket bank soal berhasil disimpan.` };
}

// =================== MAIN API ROUTE ===================

app.post('/api', async (req, res) => {
  try {
    const { action } = req.body;
    let result = {};

    switch (action) {
      case 'login':
        result = await handleLogin(req.body.username, req.body.password);
        break;
      case 'getUsers':
        result = await handleGetUsers();
        break;
      case 'addUser':
        result = await handleAddUser(req.body.username, req.body.password, req.body.nama, req.body.role);
        break;
      case 'updateUser':
        result = await handleUpdateUser(req.body.username, req.body.nama, req.body.password, req.body.extraData || {});
        break;
      case 'deleteUser':
        result = await handleDeleteUser(req.body.username);
        break;
      case 'registerSiswa':
        result = await handleRegisterSiswa(req.body.data);
        break;
      case 'importSiswaBatch':
        result = await handleImportSiswaBatch(req.body.dataList);
        break;
      case 'updateSiswa':
        result = await handleUpdateSiswa(req.body.data);
        break;
      case 'getSiswa':
        result = await handleGetSiswa(req.body.pendingOnly);
        break;
      case 'runAICheck':
        result = await handleAICheck(req.body.dataSiswa, req.body.jenisDokumen);
        break;
      case 'updateStatus':
        result = await handleUpdateStatus(req.body.idSiswa, req.body.status, req.body.koreksiAI);
        break;
      case 'updateStatusAktif':
        result = await handleUpdateStatusAktif(req.body.idSiswa, req.body.statusAktif);
        break;
      case 'deleteSiswa':
        result = await handleDeleteSiswa(req.body.idSiswa);
        break;
      case 'getKegiatan':
        result = await handleGetKegiatan();
        break;
      case 'saveKegiatan':
        result = await handleSaveKegiatan(req.body.kegiatan);
        break;
      case 'deleteKegiatan':
        result = await handleDeleteKegiatan(req.body.id);
        break;
      case 'getAppSetting':
        result = await handleGetAppSetting(req.body.key);
        break;
      case 'saveAppSetting':
        result = await handleSaveAppSetting(req.body.key, req.body.val);
        break;
      case 'getBuku':
        result = await handleGetBuku();
        break;
      case 'saveBukuBatch':
        result = await handleSaveBukuBatch(req.body.bukuList);
        break;
      case 'getHasilUjian':
        result = await handleGetHasilUjian();
        break;
      case 'saveHasilUjian':
        result = await handleSaveHasilUjian(req.body.ujian);
        break;
      case 'getBankSoal':
        result = await handleGetBankSoal();
        break;
      case 'saveBankSoalBatch':
        result = await handleSaveBankSoalBatch(req.body.paketList);
        break;
      default:
        return res.status(400).json({ success: false, error: 'Action not found' });
    }

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('API Error:', error.message);
    return res.json({ success: false, error: error.message });
  }
});

// Proxy PDF dari Google Drive untuk Native PDF.js Reader (Bebas iframe & full kontrol UI)
app.get('/api/proxy-pdf/:fileId', async (req, res) => {
  try {
    const fileId = req.params.fileId;
    if (!fileId) return res.status(400).send('File ID required');

    const gdriveUrl = `https://drive.usercontent.google.com/download?id=${fileId}&export=download`;
    const response = await fetch(gdriveUrl);
    
    if (!response.ok) {
      return res.status(response.status).send('Gagal mengambil PDF dari Google Drive');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.send(buffer);
  } catch (err) {
    console.error('Proxy PDF Error:', err.message);
    res.status(500).send('Internal Server Error streaming PDF');
  }
});
// =========================================================================
// ==================== WEB PUSH NOTIFICATIONS API =========================
// =========================================================================

const PUSH_SUBS_FILE = path.join(__dirname, 'server', 'config', 'push_subscriptions.json');

function getStoredSubscriptions() {
  try {
    if (fs.existsSync(PUSH_SUBS_FILE)) {
      const data = JSON.parse(fs.readFileSync(PUSH_SUBS_FILE, 'utf8'));
      return Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.warn('Gagal membaca push_subscriptions.json:', err.message);
  }
  return [];
}

function saveSubscriptions(subs) {
  try {
    const dir = path.dirname(PUSH_SUBS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PUSH_SUBS_FILE, JSON.stringify(subs, null, 2), 'utf8');
  } catch (err) {
    console.error('Gagal menyimpan push_subscriptions.json:', err.message);
  }
}

// 1. Endpoint publik untuk mendapatkan VAPID Public Key
app.get('/api/push-public-key', (req, res) => {
  res.json({ success: true, publicKey: VAPID_PUBLIC_KEY });
});

// 2. Endpoint mendaftarkan Push Subscription perangkat HP / Desktop
app.post('/api/push-subscribe', (req, res) => {
  try {
    const { subscription, user } = req.body;
    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ success: false, error: 'Subscription endpoint diperlukan' });
    }

    const currentSubs = getStoredSubscriptions();
    const existingIndex = currentSubs.findIndex(s => s.subscription.endpoint === subscription.endpoint);

    const subItem = {
      subscription,
      user: user || { username: 'guest', role: 'Umum' },
      updatedAt: new Date().toISOString()
    };

    if (existingIndex >= 0) {
      currentSubs[existingIndex] = subItem;
    } else {
      currentSubs.push(subItem);
    }

    saveSubscriptions(currentSubs);
    console.log(`📱 Push subscription didaftarkan untuk user: ${subItem.user.username} (${subItem.user.role})`);
    res.json({ success: true, message: 'Push subscription berhasil disimpan' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Endpoint menghapus Push Subscription (unsubscribe)
app.post('/api/push-unsubscribe', (req, res) => {
  try {
    const { endpoint } = req.body;
    if (!endpoint) return res.status(400).json({ success: false, error: 'Endpoint diperlukan' });

    let currentSubs = getStoredSubscriptions();
    currentSubs = currentSubs.filter(s => s.subscription.endpoint !== endpoint);
    saveSubscriptions(currentSubs);

    res.json({ success: true, message: 'Push subscription berhasil dihapus' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Endpoint kirim Push Notification (bisa broadcast ke semua, atau filter role/user)
app.post('/api/send-push', async (req, res) => {
  try {
    const { title, body, url, targetRole, targetUsername, tag } = req.body;
    const subs = getStoredSubscriptions();

    if (!subs.length) {
      return res.json({ success: true, count: 0, message: 'Belum ada perangkat yang berlangganan notifikasi' });
    }

    // Filter target penerima
    const filteredSubs = subs.filter(item => {
      if (targetUsername && item.user && item.user.username !== targetUsername) return false;
      if (targetRole && item.user) {
        const userRole = String(item.user.role || '').toLowerCase();
        // Jika targetRole adalah Admin, sertakan Admin dan Super Admin
        if (Array.isArray(targetRole)) {
          const roles = targetRole.map(r => String(r).toLowerCase());
          if (!roles.includes(userRole)) return false;
        } else if (String(targetRole).toLowerCase() === 'admin') {
          if (userRole !== 'admin' && userRole !== 'super admin') return false;
        } else if (userRole !== String(targetRole).toLowerCase()) {
          return false;
        }
      }
      return true;
    });

    const payload = JSON.stringify({
      title: title || 'Pemberitahuan SIGAP AURA',
      body: body || 'Ada informasi terkini dari PKBM Aura Anugerah.',
      url: url || '/portal',
      icon: '/logo_PKBM_Aura_Anugerah_transparan.png',
      badge: '/logo_PKBM_Aura_Anugerah_transparan.png',
      tag: tag || 'sigap-' + Date.now()
    });

    let sentCount = 0;
    const expiredEndpoints = [];

    const sendPromises = filteredSubs.map(async (item) => {
      try {
        await webpush.sendNotification(item.subscription, payload);
        sentCount++;
      } catch (err) {
        // Jika status 404 atau 410, subscription sudah kadaluarsa di browser user
        if (err.statusCode === 404 || err.statusCode === 410) {
          expiredEndpoints.push(item.subscription.endpoint);
        } else {
          console.warn('Gagal kirim push ke salah satu endpoint:', err.message);
        }
      }
    });

    await Promise.all(sendPromises);

    // Bersihkan subscription kadaluarsa
    if (expiredEndpoints.length) {
      const activeSubs = subs.filter(s => !expiredEndpoints.includes(s.subscription.endpoint));
      saveSubscriptions(activeSubs);
    }

    console.log(`🔔 Push notification dikirim ke ${sentCount} perangkat. Title: "${title}"`);
    res.json({ success: true, count: sentCount, message: `Notifikasi berhasil dikirim ke ${sentCount} perangkat.` });
  } catch (err) {
    console.error('Error send push:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});
// ==================== READING HISTORIES STORAGE & API ====================
const READING_HISTORIES_FILE = path.join(__dirname, 'server', 'data', 'reading_histories.json');

function getStoredReadingHistories() {
  try {
    if (fs.existsSync(READING_HISTORIES_FILE)) {
      const data = fs.readFileSync(READING_HISTORIES_FILE, 'utf8');
      return JSON.parse(data) || [];
    }
  } catch (err) {
    console.error('Gagal membaca reading_histories.json:', err.message);
  }
  return [];
}

function saveReadingHistories(histories) {
  try {
    const dir = path.dirname(READING_HISTORIES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(READING_HISTORIES_FILE, JSON.stringify(histories, null, 2), 'utf8');
  } catch (err) {
    console.error('Gagal menyimpan reading_histories.json:', err.message);
  }
}

// 1. Simpan / perbarui riwayat baca buku
app.post('/api/reading-history', (req, res) => {
  try {
    const {
      user_id, userId, book_id, bookId, last_page, lastPage, total_pages, totalPages,
      book_title, bookTitle, cover, addedMinutes, studyMinutes, added_seconds, durationSeconds
    } = req.body;
    const finalUserId = String(user_id || userId || 'guest').trim();
    const finalBookId = String(book_id || bookId || '').trim();
    const finalPage = parseInt(last_page || lastPage || 1, 10);
    const finalTotal = parseInt(total_pages || totalPages || 28, 10);
    const finalTitle = book_title || bookTitle || '';

    if (!finalBookId) {
      return res.status(400).json({ status: 'ERROR', message: 'book_id wajib diisi' });
    }

    // Akumulasi jam belajar (menit & detik) yang dikirim dari sesi baca/tutor siswa
    const rawSeconds = parseInt(added_seconds !== undefined ? added_seconds : (durationSeconds || 0), 10) || 0;
    let addMinutes = parseInt(addedMinutes !== undefined ? addedMinutes : (studyMinutes || 0), 10) || 0;
    if (addMinutes < 0) addMinutes = 0;
    if (addMinutes === 0 && rawSeconds > 0) addMinutes = Math.ceil(rawSeconds / 60);
    const addSeconds = rawSeconds > 0
      ? Math.max(0, rawSeconds)
      : (addMinutes > 0 ? addMinutes * 60 : 0);

    const histories = getStoredReadingHistories();
    const nowIso = new Date().toISOString();
    
    // Cari apakah sudah pernah dibaca oleh user_id dan book_id ini
    const existingIndex = histories.findIndex(h => String(h.user_id) === finalUserId && String(h.book_id) === finalBookId);

    let savedRecord = null;
    if (existingIndex >= 0) {
      histories[existingIndex].last_page = finalPage;
      if (finalTotal) histories[existingIndex].total_pages = finalTotal;
      if (finalTitle) histories[existingIndex].book_title = finalTitle;
      if (cover) histories[existingIndex].cover = cover;
      if (addMinutes > 0) {
        histories[existingIndex].study_minutes = (parseInt(histories[existingIndex].study_minutes, 10) || 0) + addMinutes;
        histories[existingIndex].last_study_at = nowIso;
      }
      if (addSeconds > 0) {
        const baseSec = histories[existingIndex].study_seconds !== undefined
          ? (parseInt(histories[existingIndex].study_seconds, 10) || 0)
          : ((parseInt(histories[existingIndex].study_minutes, 10) || 0) * 60 - addMinutes * 60);
        histories[existingIndex].study_seconds = Math.max(0, baseSec) + addSeconds;
      }
      histories[existingIndex].updated_at = nowIso;
      savedRecord = histories[existingIndex];
    } else {
      savedRecord = {
        id: 'RH-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5),
        user_id: finalUserId,
        book_id: finalBookId,
        last_page: finalPage,
        total_pages: finalTotal,
        book_title: finalTitle,
        cover: cover || '',
        study_minutes: addMinutes,
        study_seconds: addSeconds,
        last_study_at: addMinutes > 0 ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso
      };
      histories.unshift(savedRecord);
    }

    saveReadingHistories(histories);
    return res.json({ status: 'SUCCESS', data: savedRecord });
  } catch (err) {
    console.error('Error simpan reading history:', err.message);
    res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// 2. Ambil riwayat baca spesifik untuk satu buku (Resume Quick Check)
app.get('/api/reading-history/:userId/:bookId', (req, res) => {
  try {
    const { userId, bookId } = req.params;
    const histories = getStoredReadingHistories();
    const record = histories.find(h => String(h.user_id) === String(userId) && String(h.book_id) === String(bookId));
    if (record) {
      return res.json({ status: 'SUCCESS', data: record });
    }
    return res.json({ status: 'SUCCESS', data: null });
  } catch (err) {
    res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// 3. Ambil semua daftar riwayat buku yang pernah dibaca oleh user
app.get('/api/reading-history/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    const histories = getStoredReadingHistories();
    const userHistories = histories
      .filter(h => String(h.user_id) === String(userId))
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

    return res.json({ status: 'SUCCESS', data: userHistories });
  } catch (err) {
    console.error('Error get reading history:', err.message);
    res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// Handler terpadu (action routing) untuk API Copilot / komentar / riwayat baca
app.all('/api/copilot', (req, res) => handleCopilotApi(req, res));

// ==================== KOMENTAR / TANYA JAWAB KEGIATAN (SEMUA PENGGUNA) ====================
const KEGIATAN_COMMENTS_FILE = path.join(__dirname, 'server', 'data', 'kegiatan_comments.json');

function getStoredKegiatanComments() {
  try {
    if (fs.existsSync(KEGIATAN_COMMENTS_FILE)) {
      const data = JSON.parse(fs.readFileSync(KEGIATAN_COMMENTS_FILE, 'utf8'));
      return Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.error('Gagal membaca kegiatan_comments.json:', err.message);
  }
  return [];
}

function saveKegiatanComments(list) {
  try {
    const dir = path.dirname(KEGIATAN_COMMENTS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(KEGIATAN_COMMENTS_FILE, JSON.stringify((list || []).slice(0, 5000), null, 2), 'utf8');
  } catch (err) {
    console.error('Gagal menyimpan kegiatan_comments.json:', err.message);
  }
}

app.get('/api/kegiatan-comments', (req, res) => {
  try {
    const kegiatanId = String(req.query.kegiatanId || '').trim();
    let list = getStoredKegiatanComments();
    if (kegiatanId) list = list.filter(c => String(c.kegiatanId) === kegiatanId);
    list = list.slice().sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    return res.json({ status: 'SUCCESS', data: list });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

app.post('/api/kegiatan-comments', (req, res) => {
  try {
    const body = req.body || {};
    const kegiatanId = String(body.kegiatanId || '').trim();
    const message = String(body.message || '').trim().slice(0, 3000);
    if (!kegiatanId || !message) {
      return res.status(400).json({ status: 'ERROR', message: 'kegiatanId dan message wajib diisi' });
    }
    const record = {
      id: 'KC-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      kegiatanId,
      kegiatanJudul: String(body.kegiatanJudul || '').trim(),
      parentId: body.parentId ? String(body.parentId) : null,
      message,
      userId: String(body.userId || '').trim(),
      userName: String(body.userName || 'Pengguna').trim() || 'Pengguna',
      userRole: String(body.userRole || '').trim(),
      createdAt: new Date().toISOString()
    };
    const list = getStoredKegiatanComments();
    list.push(record);
    saveKegiatanComments(list);
    return res.json({ status: 'SUCCESS', data: record });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

app.delete('/api/kegiatan-comments/:id', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ status: 'ERROR', message: 'id wajib diisi' });
    let list = getStoredKegiatanComments();
    const before = list.length;
    // Hapus komentar beserta balasan di bawahnya
    list = list.filter(c => String(c.id) !== id && String(c.parentId || '') !== id);
    saveKegiatanComments(list);
    return res.json({ status: 'SUCCESS', data: { id, deleted: before - list.length } });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// ==================== COPILOT SHARED QUESTION HISTORY (SEMUA PENGGUNA) ====================
const COPILOT_HISTORY_FILE = path.join(__dirname, 'server', 'data', 'copilot_history.json');

function getStoredCopilotHistory() {
  try {
    if (fs.existsSync(COPILOT_HISTORY_FILE)) {
      const data = JSON.parse(fs.readFileSync(COPILOT_HISTORY_FILE, 'utf8'));
      return Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.error('Gagal membaca copilot_history.json:', err.message);
  }
  return [];
}

function saveCopilotHistory(list) {
  try {
    const dir = path.dirname(COPILOT_HISTORY_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(COPILOT_HISTORY_FILE, JSON.stringify((list || []).slice(0, 1500), null, 2), 'utf8');
  } catch (err) {
    console.error('Gagal menyimpan copilot_history.json:', err.message);
  }
}

function normalizeCopilotQuestionText(q) {
  return String(q || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function copilotQuestionTokens(q) {
  return new Set(normalizeCopilotQuestionText(q).split(' ').filter(t => t.length >= 3));
}

function copilotQuestionSimilarity(a, b) {
  const sa = copilotQuestionTokens(a);
  const sb = copilotQuestionTokens(b);
  if (!sa.size || !sb.size) return 0;
  let overlap = 0;
  sa.forEach(t => { if (sb.has(t)) overlap++; });
  return overlap / (sa.size + sb.size - overlap);
}

function copilotScopeKeyFromBookIds(bookIds) {
  if (!Array.isArray(bookIds) || !bookIds.length) return 'all';
  return bookIds.map(id => String(id)).sort().join(',');
}

function findCopilotHistoryMatch(list, question, bookIds, engineVersion) {
  const norm = normalizeCopilotQuestionText(question);
  if (!norm) return null;
  const scopeKey = copilotScopeKeyFromBookIds(bookIds);
  const wantedVersion = String(engineVersion || '').trim();
  let best = null;
  let bestScore = 0;
  let exact = null;
  for (const entry of list) {
    if (!entry || !entry.answer) continue;
    if (String(entry.scopeKey || 'all') !== scopeKey) continue;
    if (wantedVersion && String(entry.engineVersion || '') !== wantedVersion) continue;
    if (entry.normalizedQuestion === norm) { exact = entry; break; }
    const sim = copilotQuestionSimilarity(entry.question, question);
    if (sim > bestScore) { bestScore = sim; best = entry; }
  }
  if (exact) return { entry: exact, matchType: 'exact', similarity: 1 };
  if (best && bestScore >= 0.82) return { entry: best, matchType: 'mirip', similarity: Number(bestScore.toFixed(2)) };
  return null;
}

// Ambil riwayat pertanyaan semua pengguna (atau cari pertanyaan yang sama)
app.get('/api/copilot-history', (req, res) => {
  try {
    const list = getStoredCopilotHistory().slice().sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    if (String(req.query.match || '') === '1') {
      const q = String(req.query.q || '').trim();
      const bookIds = req.query.bookIds ? String(req.query.bookIds).split(',').filter(Boolean) : [];
      const match = findCopilotHistoryMatch(list, q, bookIds, req.query.v || '');
      return res.json({ status: 'SUCCESS', data: match });
    }
    const q = String(req.query.q || '').toLowerCase().trim();
    let filtered = list;
    if (q) filtered = filtered.filter(item => String(item.question || '').toLowerCase().includes(q) || String(item.answer || '').toLowerCase().includes(q));
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10) || 50));
    return res.json({ status: 'SUCCESS', data: filtered.slice(0, limit) });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// Simpan / perbarui pertanyaan & jawaban Copilot ke riwayat bersama
app.post('/api/copilot-history', (req, res) => {
  try {
    const body = req.body || {};
    const question = String(body.question || '').trim();
    const answer = String(body.answer || '').trim();
    if (!question || !answer) {
      return res.status(400).json({ status: 'ERROR', message: 'question dan answer wajib diisi' });
    }
    const normalizedQuestion = normalizeCopilotQuestionText(question);
    const bookIds = Array.isArray(body.bookIds) ? body.bookIds.map(String) : [];
    const scopeKey = copilotScopeKeyFromBookIds(bookIds);
    const sources = Array.isArray(body.sources) ? body.sources : [];
    const suggestions = Array.isArray(body.suggestions) ? body.suggestions : [];
    const keywords = Array.isArray(body.keywords) ? body.keywords : [];
    const engineVersion = String(body.engineVersion || '').trim();
    const nowIso = new Date().toISOString();

    const list = getStoredCopilotHistory();
    const existingIndex = list.findIndex(item => item && item.normalizedQuestion === normalizedQuestion && String(item.scopeKey || 'all') === scopeKey);
    let record;
    if (existingIndex >= 0) {
      const prev = list[existingIndex];
      const sameVersion = !engineVersion || String(prev.engineVersion || '') === engineVersion;
      record = {
        ...prev,
        question,
        answer,
        sources,
        suggestions,
        keywords,
        bookIds,
        scopeKey,
        engineVersion,
        askCount: sameVersion ? ((parseInt(prev.askCount, 10) || 1) + 1) : 1,
        lastUser: {
          userId: String(body.userId || '').trim(),
          userName: String(body.userName || '').trim(),
          userRole: String(body.userRole || '').trim()
        },
        updatedAt: nowIso
      };
      list.splice(existingIndex, 1);
    } else {
      record = {
        id: 'QA-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        question,
        normalizedQuestion,
        answer,
        sources,
        suggestions,
        keywords,
        bookIds,
        scopeKey,
        engineVersion,
        askCount: 1,
        lastUser: {
          userId: String(body.userId || '').trim(),
          userName: String(body.userName || '').trim(),
          userRole: String(body.userRole || '').trim()
        },
        createdAt: nowIso,
        updatedAt: nowIso
      };
    }
    list.unshift(record);
    saveCopilotHistory(list);
    return res.json({ status: 'SUCCESS', data: record });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// ==================== BOOK TEXTS CACHE API (TUTOR BELAJAR AI LOKAL) ====================
const BOOK_TEXTS_DIR = path.join(__dirname, 'server', 'data', 'book_texts');
const BOOK_TEXTS_MANIFEST = path.join(BOOK_TEXTS_DIR, 'manifest.json');

function safeBookIdForFile(bookId) {
  return String(bookId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
}

// ==================== AUTO EKSTRAKSI + OCR BUKU BARU (LATAR BELAKANG) ====================
// Antrian serial: hanya 1 proses ekstraksi berjalan agar hemat CPU & manifest tidak bentrok
const autoBookExtractJobs = new Map(); // bookId -> { book, tmpCatalog, status }
const autoBookExtractQueue = [];
let autoBookExtractActiveId = null;

function isBookTextAlreadyUsable(bookId) {
  const outFile = path.join(BOOK_TEXTS_DIR, `${safeBookIdForFile(bookId)}.json`);
  if (!fs.existsSync(outFile)) return false;
  try {
    const existing = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    const evaluatedText = Array.isArray(existing.pages) && existing.pages.some(p => String(p.text || '').trim().length >= 25);
    if (existing.hasText && evaluatedText) return true;
    if (existing.ocrApplied) return true;
  } catch (e) { }
  return false;
}

function processAutoBookExtractQueue() {
  if (autoBookExtractActiveId) return;
  const next = autoBookExtractQueue.shift();
  if (!next) return;
  const { bookId, book, tmpCatalog } = next;

  if (isBookTextAlreadyUsable(bookId)) {
    try { fs.unlinkSync(tmpCatalog); } catch (e) { }
    autoBookExtractJobs.delete(bookId);
    setImmediate(processAutoBookExtractQueue);
    return;
  }

  try {
    const scriptPath = path.join(__dirname, 'scripts', 'extract-book-texts.mjs');
    const args = [scriptPath, '--catalog', tmpCatalog, '--only', bookId];
    if (process.env.AUTO_OCR_BOOKS !== 'false') {
      args.push('--ocr', '--ocr-workers', process.env.AUTO_OCR_WORKERS || '2');
    }
    const child = spawn(process.execPath, args, {
      cwd: __dirname,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    autoBookExtractActiveId = bookId;
    autoBookExtractJobs.set(bookId, { book, tmpCatalog, child, status: 'running' });

    const logLine = (prefix, chunk) => {
      const text = String(chunk || '').trim();
      if (!text) return;
      const last = text.split(/\r?\n/).filter(Boolean).pop();
      if (last) console.log(`[auto-book-text ${prefix}] ${last}`);
    };
    child.stdout.on('data', d => logLine(bookId, d));
    child.stderr.on('data', d => logLine(bookId + ' err', d));

    const cleanup = (code) => {
      autoBookExtractJobs.delete(bookId);
      try { fs.unlinkSync(tmpCatalog); } catch (e) { }
      console.log(`[auto-book-text ${bookId}] proses selesai (exit ${code})`);
      if (autoBookExtractActiveId === bookId) autoBookExtractActiveId = null;
      setImmediate(processAutoBookExtractQueue);
    };
    child.on('exit', cleanup);
    child.on('error', err => {
      console.error(`[auto-book-text ${bookId}] gagal spawn:`, err.message);
      cleanup(-1);
    });

    console.log(`[auto-book-text ${bookId}] mulai ekstraksi teks/OCR: ${book.nama || bookId} (antrean sisa ${autoBookExtractQueue.length})`);
  } catch (err) {
    console.error('[auto-book-text] Gagal memulai ekstraksi otomatis:', err.message);
    try { fs.unlinkSync(tmpCatalog); } catch (e) { }
    autoBookExtractJobs.delete(bookId);
    if (autoBookExtractActiveId === bookId) autoBookExtractActiveId = null;
    setImmediate(processAutoBookExtractQueue);
  }
}

function triggerAutoExtractBookText(book) {
  if (!book || !book.id) return false;
  const bookId = String(book.id).trim();
  if (isBookTextAlreadyUsable(bookId)) return false;
  if (autoBookExtractJobs.has(bookId)) return true;

  try {
    const safeId = safeBookIdForFile(bookId);
    const tmpCatalog = path.join(os.tmpdir(), `pkbm-book-extract-${safeId}-${Date.now()}.json`);
    fs.writeFileSync(tmpCatalog, JSON.stringify([{
      id: bookId,
      kode: book.kode || '',
      nama: book.nama || '',
      jenjang: book.jenjang || '',
      kategori: book.kategori || book.mapel || '',
      mapel: book.mapel || book.kategori || '',
      totalHal: book.totalHal || book.totalPages || 30,
      file: book.file || book.download || '',
      download: book.download || book.file || ''
    }]), 'utf8');

    autoBookExtractJobs.set(bookId, { book, tmpCatalog, status: 'queued' });
    autoBookExtractQueue.push({ bookId, book, tmpCatalog });
    processAutoBookExtractQueue();
    return true;
  } catch (err) {
    console.error('[auto-book-text] Gagal memulai ekstraksi otomatis:', err.message);
    return false;
  }
}

function getStoredBookTextManifest() {
  try {
    if (fs.existsSync(BOOK_TEXTS_MANIFEST)) {
      const data = JSON.parse(fs.readFileSync(BOOK_TEXTS_MANIFEST, 'utf8'));
      return Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.error('Gagal membaca manifest book_texts:', err.message);
  }
  return [];
}

// 1. Ambil manifest semua buku yang teksnya sudah tersimpan
app.get('/api/book-texts', (req, res) => {
  try {
    return res.json({ status: 'SUCCESS', data: getStoredBookTextManifest() });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// 1b. Picu ekstraksi teks/OCR otomatis untuk buku baru (dipanggil dari frontend)
app.post('/api/book-text/extract', (req, res) => {
  try {
    const body = req.body || {};
    const book = body.book || body;
    if (!book || !book.id) {
      return res.status(400).json({ status: 'ERROR', message: 'Data buku (id) wajib diisi' });
    }
    const queued = triggerAutoExtractBookText(book);
    return res.json({ status: 'SUCCESS', data: { bookId: String(book.id), queued } });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// 2. Ambil teks buku per halaman (untuk Tutor Belajar AI Lokal)
app.get('/api/book-text/:bookId', (req, res) => {
  try {
    const bookId = String(req.params.bookId || '').trim();
    if (!bookId) return res.status(400).json({ status: 'ERROR', message: 'bookId wajib diisi' });
    const filePath = path.join(BOOK_TEXTS_DIR, `${safeBookIdForFile(bookId)}.json`);
    if (!fs.existsSync(filePath)) {
      return res.json({ status: 'SUCCESS', data: null });
    }
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    res.setHeader('Cache-Control', 'public, max-age=600');
    return res.json({ status: 'SUCCESS', data });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// 3. Simpan teks buku hasil ekstraksi browser (dipakai bersama semua siswa)
app.post('/api/book-text/:bookId', (req, res) => {
  try {
    const bookId = String(req.params.bookId || '').trim();
    const { nama, jenjang, mapel, totalHal, pages } = req.body || {};
    if (!bookId) return res.status(400).json({ status: 'ERROR', message: 'bookId wajib diisi' });
    if (!Array.isArray(pages) || !pages.length) {
      return res.status(400).json({ status: 'ERROR', message: 'pages wajib berupa array tidak kosong' });
    }
    const cleanPages = pages.map(p => ({
      page: parseInt(p.page, 10) || 1,
      text: String(p.text || '')
    }));
    const textPages = cleanPages.filter(p => p.text.trim().length > 0).length;
    const record = {
      bookId,
      nama: nama || '',
      jenjang: jenjang || '',
      mapel: mapel || '',
      totalHal: parseInt(totalHal, 10) || cleanPages.length,
      totalPages: cleanPages.length,
      textPages,
      hasText: textPages > 0,
      extractedAt: new Date().toISOString(),
      source: 'browser-pdfjs',
      pages: cleanPages
    };
    if (!fs.existsSync(BOOK_TEXTS_DIR)) fs.mkdirSync(BOOK_TEXTS_DIR, { recursive: true });
    const filePath = path.join(BOOK_TEXTS_DIR, `${safeBookIdForFile(bookId)}.json`);
    fs.writeFileSync(filePath, JSON.stringify(record), 'utf8');

    // Perbarui manifest
    const manifest = getStoredBookTextManifest().filter(item => String(item.bookId) !== String(bookId));
    manifest.push({
      bookId,
      kode: '',
      nama: record.nama,
      jenjang: record.jenjang,
      mapel: record.mapel,
      totalHal: record.totalHal,
      totalPages: record.totalPages,
      textPages: record.textPages,
      hasText: record.hasText,
      extractedAt: record.extractedAt,
      sizeBytes: fs.statSync(filePath).size
    });
    fs.writeFileSync(BOOK_TEXTS_MANIFEST, JSON.stringify(manifest, null, 2), 'utf8');
    return res.json({ status: 'SUCCESS', data: { bookId, textPages, hasText: record.hasText } });
  } catch (err) {
    return res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// 4. Proxy PDF Streamer (Membypass CORS & X-Frame-Options Google Drive agar PDF.js Canvas aktif 100%)
app.get('/api/pdf-proxy', async (req, res) => {
  try {
    const { id, url } = req.query;
    let targetUrl = '';

    if (id) {
      targetUrl = `https://drive.usercontent.google.com/download?id=${id}&export=download`;
    } else if (url) {
      targetUrl = url;
    } else {
      return res.status(400).send('Parameter id atau url diperlukan');
    }

    const driveRes = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      }
    });

    if (!driveRes.ok) {
      return res.status(driveRes.status).send(`Google Drive HTTP ${driveRes.status}`);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const arrayBuffer = await driveRes.arrayBuffer();
    return res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    console.error('Error proxy PDF:', err.message);
    res.status(500).send('Gagal memuat PDF: ' + err.message);
  }
});

// Rute frontend
app.get(['/', '/pkbm', '/portal', '/portal-pkbm', '/login'], (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 Server Google Sheets API v4 berjalan di http://localhost:${PORT}`);
});
