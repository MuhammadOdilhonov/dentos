import type { Appointment } from './types';

export const MAX_CONCURRENT_APPOINTMENTS = 2;

const INACTIVE_STATUSES = new Set<string>(['cancelled', 'no_show']);

export interface OverlapCheckResult {
  allowed: boolean;
  maxConcurrent: number;
  hasBlocked: boolean;
  conflicts: Appointment[];
}

export interface CardLaneLayout {
  lane: number;
  totalLanes: number;
}

/**
 * Checks whether a doctor can accept an appointment in [startMs, endMs).
 * Allows up to MAX_CONCURRENT_APPOINTMENTS (2) simultaneous appointments,
 * rejects a 3rd overlapping appointment or any overlap with a blocked slot.
 */
export function checkDoctorOverlapLimit(
  appointments: Appointment[],
  doctorId: number,
  startMs: number,
  endMs: number,
  excludeAppointmentId?: number | null
): OverlapCheckResult {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { allowed: true, maxConcurrent: 0, hasBlocked: false, conflicts: [] };
  }

  const overlapping: Array<{ apt: Appointment; s: number; e: number }> = [];
  let hasBlocked = false;

  for (const apt of appointments) {
    if (excludeAppointmentId != null && apt.id === excludeAppointmentId) continue;
    if (apt.doctor !== doctorId) continue;
    if (INACTIVE_STATUSES.has(apt.status)) continue;

    const s = new Date(apt.start_time).getTime();
    const e = new Date(apt.end_time).getTime();
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;

    if (s < endMs && e > startMs) {
      if (apt.status === 'blocked') {
        hasBlocked = true;
      }
      overlapping.push({ apt, s, e });
    }
  }

  if (overlapping.length === 0) {
    return { allowed: true, maxConcurrent: 0, hasBlocked: false, conflicts: [] };
  }

  // Sweep-line across candidate start and every existing interval start inside [startMs, endMs)
  const checkPoints = new Set<number>([startMs]);
  for (const item of overlapping) {
    if (item.s > startMs && item.s < endMs) {
      checkPoints.add(item.s);
    }
  }

  let maxConcurrent = 0;
  for (const t of checkPoints) {
    let count = 0;
    for (const item of overlapping) {
      if (item.s <= t && t < item.e) {
        count++;
      }
    }
    if (count > maxConcurrent) {
      maxConcurrent = count;
    }
  }

  return {
    allowed: !hasBlocked && maxConcurrent < MAX_CONCURRENT_APPOINTMENTS,
    maxConcurrent,
    hasBlocked,
    conflicts: overlapping.map((o) => o.apt)
  };
}

/**
 * Computes deterministic ordering and side-by-side lane placement
 * for overlapping appointments in a single calendar column.
 */
export function computeColumnCardLayouts(appts: Appointment[]): {
  sorted: Appointment[];
  layouts: Map<number, CardLaneLayout>;
} {
  const sorted = [...appts].sort((a, b) => {
    const aStart = new Date(a.start_time).getTime();
    const bStart = new Date(b.start_time).getTime();
    if (aStart !== bStart) return aStart - bStart;

    const aDur = Math.max(15 * 60000, new Date(a.end_time).getTime() - aStart);
    const bDur = Math.max(15 * 60000, new Date(b.end_time).getTime() - bStart);
    if (aDur !== bDur) return bDur - aDur; // Longer card first (left lane)

    return (a.id || 0) - (b.id || 0);
  });

  const layouts = new Map<number, CardLaneLayout>();
  if (sorted.length === 0) return { sorted, layouts };

  // Build connected overlap clusters
  interface TimedItem {
    apt: Appointment;
    startMs: number;
    endMs: number;
  }
  const timed: TimedItem[] = sorted.map((apt) => {
    const startMs = new Date(apt.start_time).getTime();
    const rawEndMs = new Date(apt.end_time).getTime();
    const endMs = Math.max(startMs + 15 * 60000, Number.isFinite(rawEndMs) ? rawEndMs : startMs + 30 * 60000);
    return { apt, startMs, endMs };
  });

  let cluster: TimedItem[] = [];
  let clusterMaxEnd = -Infinity;

  const flushCluster = (items: TimedItem[]) => {
    if (items.length === 0) return;
    const laneEnds: number[] = [];
    const assigned: Array<{ id: number; lane: number }> = [];

    for (const item of items) {
      let placedLane = -1;
      for (let i = 0; i < laneEnds.length; i++) {
        if (laneEnds[i] <= item.startMs) {
          placedLane = i;
          laneEnds[i] = item.endMs;
          break;
        }
      }
      if (placedLane === -1) {
        placedLane = laneEnds.length;
        laneEnds.push(item.endMs);
      }
      assigned.push({ id: item.apt.id, lane: placedLane });
    }

    const totalLanes = Math.max(1, laneEnds.length);
    for (const entry of assigned) {
      layouts.set(entry.id, { lane: entry.lane, totalLanes });
    }
  };

  for (const item of timed) {
    if (cluster.length === 0 || item.startMs < clusterMaxEnd) {
      cluster.push(item);
      if (item.endMs > clusterMaxEnd) clusterMaxEnd = item.endMs;
    } else {
      flushCluster(cluster);
      cluster = [item];
      clusterMaxEnd = item.endMs;
    }
  }
  flushCluster(cluster);

  return { sorted, layouts };
}

/**
 * Formats patient full name cleanly; when compact/narrow, keeps first token full
 * and abbreviates the second token to its initial (e.g. "Zarina M.").
 */
export function formatCompactPatientName(fullName: string | undefined | null, preferShort: boolean): string {
  const clean = (fullName || '').trim();
  if (!clean) return '';
  if (!preferShort) return clean;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return clean;
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

/**
 * Returns readable foreground color (#FFFFFF or #0F172A) for a hex background color.
 */
export function getContrastTextColor(hexColor: string | undefined | null): '#FFFFFF' | '#0F172A' {
  const raw = (hexColor || '').trim().replace('#', '');
  let r = 14;
  let g = 165;
  let b = 233;

  if (raw.length === 3) {
    r = parseInt(raw[0] + raw[0], 16);
    g = parseInt(raw[1] + raw[1], 16);
    b = parseInt(raw[2] + raw[2], 16);
  } else if (raw.length === 6) {
    r = parseInt(raw.slice(0, 2), 16);
    g = parseInt(raw.slice(2, 4), 16);
    b = parseInt(raw.slice(4, 6), 16);
  }

  if ([r, g, b].some((v) => Number.isNaN(v))) return '#FFFFFF';

  // Relative perceived brightness (YIQ / sRGB weighted)
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 188 ? '#0F172A' : '#FFFFFF';
}

/**
 * Softens bright saturated doctor colors into calm, muted pastel-slate tones
 * so calendar cards are easy on the eyes while keeping each doctor distinct.
 */
export function softenCalendarColor(hexColor: string | undefined | null): string {
  const raw = (hexColor || '').trim().replace('#', '');
  let r = 91;
  let g = 158;
  let b = 214;

  if (raw.length === 3) {
    r = parseInt(raw[0] + raw[0], 16);
    g = parseInt(raw[1] + raw[1], 16);
    b = parseInt(raw[2] + raw[2], 16);
  } else if (raw.length === 6) {
    r = parseInt(raw.slice(0, 2), 16);
    g = parseInt(raw.slice(2, 4), 16);
    b = parseInt(raw.slice(4, 6), 16);
  }

  if ([r, g, b].some((v) => Number.isNaN(v))) return '#649BB8';

  // Step 1: Desaturate 24% toward luminance gray
  const lum = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
  const dr = r + (lum - r) * 0.24;
  const dg = g + (lum - g) * 0.24;
  const db = b + (lum - b) * 0.24;

  // Step 2: Blend 22% toward soft cool-white (#EEF2F6 = 238, 242, 246)
  const nr = Math.round(dr * 0.78 + 238 * 0.22);
  const ng = Math.round(dg * 0.78 + 242 * 0.22);
  const nb = Math.round(db * 0.78 + 246 * 0.22);

  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}
