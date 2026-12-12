'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Search,
  Calendar,
  UserPlus,
  Globe,
  Bell,
  CheckCircle2,
  ChevronDown,
  LogOut,
  Phone,
  Sun,
  Moon,
  Shield,
  User,
  Building2,
  MapPin,
  Check,
  Clock,
  XCircle,
  AlertCircle,
  MessageSquare,
  Send,
  CreditCard,
  Volume2,
  VolumeX
} from 'lucide-react';
import { clinicApi } from '../lib/api';
import { Patient, Appointment, ClinicNotification } from '../lib/types';
import { useAuth, UserRole } from '../lib/auth';
import { useI18n, Language } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { useBranch } from '../lib/branchContext';
import { useRealtimeSync } from '../lib/realtime';

interface HeaderProps {
  onOpenNewPatient?: () => void;
  onSelectToday?: () => void;
  currentDateText?: string;
}

export default function Header({ onOpenNewPatient, onSelectToday }: HeaderProps) {
  const { user, logout, switchRole } = useAuth();
  const { language, setLanguage, t, tr } = useI18n();
  const { theme, toggleTheme, isDark } = useTheme();
  const { branches, currentBranch, currentBranchId, selectBranch, canChangeBranch } = useBranch();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ patients: Patient[]; appointments: Appointment[] }>({
    patients: [],
    appointments: []
  });
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showBranchDropdown, setShowBranchDropdown] = useState(false);
  const [notifications, setNotifications] = useState<ClinicNotification[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifMuted, setNotifMuted] = useState(false);

  const notifStorageKey = `32desk_notif_read:${user?.clinicId || 'none'}:${user?.id || 'anon'}`;
  const notifMuteKey = `32desk_notif_sound_muted:${user?.clinicId || 'none'}`;
  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifInitializedRef = useRef(false);
  const readNotifIdsRef = useRef<string[]>([]);
  readNotifIdsRef.current = readNotifIds;
  const notifMutedRef = useRef(false);
  notifMutedRef.current = notifMuted;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const mutedRaw = localStorage.getItem(notifMuteKey);
      setNotifMuted(mutedRaw === '1');
    } catch {}
    const unlockAudio = () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        if (audioCtxRef.current.state === 'suspended') {
          void audioCtxRef.current.resume().catch(() => {});
        }
      } catch {}
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [notifMuteKey]);

  const playSoftSmsChime = React.useCallback(async () => {
    if (typeof window === 'undefined' || notifMutedRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const playTone = (freq: number, startOffset: number, duration: number, peakGain: number, type: OscillatorType = 'triangle') => {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        const overtoneGain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, now + startOffset);

        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

        overtoneGain.gain.setValueAtTime(0.0001, now + startOffset);
        overtoneGain.gain.exponentialRampToValueAtTime(peakGain * 0.28, now + startOffset + 0.015);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration * 0.7);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + startOffset);
        overtone.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.03);
        overtone.stop(now + startOffset + duration + 0.03);
      };
      // ~1 sekundli aniq, lekin yoqimli SMS xabarnoma qo'ng'iroqcha ohangi (G5 -> B5 -> D6 -> G6)
      playTone(784.0, 0.0, 0.34, 0.19);
      playTone(987.77, 0.16, 0.36, 0.21);
      playTone(1174.66, 0.33, 0.42, 0.22);
      playTone(1567.98, 0.50, 0.52, 0.20, 'sine');
    } catch {}
  }, []);

  const toggleNotifSound = () => {
    setNotifMuted((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(notifMuteKey, next ? '1' : '0');
        } catch {}
      }
      if (!next) {
        notifMutedRef.current = false;
        void playSoftSmsChime();
      }
      return next;
    });
  };

  useEffect(() => {
    notifInitializedRef.current = false;
    seenNotifIdsRef.current = new Set();
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(notifStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setReadNotifIds(Array.isArray(parsed) ? parsed : []);
    } catch {
      setReadNotifIds([]);
    }
  }, [notifStorageKey, currentBranchId]);

  const loadNotifications = React.useCallback(async () => {
    if (!user?.clinicId) {
      setNotifications([]);
      return;
    }
    setNotifLoading(true);
    try {
      const list = await clinicApi.getNotifications(currentBranchId ?? undefined);
      setNotifications(list);
      const readSet = new Set(readNotifIdsRef.current);
      if (!notifInitializedRef.current) {
        list.forEach((item) => seenNotifIdsRef.current.add(item.id));
        notifInitializedRef.current = true;
      } else {
        const hasFreshUnread = list.some((item) => !seenNotifIdsRef.current.has(item.id) && !readSet.has(item.id));
        list.forEach((item) => seenNotifIdsRef.current.add(item.id));
        if (hasFreshUnread) {
          playSoftSmsChime();
        }
      }
    } finally {
      setNotifLoading(false);
    }
  }, [user?.clinicId, currentBranchId, playSoftSmsChime]);

  useEffect(() => {
    void loadNotifications();
    if (!user?.clinicId) return;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadNotifications();
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [loadNotifications, user?.clinicId]);

  useRealtimeSync(['appointments', 'patients'], () => {
    void loadNotifications();
  }, Boolean(user?.clinicId));

  const persistReadIds = (nextIds: string[]) => {
    const trimmed = Array.from(new Set(nextIds)).slice(-200);
    setReadNotifIds(trimmed);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(notifStorageKey, JSON.stringify(trimmed));
      } catch {}
    }
  };

  const unreadNotifications = notifications.filter((n) => !readNotifIds.includes(n.id));

  const handleClearNotifications = () => {
    persistReadIds([...readNotifIds, ...notifications.map((n) => n.id)]);
  };

  const handleDismissOne = (id: string) => {
    persistReadIds([...readNotifIds, id]);
  };

  const formatNotifMeta = (item: ClinicNotification) => {
    const parts: string[] = [];
    if (item.patient_name) parts.push(item.patient_name);
    if (item.time_label) parts.push(item.time_label);
    if (item.doctor_name) parts.push(item.doctor_name);
    const head = parts.join(' • ');
    if (item.message) {
      return head ? `${head} — «${item.message}»` : item.message;
    }
    return head;
  };

  const getNotifTitleAndStyle = (kind: string) => {
    const isRu = language === 'ru';
    const isEn = language === 'en';
    switch (kind) {
      case 'confirmed':
        return {
          title: isRu ? 'Приём подтверждён' : isEn ? 'Appointment confirmed' : 'Qabul tasdiqlandi',
          box: 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900',
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />,
        };
      case 'late':
        return {
          title: isRu ? 'Пациент опаздывает' : isEn ? 'Patient running late' : 'Bemor kechikmoqda',
          box: 'bg-orange-50/80 dark:bg-orange-950/40 border-orange-200/80 dark:border-orange-900',
          icon: <Clock className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />,
        };
      case 'cancelled':
      case 'no_show':
        return {
          title:
            kind === 'no_show'
              ? isRu ? 'Не явился (Келмади)' : isEn ? 'No show' : 'Kelmadi'
              : isRu ? 'Приём отменён' : isEn ? 'Appointment cancelled' : 'Qabul bekor qilindi',
          box: 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-900',
          icon: <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />,
        };
      case 'reschedule':
      case 'human_requested':
        return {
          title:
            kind === 'human_requested'
              ? isRu ? 'Telegram: нужен оператор' : isEn ? 'Telegram: operator needed' : 'Telegram: operator kerak'
              : isRu ? 'Запрос на перенос' : isEn ? 'Reschedule request' : 'Vaqtini ko‘chirish so‘rovi',
          box: 'bg-amber-50/80 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-900',
          icon: <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
        };
      case 'waiting_bill':
        return {
          title: isRu ? 'Ожидает расчёт' : isEn ? 'Waiting for bill' : 'Hisob kutilmoqda',
          box: 'bg-purple-50/80 dark:bg-purple-950/40 border-purple-200/80 dark:border-purple-900',
          icon: <CreditCard className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5" />,
        };
      case 'telegram_reply':
        return {
          title: isRu ? 'Сообщение в Telegram' : isEn ? 'Telegram message' : 'Telegram xabar',
          box: 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-200/80 dark:border-sky-900',
          icon: <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />,
        };
      case 'telegram_reminder':
        return {
          title: isRu ? 'Telegram напоминание' : isEn ? 'Telegram reminder sent' : 'Telegram eslatma yuborildi',
          box: 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-200/80 dark:border-blue-900',
          icon: <Send className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />,
        };
      case 'sms_sent':
        return {
          title: isRu ? 'SMS уведомление' : isEn ? 'SMS notification' : 'SMS xabarnoma',
          box: 'bg-teal-50/80 dark:bg-teal-950/40 border-teal-200/80 dark:border-teal-900',
          icon: <Send className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />,
        };
      default:
        return {
          title: isRu ? 'Новая запись' : isEn ? 'New appointment' : 'Yangi qabul',
          box: 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-200/80 dark:border-blue-900',
          icon: <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />,
        };
    }
  };

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const branchRef = useRef<HTMLDivElement>(null);

  // Live search effect
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults({ patients: [], appointments: [] });
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      const res = await clinicApi.globalSearch(searchQuery);
      setSearchResults(res);
      setIsSearching(false);
      setShowSearchDropdown(true);
    }, 200);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setShowLangMenu(false);
      }
      if (branchRef.current && !branchRef.current.contains(e.target as Node)) {
        setShowBranchDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const languagesList: { code: Language; label: string; flag: string }[] = [
    { code: 'uz', label: 'O‘zbek', flag: '🇺🇿' },
    { code: 'ru', label: 'Русский', flag: '🇷🇺' },
    { code: 'en', label: 'English', flag: '🇬🇧' }
  ];

  return (
    <header className="h-14 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 flex items-center justify-between shadow-xs z-[45] relative select-none transition-colors duration-200">
      <div className="flex items-center gap-3 sm:gap-4">
        {/* 1. Global Search (Поиск) */}
        <div className="relative w-56 sm:w-72" ref={searchRef}>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => {
                if (searchQuery.trim()) setShowSearchDropdown(true);
              }}
              placeholder={t.searchPlaceholder}
              className="w-full bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100/80 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs pl-9 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-100 outline-none transition text-slate-900 dark:text-white placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 text-xs font-semibold"
              >
                ✕
              </button>
            )}
          </div>

          {/* Search Results Dropdown */}
          {showSearchDropdown && (
            <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50 animate-in fade-in">
              <div className="p-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                <span className="font-semibold">{t.search}</span>
                {isSearching && <span className="text-[10px] text-blue-600 dark:text-sky-400 animate-pulse">...</span>}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {/* Patients list */}
                {searchResults.patients.length > 0 && (
                  <div className="p-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400 px-2 py-1">{t.patients}</div>
                    {searchResults.patients.map((p) => (
                      <a
                        key={p.id}
                        href={`/patients/${p.id}`}
                        className="px-3 py-2 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition flex items-center justify-between group"
                      >
                        <div className="flex items-center space-x-2.5">
                          <div className="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold flex items-center justify-center text-xs">
                            {p.full_name[0]}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-sky-400">
                              {p.full_name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center space-x-1">
                              <Phone className="w-3 h-3 text-slate-400 inline" />
                              <span>{p.phone}</span>
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {p.category_status}
                        </span>
                      </a>
                    ))}
                  </div>
                )}

                {/* Appointments list */}
                {searchResults.appointments.length > 0 && (
                  <div className="p-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400 px-2 py-1">{t.appointments}</div>
                    {searchResults.appointments.map((a) => (
                      <div
                        key={a.id}
                        className="px-3 py-2 hover:bg-emerald-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition flex items-center justify-between"
                      >
                        <div>
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{a.patient_name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{a.treatment_notes} • {a.doctor_name}</p>
                        </div>
                        <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
                          {new Date(a.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {searchResults.patients.length === 0 && searchResults.appointments.length === 0 && !isSearching && (
                  <div className="p-6 text-center text-xs text-slate-400">
                    {tr('headerx.noResultsFound')}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 🏢 Branch Selector (Filial tanlash filtri) */}
        <div className="relative" ref={branchRef}>
          <button
            onClick={() => canChangeBranch && setShowBranchDropdown(!showBranchDropdown)}
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
              currentBranch
                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-sky-300'
                : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            } ${canChangeBranch ? 'hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shadow-2xs' : 'cursor-default'}`}
            title={canChangeBranch ? (tr('header.k')) : (tr('header.k2'))}
          >
            <Building2 className={`w-3.5 h-3.5 ${currentBranch ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`} />
            <span className="max-w-[120px] sm:max-w-[190px] truncate">
              {currentBranch ? currentBranch.name : (tr('header.allBranches'))}
            </span>
            {canChangeBranch && (
              <ChevronDown className="w-3 h-3 text-slate-400" />
            )}
          </button>

          {showBranchDropdown && canChangeBranch && (
            <div className="absolute left-0 mt-2 w-72 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50 animate-in fade-in py-1">
              <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {tr('header.selectBranch')}
              </div>

              {/* Barcha filiallar (All branches) */}
              <button
                onClick={() => { selectBranch(null); setShowBranchDropdown(false); }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition ${
                  currentBranchId === null ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-sky-400 font-bold' : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-900/60 flex items-center justify-center text-blue-600 dark:text-sky-400">
                    <Building2 className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="font-semibold">{tr('header.allBranches')}</p>
                    <p className="text-[10px] text-slate-400">{tr('header.k3')}</p>
                  </div>
                </div>
                {currentBranchId === null && <Check className="w-4 h-4 text-blue-600 dark:text-sky-400" />}
              </button>

              <div className="border-t border-slate-100 dark:border-slate-800 my-1" />

              {/* Individual branches */}
              {branches.map((b) => (
                <button
                  key={b.id}
                  onClick={() => { selectBranch(b.id); setShowBranchDropdown(false); }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition ${
                    currentBranchId === b.id ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-sky-400 font-bold' : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0">
                      <MapPin className="w-3.5 h-3.5" />
                    </div>
                    <div className="truncate max-w-[190px]">
                      <p className="font-semibold truncate">{b.name}</p>
                      <p className="text-[10px] text-slate-400 truncate">{b.address || b.phone}</p>
                    </div>
                  </div>
                  {currentBranchId === b.id && <Check className="w-4 h-4 text-blue-600 dark:text-sky-400 flex-shrink-0" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>


      {/* Right utilities: Calendar, UserPlus, Day/Night Theme, Language, Notifications, User Avatar */}
      <div className="flex items-center space-x-2 sm:space-x-3">
        {/* Calendar Today Icon */}
        <button
          onClick={onSelectToday}
          className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg transition"
          title={t.today}
        >
          <Calendar className="w-4 h-4" />
        </button>

        {/* Add Patient Icon */}
        <button
          onClick={onOpenNewPatient}
          className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg transition"
          title={t.addPatient}
        >
          <UserPlus className="w-4 h-4" />
        </button>

        {/* Day / Night Theme Toggle (Kun / Tun) */}
        <button
          onClick={toggleTheme}
          className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg transition"
          title={t.themeToggle}
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400 transition-transform rotate-0 hover:rotate-45" />
          ) : (
            <Moon className="w-4 h-4 text-sky-600 transition-transform rotate-0 hover:-rotate-12" />
          )}
        </button>

        {/* Language Switcher Dropdown (UZ / RU / EN) */}
        <div className="relative" ref={langRef}>
          <button
            onClick={() => setShowLangMenu(!showLangMenu)}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg transition text-xs font-bold border border-slate-200 dark:border-slate-700"
            title={tr('headerx.changeLanguage')}
          >
            <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            <span className="uppercase">{language}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {showLangMenu && (
            <div className="absolute right-0 mt-2 w-32 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 text-xs animate-in fade-in">
              {languagesList.map((l) => (
                <button
                  key={l.code}
                  onClick={() => {
                    setLanguage(l.code);
                    setShowLangMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition ${
                    language === l.code
                      ? 'text-blue-600 dark:text-sky-400 font-bold bg-blue-50/50 dark:bg-slate-800/60'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center space-x-1.5">
                    <span>{l.flag}</span>
                    <span>{l.label}</span>
                  </span>
                  {language === l.code && <span>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Bell Notifications (Real, clinic-scoped) */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              const next = !showNotifications;
              setShowNotifications(next);
              if (next) void loadNotifications();
            }}
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg transition relative cursor-pointer"
            title={t.notifications}
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
                {unreadNotifications.length > 9 ? '9+' : unreadNotifications.length}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-3 z-50 animate-in fade-in text-xs">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-slate-800 dark:text-white">{t.notifications}</span>
                  {unreadNotifications.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                      {unreadNotifications.length}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleNotifSound}
                    className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition cursor-pointer"
                    title={notifMuted
                      ? (language === 'ru' ? 'Включить звук' : language === 'en' ? 'Unmute chime' : 'Ovozni yoqish')
                      : (language === 'ru' ? 'Выключить звук' : language === 'en' ? 'Mute chime' : 'Ovozni o‘chirish')}
                  >
                    {notifMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                  </button>
                  {unreadNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearNotifications}
                      className="text-[10px] text-blue-600 dark:text-sky-400 hover:underline font-semibold cursor-pointer"
                    >
                      {tr('headerx.clear')}
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-0.5">
                {notifLoading && unreadNotifications.length === 0 ? (
                  <div className="py-6 text-center text-slate-400 text-[11px]">...</div>
                ) : unreadNotifications.length === 0 ? (
                  <div className="py-6 text-center text-slate-400 text-[11px]">
                    {language === 'ru'
                      ? 'Пока нет новых уведомлений'
                      : language === 'en'
                      ? 'No new notifications'
                      : 'Hozircha yangi xabarnomalar yo‘q'}
                  </div>
                ) : (
                  unreadNotifications.map((item) => {
                    const ui = getNotifTitleAndStyle(item.kind);
                    const href = item.patient_id ? `/patients/${item.patient_id}` : '/';
                    return (
                      <Link
                        key={item.id}
                        href={href}
                        onClick={() => {
                          handleDismissOne(item.id);
                          setShowNotifications(false);
                        }}
                        className={`p-2 rounded-xl border flex items-start gap-2 transition hover:brightness-95 dark:hover:brightness-110 ${ui.box}`}
                      >
                        {ui.icon}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {ui.title}
                            </p>
                            {item.timestamp && (
                              <span className="text-[9.5px] text-slate-400 shrink-0 font-mono">
                                {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                            {formatNotifMeta(item)}
                          </p>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Green Circle Avatar (MO) Matching Screenshot */}
        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center space-x-1 pl-1 pr-1.5 py-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <div className="w-8 h-8 rounded-full bg-[#10B981] text-white font-bold flex items-center justify-center text-xs shadow-sm ring-2 ring-emerald-300/40">
              {user?.initials || 'MO'}
            </div>
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 z-50 animate-in fade-in text-xs">
              {/* Profile Details */}
              <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-white">{user?.name || 'Музаффар Олимов'}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full inline-block">
                    {user?.roleLabel || 'Директор'}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">@{user?.username || 'director'}</span>
                </div>
              </div>

              {/* Role-specific portal shortcuts */}
              {(user?.role === 'superadmin' || user?.role === 'technician') && (
                <div className="py-1.5 border-b border-slate-100 dark:border-slate-800 space-y-0.5">
                  {user?.role === 'superadmin' && (
                    <Link
                      href="/super-admin"
                      onClick={() => setShowProfileMenu(false)}
                      className="w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-bold transition text-[11px]"
                    >
                      <span>⚡ SuperAdmin Paneli</span>
                    </Link>
                  )}
                  {user?.role === 'technician' && (
                    <Link
                      href="/technician"
                      onClick={() => setShowProfileMenu(false)}
                      className="w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-bold transition text-[11px]"
                    >
                      <span>🔧 Zubnoy Texnik Portali</span>
                    </Link>
                  )}
                </div>
              )}

              <div className="pt-1">
                <button
                  onClick={() => {
                    logout();
                    setShowProfileMenu(false);
                  }}
                  className="w-full text-left px-3 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg flex items-center space-x-2 font-semibold"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500" />
                  <span>{t.logout}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
