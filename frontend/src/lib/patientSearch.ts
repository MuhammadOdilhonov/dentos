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

export function matchesPatientFlexible(patient: PatientSearchable, query: string): boolean {
  if (!query || !query.trim()) return true;

  const rawQuery = normalizeSearchStr(query);
  const tokens = rawQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const rawName = normalizeSearchStr(patient.full_name || patient.patient_name || patient.name || '');
  const nameLat = cyrToLat(rawName);
  const nameCyr = latToCyr(rawName);

  const rawPhone = (patient.phone || '').trim();
  const digitsPhone = rawPhone.replace(/\D/g, '');

  const idStr = String(patient.id || '');
  const notesStr = normalizeSearchStr(
    `${patient.notes || ''} ${patient.treatment_notes || ''} ${patient.medical_history || ''} ${patient.card_number || ''}`
  );

  const words = rawName.split(/\s+/).filter(Boolean);
  const wordsLat = nameLat.split(/\s+/).filter(Boolean);
  const wordsCyr = nameCyr.split(/\s+/).filter(Boolean);

  // Every token in query must match something in the patient record
  return tokens.every((tok) => {
    const tokNorm = normalizeSearchStr(tok);
    const tokLat = cyrToLat(tokNorm);
    const tokCyr = latToCyr(tokNorm);
    const tokDigits = tok.replace(/\D/g, '');

    // 1. Check against full_name variants
    if (
      rawName.includes(tokNorm) ||
      rawName.includes(tokLat) ||
      rawName.includes(tokCyr) ||
      nameLat.includes(tokNorm) ||
      nameLat.includes(tokLat) ||
      nameCyr.includes(tokNorm) ||
      nameCyr.includes(tokCyr)
    ) {
      return true;
    }

    // 2. Check if any word starts with this token (initials / partials: "Odil M" -> "m" matches "muhammad")
    const matchesWordStart = (arr: string[], t: string) =>
      arr.some((w) => w.startsWith(t) || w.includes(t));

    if (
      matchesWordStart(words, tokNorm) ||
      matchesWordStart(wordsLat, tokLat) ||
      matchesWordStart(wordsCyr, tokCyr)
    ) {
      return true;
    }

    // 3. Check against phone
    if (tokDigits && digitsPhone && digitsPhone.includes(tokDigits)) {
      return true;
    }
    if (rawPhone.toLowerCase().includes(tokNorm)) {
      return true;
    }

    // 4. Check against ID
    if (idStr && (idStr === tokNorm || idStr.includes(tokNorm))) {
      return true;
    }

    // 5. Check against notes / medical history
    if (notesStr && (notesStr.includes(tokNorm) || notesStr.includes(tokLat) || notesStr.includes(tokCyr))) {
      return true;
    }

    return false;
  });
}
