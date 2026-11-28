// IndexedDB-based binary media store for Dental 3D Scans (.zip / .stl) and Rentgen / CT Suites (.zip / images)
// Allows storing real patient files without localStorage 5MB quota limitations.
import { isDemoClinic, clinicApi } from './api';
import { apiFetch } from './http';

// Fayl identifikatori bemor ID (raqam) bo'lsa — BAZAGA ham yuklaymiz (admin/hisob uchun).
// 'order_123' kabi laboratoriya identifikatorlari bemor media emas — o'tkazib yuboriladi.
async function patientIdentifier(identifier: string | number): Promise<number> {
  const id = Number(identifier);
  if (Number.isInteger(id) && id > 0) return id;
  const match = /^order_(\d+)$/.exec(String(identifier));
  if (match) {
    const order = (await clinicApi.getLabOrders()).find(order => Number(order.id) === Number(match[1]));
    if (order?.patient) return Number(order.patient);
  }
  throw new Error('Media uchun haqiqiy bemor yoki laboratoriya buyurtmasi kerak.');
}
async function remoteMeta(identifier: string | number, kind: 'rentgen' | 'skan'): Promise<Omit<StoredMediaItem, 'file'> | null> {
  try {
    const patientId = await patientIdentifier(identifier);
    const rows = await clinicApi.listPatientMedia(patientId, kind);
    const row = rows[0];
    if (!row?.file_url) return null;
    return {
      key: String(identifier),
      fileName: row.file_name,
      fileSize: row.file_size,
      fileType: row.file_type,
      isZip: (row.file_name || '').toLowerCase().endsWith('.zip'),
      uploadedAt: row.uploaded_at,
      extractedList: row.meta?.extractedList,
      filesCount: row.meta?.extractedList?.length
    };
  } catch {
    return null;
  }
}

async function readCache(storeName: string, cacheKey: string): Promise<(StoredMediaItem & { mediaId?: number }) | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(cacheKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeCache(storeName: string, item: StoredMediaItem & { mediaId?: number }): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch { /* ignore cache write failures */ }
}

async function remoteLoad(identifier: string | number, kind: 'rentgen' | 'skan'): Promise<StoredMediaItem | null> {
  const patientId = await patientIdentifier(identifier);
  const rows = await clinicApi.listPatientMedia(patientId, kind);
  const row = rows[0];
  if (!row?.file_url) return null;

  const storeName = kind === 'skan' ? STORE_SCANS : STORE_RENTGENS;
  const cacheKey = `cache_${patientId}`;
  const cached = await readCache(storeName, cacheKey);
  if (cached && cached.mediaId === row.id && cached.fileSize === row.file_size && cached.file) {
    return { ...cached, key: String(identifier) };
  }

  const build = (file: Blob): StoredMediaItem => ({
    key: String(identifier), file, fileName: row.file_name, fileSize: row.file_size,
    fileType: row.file_type, isZip: (row.file_name || '').toLowerCase().endsWith('.zip'),
    uploadedAt: row.uploaded_at, extractedList: row.meta?.extractedList, filesCount: row.meta?.extractedList?.length });

  // TEZ YO'L: ruxsat tekshirilgach presigned URL olib, katta faylni (3D skan/rentgen)
  // to'g'ridan Cloupard'dan yuklaymiz — Django proksi 57MB'ni tashimaydi, 30s timeout yo'q.
  try {
    const accessPath = row.file_url.replace(/\/download\/?$/, '/access-url/');
    const info = await apiFetch(accessPath).then(r => (r.ok ? r.json() : null));
    const url: string | undefined = info?.url;
    if (url && /^https?:\/\//i.test(url)) {
      const direct = await fetch(url); // presigned, cross-origin, cookiesiz (Cloupard CORS kerak)
      if (direct.ok) {
        const item = build(await direct.blob());
        await writeCache(storeName, { ...item, key: cacheKey, mediaId: row.id });
        return item;
      }
    }
  } catch { /* presigned/CORS ishlamasa — pastdagi proksi zaxirasiga tushamiz */ }

  // ZAXIRA: backend proksi (lokal fayllar yoki Cloupard CORS hali sozlanmagan holat).
  // apiFetch EMAS — u GET'ni 30s da uzadi; bu yerda katta fayl uchun cheklovsiz fetch.
  const headers: Record<string, string> = {};
  try {
    const u = JSON.parse(localStorage.getItem('32desk_auth_user') || 'null');
    if (u?.clinicId) headers['X-Clinic-ID'] = String(u.clinicId);
  } catch { /* ignore */ }
  const response = await fetch(row.file_url, { credentials: 'include', headers });
  if (!response.ok) throw new Error('Faylni serverdan olib bo‘lmadi.');
  const item = build(await response.blob());
  await writeCache(storeName, { ...item, key: cacheKey, mediaId: row.id });
  return item;
}
async function remoteDelete(identifier: string | number, kind: 'rentgen' | 'skan') {
  const patientId = await patientIdentifier(identifier);
  const rows = await clinicApi.listPatientMedia(patientId, kind);
  for (const row of rows) await clinicApi.deletePatientMedia(row.id);
}

const DB_NAME = '32desk_dental_media_db';
const DB_VERSION = 1;
const STORE_SCANS = 'scans';
const STORE_RENTGENS = 'rentgens';

export interface StoredMediaItem {
  key: string;
  file: Blob;
  fileName: string;
  fileSize: number;
  fileType: string;
  isZip: boolean;
  uploadedAt: string;
  filesCount?: number;
  extractedList?: string[];
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_SCANS)) {
        db.createObjectStore(STORE_SCANS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_RENTGENS)) {
        db.createObjectStore(STORE_RENTGENS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const dentalMediaStore = {
  // ════════════ 3D SCANS (ZIP / STL) ════════════
  async saveScan(
    identifier: string | number,
    file: Blob | File,
    fileName?: string,
    extractedList?: string[]
  ): Promise<StoredMediaItem> {
    const actualName = fileName || (file as File).name || '3d_scan.zip';
    const isZip = actualName.toLowerCase().endsWith('.zip');

    const item: StoredMediaItem = {
      key: String(identifier),
      file,
      fileName: actualName,
      fileSize: file.size,
      fileType: file.type || (isZip ? 'application/zip' : 'model/stl'),
      isZip,
      uploadedAt: new Date().toISOString(),
      filesCount: extractedList?.length,
      extractedList
    };

    // Demo klinika: fayl IndexedDB'ga SAQLANMAYDI (sessiyada ko'rinadi, keyin yo'q).
    if (isDemoClinic()) return item;

    const patientId = await patientIdentifier(identifier);
    const saved = await clinicApi.uploadPatientMedia(patientId, 'skan', file, actualName, { extractedList });
    if (!saved) throw new Error('Fayl serverga saqlanmadi.');
    return item;


  },

  async getScanMeta(identifier: string | number): Promise<Omit<StoredMediaItem, 'file'> | null> {
    if (!identifier) return null;
    if (!isDemoClinic()) return remoteMeta(identifier, 'skan');
    const item = await this.getScan(identifier);
    if (!item) return null;
    const { file: _file, ...rest } = item;
    return rest;
  },

  async getScan(identifier: string | number): Promise<StoredMediaItem | null> {
    if (identifier && !isDemoClinic()) return remoteLoad(identifier, 'skan');
    if (!identifier) return null;
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SCANS, 'readonly');
        const store = tx.objectStore(STORE_SCANS);
        const req = store.get(String(identifier));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('dentalMediaStore.getScan error:', e);
      return null;
    }
  },

  async deleteScan(identifier: string | number): Promise<void> {
    if (identifier && !isDemoClinic()) return remoteDelete(identifier, 'skan');
    if (!identifier) return;
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SCANS, 'readwrite');
        const store = tx.objectStore(STORE_SCANS);
        const req = store.delete(String(identifier));
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('dentalMediaStore.deleteScan error:', e);
    }
  },

  // ════════════ RENTGEN / KT (ZIP / IMAGES) ════════════
  async saveRentgen(
    identifier: string | number,
    file: Blob | File,
    fileName?: string,
    extractedList?: string[]
  ): Promise<StoredMediaItem> {
    const actualName = fileName || (file as File).name || 'rentgen.zip';
    const isZip = actualName.toLowerCase().endsWith('.zip');

    const item: StoredMediaItem = {
      key: String(identifier),
      file,
      fileName: actualName,
      fileSize: file.size,
      fileType: file.type || (isZip ? 'application/zip' : 'image/jpeg'),
      isZip,
      uploadedAt: new Date().toISOString(),
      filesCount: extractedList?.length,
      extractedList
    };

    // Demo klinika: fayl IndexedDB'ga SAQLANMAYDI (sessiyada ko'rinadi, keyin yo'q).
    if (isDemoClinic()) return item;

    const patientId = await patientIdentifier(identifier);
    const saved = await clinicApi.uploadPatientMedia(patientId, 'rentgen', file, actualName, { extractedList });
    if (!saved) throw new Error('Fayl serverga saqlanmadi.');
    return item;


  },

  async getRentgenMeta(identifier: string | number): Promise<Omit<StoredMediaItem, 'file'> | null> {
    if (!identifier) return null;
    if (!isDemoClinic()) return remoteMeta(identifier, 'rentgen');
    const item = await this.getRentgen(identifier);
    if (!item) return null;
    const { file: _file, ...rest } = item;
    return rest;
  },

  async getRentgen(identifier: string | number): Promise<StoredMediaItem | null> {
    if (identifier && !isDemoClinic()) return remoteLoad(identifier, 'rentgen');
    if (!identifier) return null;
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_RENTGENS, 'readonly');
        const store = tx.objectStore(STORE_RENTGENS);
        const req = store.get(String(identifier));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('dentalMediaStore.getRentgen error:', e);
      return null;
    }
  },

  async deleteRentgen(identifier: string | number): Promise<void> {
    if (identifier && !isDemoClinic()) return remoteDelete(identifier, 'rentgen');
    if (!identifier) return;
    try {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_RENTGENS, 'readwrite');
        const store = tx.objectStore(STORE_RENTGENS);
        const req = store.delete(String(identifier));
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('dentalMediaStore.deleteRentgen error:', e);
    }
  }
};
