'use client';

import { useEffect, useRef } from 'react';
import { API_BASE_URL } from './http';

export type RealtimeTopic =
  | 'appointments'
  | 'patients'
  | 'finance'
  | 'tasks'
  | 'lab'
  | 'warehouse'
  | 'employees'
  | 'records';

type Listener = {
  topics: Set<RealtimeTopic>;
  callback: (changed: RealtimeTopic[]) => void;
};

const listeners = new Set<Listener>();
let lastVersions: Record<string, number> | null = null;
let lastClinicId: string | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let inFlight = false;
let channel: BroadcastChannel | null = null;
let visibilityBound = false;

function getAuthClinicId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('32desk_auth_user');
    if (!raw) return null;
    const u = JSON.parse(raw);
    return u?.clinicId ? String(u.clinicId) : null;
  } catch {
    return null;
  }
}

function notifyListeners(changed: RealtimeTopic[]) {
  if (changed.length === 0) return;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dentos-realtime', { detail: { topics: changed } }));
  }
  listeners.forEach((l) => {
    const matched = changed.filter((t) => l.topics.has(t));
    if (matched.length > 0) {
      try {
        l.callback(matched);
      } catch (err) {
        console.error('Realtime listener error:', err);
      }
    }
  });
}

async function pollVersionsOnce() {
  if (typeof window === 'undefined' || inFlight || listeners.size === 0) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  const clinicId = getAuthClinicId();
  if (!clinicId) return;

  if (lastClinicId !== clinicId) {
    lastClinicId = clinicId;
    lastVersions = null;
  }

  inFlight = true;
  try {
    const res = await fetch(`${API_BASE_URL}/events/version/?clinic=${encodeURIComponent(clinicId)}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'X-Dentos-Request': '1',
        'X-Clinic-ID': clinicId,
      },
    });
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    const nextVersions = data?.versions as Record<string, number> | undefined;
    if (!nextVersions || typeof nextVersions !== 'object') return;

    if (lastVersions === null) {
      lastVersions = nextVersions;
      return;
    }

    const changed: RealtimeTopic[] = [];
    for (const [k, v] of Object.entries(nextVersions)) {
      if (typeof v === 'number' && v !== (lastVersions[k] ?? 0)) {
        changed.push(k as RealtimeTopic);
      }
    }
    lastVersions = nextVersions;
    if (changed.length > 0) {
      notifyListeners(changed);
    }
  } catch {
    // Silent: background version check must never trigger "Server saqlamadi" banners.
  } finally {
    inFlight = false;
  }
}

function ensureStarted() {
  if (typeof window === 'undefined') return;
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel('dentos_realtime');
      channel.onmessage = (ev) => {
        const topics = ev?.data?.topics as RealtimeTopic[] | undefined;
        if (Array.isArray(topics) && topics.length > 0) {
          notifyListeners(topics);
        }
      };
    } catch {
      channel = null;
    }
  }
  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && listeners.size > 0) {
        void pollVersionsOnce();
      }
    });
  }
  if (!pollTimer && listeners.size > 0) {
    void pollVersionsOnce();
    pollTimer = setInterval(() => {
      void pollVersionsOnce();
    }, 2500);
  }
}

function stopIfIdle() {
  if (listeners.size === 0 && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function emitRealtimeChange(topics: RealtimeTopic[]) {
  if (!topics.length) return;
  notifyListeners(topics);
  if (channel) {
    try {
      channel.postMessage({ topics });
    } catch {}
  }
}

export function useRealtimeSync(
  topics: RealtimeTopic[],
  onUpdate: (changed: RealtimeTopic[]) => void,
  enabled = true
) {
  const cbRef = useRef(onUpdate);
  cbRef.current = onUpdate;
  const key = topics.join(',');

  useEffect(() => {
    if (!enabled || topics.length === 0) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let pending = new Set<RealtimeTopic>();

    const listener: Listener = {
      topics: new Set(topics),
      callback: (changed) => {
        changed.forEach((t) => pending.add(t));
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          const batch = Array.from(pending);
          pending = new Set();
          cbRef.current(batch);
        }, 120);
      },
    };

    listeners.add(listener);
    ensureStarted();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      listeners.delete(listener);
      stopIfIdle();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
}
