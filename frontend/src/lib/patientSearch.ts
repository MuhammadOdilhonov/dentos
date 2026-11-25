/**
 * Flexible patient search matching across Cyrillic, Latin, initials, and arbitrary word orders.
 * Examples:
 *  - "миро ами" matches "Амирхон Миродилов"
 *  - "Odil M" matches "Odilxonov Muhammad"
 *  - "Muhamm O" matches "Odilxonov Muhammad"
 *  - "Muhammad Odil" matches "Odilxonov Muhammad"
 *  - "851 88" matches "+998 97 851 88 88"
 */

const CYR_TO_LAT_MAP: [string, string][] = [
  ['ш', 'sh'], ['ч', 'ch'], ['ғ', 'g\''], ['ў', 'o\''], ['ё', 'yo'],
  ['ю', 'yu'], ['я', 'ya'], ['ц', 'ts'], ['а', 'a'], ['б', 'b'],
  ['в', 'v'], ['г', 'g'], ['д', 'd'], ['е', 'e'], ['ж', 'j'],
  ['з', 'z'], ['и', 'i'], ['й', 'y'], ['к', 'k'], ['л', 'l'],
  ['м', 'm'], ['н', 'n'], ['о', 'o'], ['п', 'p'], ['р', 'r'],
  ['с', 's'], ['т', 't'], ['у', 'u'], ['ф', 'f'], ['х', 'x'],
  ['ҳ', 'h'], ['қ', 'q'], ['э', 'e'], ['ъ', ''], ['ь', '']
];

const LAT_TO_CYR_MAP: [string, string][] = [
  ['sh', 'ш'], ['ch', 'ч'],
  ['g\'', 'ғ'], ['g’', 'ғ'], ['gʻ', 'ғ'], ['g`', 'ғ'],
  ['o\'', 'ў'], ['o’', 'ў'], ['oʻ', 'ў'], ['o`', 'ў'],
  ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['ts', 'ц'],
  ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'],
  ['e', 'е'], ['j', 'ж'], ['z', 'з'], ['i', 'и'], ['y', 'й'],
  ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'],
  ['p', 'п'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'],
  ['f', 'ф'], ['x', 'х'], ['h', 'ҳ'], ['q', 'қ']
];

export function cyrToLat(s: string): string {
  let res = (s || '').toLowerCase();
  for (const [c, l] of CYR_TO_LAT_MAP) {
    res = res.split(c).join(l);
  }
  return res;
}

export function latToCyr(s: string): string {
  let res = (s || '').toLowerCase();
  for (const [l, c] of LAT_TO_CYR_MAP) {
    res = res.split(l).join(c);
  }
  return res;
}

export function normalizeSearchStr(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[’‘ʻ`]/g, "'")
    .trim();
}

export interface PatientSearchable {
  id?: string | number;
  full_name?: string;
  patient_name?: string;
  name?: string;
  phone?: string;
  notes?: string;
  treatment_notes?: string;
  medical_history?: string;
  card_number?: string;
}

interface IndexedPatient {
  rawName: string;
  nameLat: string;
  nameCyr: string;
  words: string[];
  wordsLat: string[];
  wordsCyr: string[];
  digitsPhone: string;
  rawPhone: string;
  idStr: string;
  notesStr: string;
}

const patientIndexCache = new WeakMap<PatientSearchable, IndexedPatient>();

function getIndexedPatient(patient: PatientSearchable): IndexedPatient {
  const cached = patientIndexCache.get(patient);
  if (cached) return cached;

  const rawName = normalizeSearchStr(patient.full_name || patient.patient_name || patient.name || '');
  const nameLat = cyrToLat(rawName);
  const nameCyr = latToCyr(rawName);
  const indexed: IndexedPatient = {
    rawName,
    nameLat,
    nameCyr,
    words: rawName.split(/\s+/).filter(Boolean),
    wordsLat: nameLat.split(/\s+/).filter(Boolean),
    wordsCyr: nameCyr.split(/\s+/).filter(Boolean),
    digitsPhone: (patient.phone || '').replace(/\D/g, ''),
    rawPhone: normalizeSearchStr(patient.phone || ''),
    idStr: String(patient.id || ''),
    notesStr: normalizeSearchStr(
      `${patient.notes || ''} ${patient.treatment_notes || ''} ${patient.medical_history || ''} ${patient.card_number || ''}`
    )
  };
  patientIndexCache.set(patient, indexed);
  return indexed;
}

// A single query token, pre-converted to Latin / Cyrillic / digits once per query
// (instead of re-converting for every patient — this is what makes the search fast).
interface QueryToken {
  norm: string;
  lat: string;
  cyr: string;
  digits: string;
}

function buildQueryTokens(query: string): QueryToken[] {
  const rawQuery = normalizeSearchStr(query);
  return rawQuery
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => ({
      norm: tok,
      lat: cyrToLat(tok),
      cyr: latToCyr(tok),
      digits: tok.replace(/\D/g, '')
    }));
}

function tokenMatchesPatient(idx: IndexedPatient, t: QueryToken): boolean {
  const { rawName, nameLat, nameCyr, words, wordsLat, wordsCyr, digitsPhone, rawPhone, idStr, notesStr } = idx;

  // 1. Check against full_name variants
  if (
    rawName.includes(t.norm) ||
    rawName.includes(t.lat) ||
    rawName.includes(t.cyr) ||
    nameLat.includes(t.norm) ||
    nameLat.includes(t.lat) ||
    nameCyr.includes(t.norm) ||
    nameCyr.includes(t.cyr)
  ) {
    return true;
  }

  // 2. Check if any word starts with this token (initials / partials: "Odil M" -> "m" matches "muhammad")
  const matchesWordStart = (arr: string[], s: string) => arr.some((w) => w.startsWith(s) || w.includes(s));

  if (
    matchesWordStart(words, t.norm) ||
    matchesWordStart(wordsLat, t.lat) ||
    matchesWordStart(wordsCyr, t.cyr)
  ) {
    return true;
  }

  // 3. Check against phone (digits only, and formatted/raw with + spaces)
  if (t.digits && digitsPhone && digitsPhone.includes(t.digits)) {
    return true;
  }
  if (rawPhone && rawPhone.includes(t.norm)) {
    return true;
  }

  // 4. Check against ID
  if (idStr && (idStr === t.norm || idStr.includes(t.norm))) {
    return true;
  }

  // 5. Check against notes / medical history
  if (notesStr && (notesStr.includes(t.norm) || notesStr.includes(t.lat) || notesStr.includes(t.cyr))) {
    return true;
  }

  return false;
}

/**
 * Build a reusable matcher for a query. Converts the query once, then each patient
 * is tested against the pre-converted tokens. Use this when filtering a list so the
 * query isn't re-parsed for every single patient.
 */
export function buildPatientMatcher(query: string): (patient: PatientSearchable) => boolean {
  if (!query || !query.trim()) return () => true;
  const tokens = buildQueryTokens(query);
  if (tokens.length === 0) return () => true;
  return (patient: PatientSearchable) => {
    const idx = getIndexedPatient(patient);
    return tokens.every((t) => tokenMatchesPatient(idx, t));
  };
}

export function matchesPatientFlexible(patient: PatientSearchable, query: string): boolean {
  if (!query || !query.trim()) return true;
  const tokens = buildQueryTokens(query);
  if (tokens.length === 0) return true;
  const idx = getIndexedPatient(patient);
  // Every token in query must match something in the patient record
  return tokens.every((t) => tokenMatchesPatient(idx, t));
}
