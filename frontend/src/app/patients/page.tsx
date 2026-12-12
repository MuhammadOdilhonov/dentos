'use client';

import React, { useState, useEffect, useMemo, useRef, useDeferredValue, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { clinicApi, bustApiCache, isDemoClinic } from '../../lib/api';
import { useRealtimeSync } from '../../lib/realtime';
import { Patient, Appointment } from '../../lib/types';
import { buildPatientMatcher } from '../../lib/patientSearch';
import NewPatientModal from '../../components/NewPatientModal';
import dynamic from 'next/dynamic';
// Og'ir komponent (Three.js, DICOM, STL) — faqat kerak bo'lganda yuklanadi (tez ochilish uchun).
const KeynoteDentalPhotoProtocol = dynamic(() => import('../../components/KeynoteDentalPhotoProtocol'), {
  ssr: false,
  loading: () => (
    <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
      <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      <span className="text-sm font-semibold">Fotoprotokol yuklanmoqda…</span>
    </div>
  ),
});
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { isModuleEnabled } from '../../lib/modules';
import { PhotoProtocolFirstPage } from '../../components/PhotoProtocolStudio';
import {
  Check,
  Search,
  UserPlus,
  Phone,
  Calendar,
  FileText,
  X,
  AlertTriangle,
  Clock,
  CheckCircle2,
  AlertCircle,
  LayoutGrid,
  List,
  ChevronRight,
  Camera,
  Activity,
  Box,
  Users,
  ChevronLeft,
  Sparkles,
  ExternalLink,
  Layers,
  ArrowRight,
  Trash2,
  Loader2
} from 'lucide-react';

type StatusFilterType = 'all' | 'debt' | 'stale_appointments' | 'incomplete_profile' | 'good';
type SourceFilterType = 'all' | 'dentos' | 'excel';
type TabType = 'list' | 'foto' | 'rentgen' | 'skan';

const PAGE_SIZE = 12; // 10-20 oralig'ida har bir sahifa yuklanadi

function PatientsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, language, tr, tk } = useI18n();
  const { user } = useAuth();
  // Faqat SUPERADMIN ko'radigan boshqaruvlar: "Dentos / Excel" manba ajratkichi
  // va "Barcha bemorlarni o'chirish". Klinika ichidagi rollar (direktor, admin,
  // kassa, shifokor...) bularni ko'rmaydi.
  const isSuperAdmin = user?.role === 'superadmin';

  // Active Tab from query param
  const activeTab = (searchParams.get('tab') as TabType) || 'list';
  const patientIdParam = searchParams.get('patientId');

  const [patients, setPatients] = useState<Patient[]>([]);
  const [totalFilteredCount, setTotalFilteredCount] = useState<number>(0);
  const [serverCounts, setServerCounts] = useState({
    all: 0,
    debt: 0,
    stale: 0,
    incomplete: 0,
    good: 0
  });
  const [serverSourceCounts, setServerSourceCounts] = useState({
    all: 0,
    dentos: 0,
    excel: 0
  });
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilterType>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [viewByTab, setViewByTab] = useState<Record<TabType, 'table' | 'cards'>>({
    list: 'table',
    foto: 'cards',
    rentgen: 'cards',
    skan: 'cards',
  });
  const viewMode = viewByTab[activeTab] || (activeTab === 'list' ? 'table' : 'cards');
  const setViewMode = (mode: 'table' | 'cards') => {
    setViewByTab((prev) => ({ ...prev, [activeTab]: mode }));
  };
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);

  // Selected patient for viewing Photo / Rentgen / Skan
  const [selectedPatientForMedia, setSelectedPatientForMedia] = useState<Patient | null>(null);

  // Progressive 12-item server pagination + infinite scroll state
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pageReqSeqRef = useRef<number>(0);

  // Media presence (yashil ptichka) BAZADAN — re-render uchun hisoblagich
  const [mediaPresenceTick, setMediaPresenceTick] = useState(0);

  // Barcha bemorlarni bittada o'chirish holati
  const [isClearAllModalOpen, setIsClearAllModalOpen] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleConfirmClearAll = async () => {
    setIsClearingAll(true);
    try {
      const res = await clinicApi.clearAllPatients();
      setPatients([]);
      setTotalFilteredCount(0);
      setHasMore(false);
      setServerCounts({ all: 0, debt: 0, stale: 0, incomplete: 0, good: 0 });
      setServerSourceCounts({ all: 0, dentos: 0, excel: 0 });
      setIsClearAllModalOpen(false);
      setToastMessage(res.message || "Barcha bemorlar ma'lumotlari to‘liq o‘chirildi");
      setTimeout(() => setToastMessage(null), 3500);
    } catch (e: any) {
      alert(e?.message || "O'chirishda xatolik yuz berdi");
    } finally {
      setIsClearingAll(false);
    }
  };

  // Load 12 patients per page from backend (tez va yengil)
  const loadPatientsPage = React.useCallback(async (targetPage: number, reset: boolean) => {
    const seq = ++pageReqSeqRef.current;
    if (reset) {
      setIsInitialLoading(true);
    } else {
      setIsLoadingMore(true);
    }
    try {
      const resp = await clinicApi.getPatientsPage({
        page: targetPage,
        pageSize: PAGE_SIZE,
        search: deferredSearch,
        status: activeTab === 'list' ? statusFilter : 'all',
        source: sourceFilter,
      });
      if (seq !== pageReqSeqRef.current) return;
      const incoming = resp.results || [];
      setPatients((prev) => {
        if (reset) return incoming;
        const existingIds = new Set(prev.map((p) => p.id));
        return [...prev, ...incoming.filter((p) => !existingIds.has(p.id))];
      });
      setPage(resp.page || targetPage);
      setHasMore(Boolean(resp.has_more));
      setTotalFilteredCount(resp.total ?? incoming.length);
      if (resp.counts) setServerCounts(resp.counts);
      if (resp.source_counts) setServerSourceCounts(resp.source_counts);
    } finally {
      if (seq === pageReqSeqRef.current) {
        setIsInitialLoading(false);
        setIsLoadingMore(false);
      }
    }
  }, [deferredSearch, statusFilter, sourceFilter, activeTab]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPatientsPage(1, true);
    }, deferredSearch.trim() ? 180 : 0);
    return () => clearTimeout(timer);
  }, [loadPatientsPage, deferredSearch]);

  useRealtimeSync(['patients', 'appointments'], () => {
    bustApiCache();
    void loadPatientsPage(1, true);
  });

  // Foto/rentgen/skan tabida — har bemorda media bor-yo'qligini BAZADAN olamiz
  // (brauzerga bog'liq emas, admin ham ko'radi). Kelgach yashil ptichka chiqadi.
  useEffect(() => {
    if (
      (activeTab === 'foto' || activeTab === 'rentgen' || activeTab === 'skan') &&
      isModuleEnabled(user, activeTab)
    ) {
      clinicApi.fetchMediaPresence().then((res) => {
        if (res) setMediaPresenceTick((n) => n + 1);
      });
    }
  }, [activeTab, user]);

  // Sync selected patient from URL parameter (yuklanmagan bo'lsa ham yakka o'zini olib keladi)
  useEffect(() => {
    if (!patientIdParam) {
      setSelectedPatientForMedia(null);
      return;
    }
    const found = patients.find((p) => String(p.id) === String(patientIdParam));
    if (found) {
      setSelectedPatientForMedia(found);
      return;
    }
    let cancelled = false;
    clinicApi.getPatientById(Number(patientIdParam)).then((pt) => {
      if (!cancelled && pt) setSelectedPatientForMedia(pt);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [patientIdParam, patients]);

  const handleCreatePatient = async (patientData: Partial<Patient>, profileRecord?: Record<string, any>) => {
    const created = await clinicApi.createPatient(patientData);
    if (created?.id && profileRecord) {
      clinicApi.savePatientProfileRecord(created.id, profileRecord);
    }
    setPatients((prev) => [created, ...prev]);
    setTotalFilteredCount((c) => c + 1);
    setServerCounts((prev) => ({ ...prev, all: prev.all + 1 }));
    setIsNewPatientModalOpen(false);
  };

  // Analyze each loaded patient using server-provided total_apts / has_stale
  const patientStats = useMemo(() => {
    return patients.map((p) => {
      const hasDebt = p.balance < -1;
      const missingFields: string[] = [];
      const hasPhone = p.phone && p.phone.trim().replace(/[^0-9]/g, '').length >= 7;
      if (!hasPhone) {
        missingFields.push(tr('patients.phone'));
      }
      const isIncomplete = !hasPhone;
      const hasStale = Boolean(p.has_stale);
      const isGood = !hasDebt && !hasStale && !isIncomplete;

      let primaryStatus: 'debt' | 'stale' | 'incomplete' | 'good' = 'good';
      if (hasDebt) primaryStatus = 'debt';
      else if (hasStale) primaryStatus = 'stale';
      else if (isIncomplete) primaryStatus = 'incomplete';

      return {
        patient: p,
        hasDebt,
        staleApt: hasStale,
        isIncomplete,
        missingFields,
        isGood,
        primaryStatus,
        totalApts: Number(p.total_apts ?? 0)
      };
    });
  }, [patients, language]);

  const counts = serverCounts;
  const sourceCounts = serverSourceCounts;

  const filteredList = useMemo(() => {
    if (categoryFilter === 'All' || categoryFilter === 'Все') return patientStats;
    return patientStats.filter(({ patient: p }) => p.category_status === categoryFilter);
  }, [patientStats, categoryFilter]);

  // Infinite Scroll IntersectionObserver: loads next 12 patients cleanly
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore && !isInitialLoading) {
          void loadPatientsPage(page + 1, false);
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, isInitialLoading, page, loadPatientsPage, viewMode, activeTab]);

  // Handle Tab Switch
  const switchTab = (newTab: TabType) => {
    setSelectedPatientForMedia(null);
    if (newTab === 'list') {
      router.push('/patients');
    } else {
      router.push(`/patients?tab=${newTab}`);
    }
  };

  // Handle Click on Patient Card
  const handleCardClick = (p: Patient) => {
    if (activeTab === 'foto' || activeTab === 'rentgen' || activeTab === 'skan') {
      setSelectedPatientForMedia(p);
      router.push(`/patients?tab=${activeTab}&patientId=${p.id}`);
    } else {
      router.push(`/patients/${p.id}`);
    }
  };

  // If a patient is selected for viewing (Word photo / 3D CBCT / 3D STL)
  if (selectedPatientForMedia) {
    return (
      <div className="space-y-6 text-slate-900 dark:text-white transition-colors pb-12">
        <KeynoteDentalPhotoProtocol
          patient={selectedPatientForMedia}
          initialTab={activeTab === 'rentgen' ? 'rentgen' : activeTab === 'skan' ? 'skan' : 'foto'}
          allPatients={patients}
          onBack={() => {
            setSelectedPatientForMedia(null);
            router.push(activeTab === 'list' ? '/patients' : `/patients?tab=${activeTab}`);
          }}
          onPatientChange={(newId) => {
            const found = patients.find((p) => p.id === newId);
            if (found) setSelectedPatientForMedia(found);
            router.push(`/patients?tab=${activeTab}&patientId=${newId}`);
          }}
        />
      </div>
    );
  }

  const displayedPatients = filteredList;
  const totalDisplayCount = totalFilteredCount || filteredList.length;

  // Infinite-scroll sentinel — ham card, ham jadval ko'rinishida ishlatiladi (12 tadan serverdan keladi).
  const loadMoreSentinel = (
    <div ref={sentinelRef} className="py-8 flex flex-col items-center justify-center space-y-3">
      {hasMore ? (
        <div className="flex flex-col items-center space-y-2">
          <div className="flex items-center space-x-2 text-xs font-bold text-blue-600 dark:text-sky-400">
            {isLoadingMore && <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />}
            <span>{tk('pt_loading_more')} ({displayedPatients.length} / {totalDisplayCount})</span>
          </div>
          <button
            type="button"
            disabled={isLoadingMore}
            onClick={() => void loadPatientsPage(page + 1, false)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition disabled:opacity-50 cursor-pointer"
          >
            {tk('pt_show_more')} (+12)
          </button>
        </div>
      ) : !isInitialLoading ? (
        <div className="text-center text-xs font-medium text-slate-400 py-2">
          {tk('pt_all_loaded').replace('{n}', String(displayedPatients.length))}
        </div>
      ) : null}
    </div>
  );

  // Status Filter tabs for 'list' mode
  const filterTabs = [
    {
      id: 'all' as StatusFilterType,
      labelKey: 'pt_tab_all',
      color: 'bg-slate-400',
      activeClass: 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm',
      count: counts.all
    },
    {
      id: 'debt' as StatusFilterType,
      labelKey: 'pt_tab_debt',
      color: 'bg-rose-500',
      activeClass: 'bg-rose-600 text-white shadow-sm shadow-rose-500/25',
      count: counts.debt
    },
    {
      id: 'stale_appointments' as StatusFilterType,
      labelKey: 'pt_tab_stale',
      color: 'bg-amber-500',
      activeClass: 'bg-amber-600 text-white shadow-sm shadow-amber-500/25',
      count: counts.stale
    },
    {
      id: 'incomplete_profile' as StatusFilterType,
      labelKey: 'pt_tab_incomplete',
      color: 'bg-purple-500',
      activeClass: 'bg-purple-600 text-white shadow-sm shadow-purple-500/25',
      count: counts.incomplete
    },
    {
      id: 'good' as StatusFilterType,
      labelKey: 'pt_tab_good',
      color: 'bg-emerald-500',
      activeClass: 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/25',
      count: counts.good
    }
  ];

  return (
    <div className="space-y-6 text-slate-900 dark:text-white transition-colors pb-12">
      {/* ───────────────────────────────────────────────────────── */}
      {/* 1. HEADER & ACTION CONTROLS (Title, Mode, View Toggle, + Yangi bemor) */}
      {/* ───────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
              {activeTab === 'foto' ? (
                <>
                  <Camera className="w-7 h-7 text-indigo-600" />
                  <span>{tk('pt_foto_title')}</span>
                </>
              ) : activeTab === 'rentgen' ? (
                <>
                  <Activity className="w-7 h-7 text-emerald-600" />
                  <span>{tk('pt_rentgen_title')}</span>
                </>
              ) : activeTab === 'skan' ? (
                <>
                  <Box className="w-7 h-7 text-violet-600" />
                  <span>{tk('pt_skan_title')}</span>
                </>
              ) : (
                <>
                  <Users className="w-7 h-7 text-blue-600" />
                  <span>{t.patients}</span>
                </>
              )}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
              {totalDisplayCount} {tk('pt_cnt_patients')}
            </span>
            {isSuperAdmin && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500" />
                <span>{sourceCounts.dentos} Dentos</span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{sourceCounts.excel} Excel</span>
              </span>
            )}
            {activeTab !== 'list' && (() => {
              const totals = clinicApi.getMediaTotals();
              const backendCount = totals ? (activeTab === 'foto' ? totals.foto : activeTab === 'rentgen' ? totals.rentgen : totals.skan) : 0;
              const n = isDemoClinic() && backendCount === 0 ? 1 : backendCount;
              return (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1" title={tk('pt_media_has')}>
                  <Check className="w-3 h-3" strokeWidth={4} />
                  {n}
                </span>
              );
            })()}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
            {activeTab === 'foto'
              ? tk('pt_foto_sub')
              : activeTab === 'rentgen'
              ? tk('pt_rentgen_sub')
              : activeTab === 'skan'
              ? tk('pt_skan_sub')
              : tk('pt_list_sub')}
          </p>
        </div>

        {/* Top Right Controls: Table/Cards toggle (in all tabs: list, foto, rentgen, skan) & New Patient Button */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title={tk('pt_view_table')}
            >
              <List className="w-4 h-4" />
              <span className="text-[11px] font-bold hidden sm:inline">{tk('pt_view_table')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`p-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title={tk('pt_view_cards')}
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="text-[11px] font-bold hidden sm:inline">{tk('pt_view_cards')}</span>
            </button>
          </div>

          <button
            onClick={() => setIsNewPatientModalOpen(true)}
            className="flex items-center space-x-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-md shadow-blue-500/20 active:scale-95 shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>+ {t.addPatient}</span>
          </button>

          {isSuperAdmin && patients.length > 0 && (
            <button
              onClick={() => setIsClearAllModalOpen(true)}
              className="flex items-center space-x-1.5 px-3 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs font-bold transition active:scale-95 shrink-0"
              title="Barcha bemorlar ma'lumotlarini tozalash"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden sm:inline">Barcha bemorlar ma'lumoti qolmasin</span>
              <span className="sm:hidden">Tozalash</span>
            </button>
          )}
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────── */}
      {/* 3. SEARCH BAR & FILTERS                                   */}
      {/* ───────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        {/* Search Bar Input */}
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tk('pt_search_ph')}
            className="w-full pl-11 pr-10 py-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Status Filters if in 'list' mode */}
        {activeTab === 'list' && (
          <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mr-1">
              {tk('pt_by_status')}
            </span>
            {filterTabs.map((tab) => {
              const isActive = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    isActive
                      ? tab.activeClass
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${tab.color}`} />
                  <span>{tk(tab.labelKey)}</span>
                  <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${isActive ? 'bg-black/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Manba / Toifa filtrlari: Dentos (Yaratilgan) vs Excel (Yuklangan) —
            FAQAT superadmin ko'radi (klinika ichidagi rollarga ko'rinmaydi). */}
        {isSuperAdmin && (
        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <span className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mr-1">
            Toifa:
          </span>
          <button
            onClick={() => setSourceFilter('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
              sourceFilter === 'all'
                ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <span>Barchasi</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${sourceFilter === 'all' ? 'bg-black/20 text-white' : 'bg-slate-200 dark:bg-slate-700'}`}>
              {sourceCounts.all}
            </span>
          </button>
          <button
            onClick={() => setSourceFilter('dentos')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
              sourceFilter === 'dentos'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span>Dentos (Yaratilgan)</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${sourceFilter === 'dentos' ? 'bg-black/20 text-white' : 'bg-blue-200 dark:bg-blue-900 text-blue-800 dark:text-blue-200'}`}>
              {sourceCounts.dentos}
            </span>
          </button>
          <button
            onClick={() => setSourceFilter('excel')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
              sourceFilter === 'excel'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/25'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Excel (Yuklangan)</span>
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${sourceFilter === 'excel' ? 'bg-black/20 text-white' : 'bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200'}`}>
              {sourceCounts.excel}
            </span>
          </button>
        </div>
        )}
      </div>

      {/* ───────────────────────────────────────────────────────── */}
      {/* 4. PATIENT CARDS GALLERY (Cards View or Foto tab)         */}
      {/* ───────────────────────────────────────────────────────── */}
      {isInitialLoading && displayedPatients.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-200 dark:bg-slate-700 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-2.5 w-20 rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              </div>
              <div className="h-3 w-28 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-7 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {displayedPatients.map(({ patient: p, hasDebt, staleApt, isIncomplete, missingFields, primaryStatus }) => {
              const nameParts = p.full_name?.trim().split(' ').filter(Boolean) || [];
              const initials =
                nameParts.length >= 2
                  ? (nameParts[0][0] + nameParts[1][0]).toUpperCase()
                  : (nameParts[0]?.slice(0, 2) || 'BM').toUpperCase();

              // Foto/rentgen/skan tabларида: shu bemorda media bor-yo'qligi (rangli nuqta uchun)
              const media = activeTab !== 'list' ? clinicApi.getPatientMediaPresence(p.id) : null;
              const hasThisMedia = activeTab === 'foto' ? media?.foto : activeTab === 'rentgen' ? media?.rentgen : activeTab === 'skan' ? media?.skan : false;

              return (
                <div
                  key={p.id}
                  onClick={() => handleCardClick(p)}
                  className="cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-5 shadow-xs hover:shadow-xl hover:border-blue-400 dark:hover:border-blue-500 transition-all duration-200 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1 select-none"
                >
                  {/* Top card row: Avatar, Name, Card # */}
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Foto tabида avatar KO'RSATILMAYDI — ism bir qatorda, rasm ko'proq joy oladi */}
                        {activeTab !== 'foto' && (
                        <div
                          className={`w-11 h-11 rounded-2xl font-black text-xs flex items-center justify-center shrink-0 shadow-md ${
                            activeTab === 'rentgen'
                              ? 'bg-gradient-to-tr from-emerald-600 to-teal-400 text-white'
                              : activeTab === 'skan'
                              ? 'bg-gradient-to-tr from-violet-600 to-indigo-400 text-white'
                              : primaryStatus === 'debt'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-gradient-to-tr from-blue-600 to-sky-400 text-white'
                          }`}
                        >
                          {initials}
                        </div>
                        )}
                        <div className="min-w-0">
                          {/* Ism + karta raqami — bir qatorda */}
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-sky-400 transition">
                              {p.full_name}
                            </h4>
                            <span className="text-[11px] font-mono text-slate-400 shrink-0">#{p.id}</span>
                            {isSuperAdmin && (p.source === 'excel' ? (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">Excel (Yuklangan)</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">Dentos (Yaratilgan)</span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {p.category_status || 'Oddiy'}
                      </span>
                    </div>

                    {/* Foto tabида: foto-protokol BIRINCHI SAHIFASI (matn+rasm) — IndexedDB/localStorage'dan
                        o'zi yuklaydi va mazmun bo'lsagina ko'rsatadi (studioda kiritilgandan keyin ham ko'rinadi) */}
                    {activeTab === 'foto' && <PhotoProtocolFirstPage patientId={p.id} />}

                    {/* Middle Info: Phone & Mode-specific badge */}
                    <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {activeTab !== 'foto' && (
                      <div className="flex items-center space-x-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{p.phone || tk('pt_no_phone')}</span>
                      </div>
                      )}

                      {/* MODE SPECIFIC BADGES */}
                      {activeTab === 'foto' && (
                        <div className="flex items-center justify-between text-[10px]">
                          <div className="flex items-center space-x-1 text-indigo-600 dark:text-indigo-300 font-bold">
                            <Camera className="w-3 h-3 text-indigo-500 shrink-0" />
                            <span>{tk('pt_badge_foto')}</span>
                          </div>
                          <span className="flex items-center gap-1">
                            <span title={hasThisMedia ? tk('pt_media_has') : tk('pt_media_none')} className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-900 ${hasThisMedia ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}>{hasThisMedia && <Check className="w-2 h-2 text-white" strokeWidth={4} />}</span>
                            <span className="text-[9px] text-indigo-500 font-bold">{tk('pt_open_arrow')}</span>
                          </span>
                        </div>
                      )}

                      {activeTab === 'rentgen' && (
                        <div className="p-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60 flex items-center justify-between text-[11px]">
                          <div className="flex items-center space-x-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
                            <Activity className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>{tk('pt_rentgen_short')}</span>
                          </div>
                          <span className="flex items-center gap-1.5">
                            <span title={hasThisMedia ? tk('pt_media_has') : tk('pt_media_none')} className={`inline-flex items-center justify-center w-4 h-4 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-900 shadow-sm ${hasThisMedia ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}>{hasThisMedia && <Check className="w-2.5 h-2.5 text-white" strokeWidth={4} />}</span>
                            <span className="text-[10px] text-emerald-600 font-bold">{tk('pt_analyze_arrow')}</span>
                          </span>
                        </div>
                      )}

                      {activeTab === 'skan' && (
                        <div className="p-2 rounded-xl bg-violet-50/80 dark:bg-violet-950/40 border border-violet-100 dark:border-violet-900/60 flex items-center justify-between text-[11px]">
                          <div className="flex items-center space-x-1.5 text-violet-700 dark:text-violet-300 font-semibold">
                            <Box className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                            <span>{tk('pt_scanner')}</span>
                          </div>
                          <span className="flex items-center gap-1.5">
                            <span title={hasThisMedia ? tk('pt_media_has') : tk('pt_media_none')} className={`inline-flex items-center justify-center w-4 h-4 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-900 shadow-sm ${hasThisMedia ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}>{hasThisMedia && <Check className="w-2.5 h-2.5 text-white" strokeWidth={4} />}</span>
                            <span className="text-[10px] text-violet-600 font-bold">3D →</span>
                          </span>
                        </div>
                      )}

                      {activeTab === 'list' && (
                        <div className="flex items-center justify-between text-[11px] pt-1">
                          <span className="text-slate-400">{tk('pt_balance_label')}</span>
                          <span
                            className={`font-bold font-mono ${
                              p.balance < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : p.balance > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {p.balance < 0
                              ? `-${Math.abs(p.balance).toLocaleString()} UZS`
                              : p.balance > 0
                              ? `+${p.balance.toLocaleString()} UZS`
                              : '0 UZS'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Bottom Button */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                    <span className="text-[11px] text-slate-400">
                      {activeTab === 'foto'
                        ? tk('pt_card_foto')
                        : activeTab === 'rentgen'
                        ? tk('pt_card_rentgen')
                        : activeTab === 'skan'
                        ? tk('pt_scanner')
                        : tk('pt_card_profile')}
                    </span>

                    <span className="inline-flex items-center space-x-1 font-bold text-blue-600 dark:text-sky-400 group-hover:translate-x-1 transition-transform">
                      <span>{activeTab === 'list' ? tk('pt_open_chart') : tk('pt_open')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Infinite scroll sentinel (card ko'rinishi) */}
          {loadMoreSentinel}
        </div>
      ) : (
        /* ───────────────────────────────────────────────────────── */
        /* 6. TABLE VIEW (list / foto / rentgen / skan)               */
        /* ───────────────────────────────────────────────────────── */
        <>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            {activeTab === 'list' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 w-12 text-center">{tk('pt_col_status')}</th>
                  <th className="py-3 px-4">{tk('pt_col_patient')}</th>
                  <th className="py-3 px-4">{tk('pt_col_phone')}</th>
                  <th className="py-3 px-4">{tk('pt_col_category')}</th>
                  <th className="py-3 px-4">{tk('pt_col_visits')}</th>
                  <th className="py-3 px-4">{tk('pt_col_balance')}</th>
                  <th className="py-3 px-4">{tk('pt_col_anamnez')}</th>
                  <th className="py-3 px-4 text-right">{tk('pt_col_action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedPatients.map(({ patient: p, primaryStatus, totalApts }) => (
                  <tr
                    key={p.id}
                    onClick={() => handleCardClick(p)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-block w-2.5 h-2.5 rounded-full ${
                          primaryStatus === 'debt'
                            ? 'bg-rose-500 ring-4 ring-rose-500/20'
                            : primaryStatus === 'stale'
                            ? 'bg-amber-500 ring-4 ring-amber-500/20'
                            : primaryStatus === 'incomplete'
                            ? 'bg-purple-500 ring-4 ring-purple-500/20'
                            : 'bg-emerald-500'
                        }`}
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition">
                          {p.full_name}
                        </span>
                        {isSuperAdmin && (p.source === 'excel' ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">Excel (Yuklangan)</span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">Dentos (Yaratilgan)</span>
                        ))}
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 block">#{p.id}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {p.phone || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        {p.category_status || 'Oddiy'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                      {totalApts} {tk('pt_cnt_visits')}
                    </td>
                    <td className="py-3.5 px-4">
                      {(() => {
                        const amountText = p.balance < 0
                          ? `${tk('pt_debt_label')}${Math.abs(p.balance).toLocaleString()} UZS`
                          : p.balance > 0
                          ? `+${p.balance.toLocaleString()} UZS`
                          : '0 UZS';
                        const dotCls = p.balance < 0
                          ? 'bg-rose-500 ring-4 ring-rose-500/20'
                          : p.balance > 0
                          ? 'bg-emerald-500 ring-4 ring-emerald-500/20'
                          : 'bg-slate-300 dark:bg-slate-600';
                        const txtCls = p.balance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : p.balance > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500';
                        return (
                          <div className="relative inline-flex items-center group/bal" title={amountText}>
                            <span className={`inline-block w-3 h-3 rounded-full ${dotCls}`} />
                            <div className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 z-20 hidden group-hover/bal:block whitespace-nowrap px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-lg border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700">
                              <span className={txtCls}>{amountText}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 truncate max-w-xs">
                      {p.medical_history || p.notes || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardClick(p);
                        }}
                        className="px-3 py-1 bg-slate-100 dark:bg-slate-800 group-hover:bg-blue-600 group-hover:text-white rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 transition cursor-pointer"
                      >
                        {tk('pt_chart')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            ) : (
            /* Foto / Rentgen / Skan uchun jadval — aynan kartochkada chiqadigan ma'lumotlar */
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">{tk('pt_col_patient')}</th>
                  {activeTab !== 'foto' && <th className="py-3 px-4">{tk('pt_col_phone')}</th>}
                  <th className="py-3 px-4">{tk('pt_col_category')}</th>
                  <th className="py-3 px-4">
                    {activeTab === 'foto' ? tk('pt_badge_foto') : activeTab === 'rentgen' ? tk('pt_rentgen_short') : tk('pt_scanner')}
                  </th>
                  <th className="py-3 px-4 text-right">{tk('pt_col_action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedPatients.map(({ patient: p }) => {
                  const nameParts = p.full_name?.trim().split(' ').filter(Boolean) || [];
                  const initials =
                    nameParts.length >= 2
                      ? (nameParts[0][0] + nameParts[1][0]).toUpperCase()
                      : (nameParts[0]?.slice(0, 2) || 'BM').toUpperCase();
                  const media = clinicApi.getPatientMediaPresence(p.id);
                  const hasThisMedia =
                    activeTab === 'foto'
                      ? media?.foto
                      : activeTab === 'rentgen'
                      ? media?.rentgen
                      : media?.skan;
                  const subLabel =
                    activeTab === 'foto'
                      ? tk('pt_card_foto')
                      : activeTab === 'rentgen'
                      ? tk('pt_card_rentgen')
                      : tk('pt_scanner');
                  const badgeTitle =
                    activeTab === 'foto'
                      ? tk('pt_badge_foto')
                      : activeTab === 'rentgen'
                      ? tk('pt_rentgen_short')
                      : tk('pt_scanner');
                  const actionHint =
                    activeTab === 'foto'
                      ? tk('pt_open_arrow')
                      : activeTab === 'rentgen'
                      ? tk('pt_analyze_arrow')
                      : '3D →';

                  return (
                    <tr
                      key={p.id}
                      onClick={() => handleCardClick(p)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition cursor-pointer group"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {activeTab === 'foto' ? (
                            <div className="w-20 shrink-0 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                              <PhotoProtocolFirstPage patientId={p.id} />
                            </div>
                          ) : (
                            <div
                              className={`w-9 h-9 rounded-xl font-black text-[11px] flex items-center justify-center shrink-0 shadow-xs ${
                                activeTab === 'rentgen'
                                  ? 'bg-gradient-to-tr from-emerald-600 to-teal-400 text-white'
                                  : 'bg-gradient-to-tr from-violet-600 to-indigo-400 text-white'
                              }`}
                            >
                              {initials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition">
                                {p.full_name}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400">#{p.id}</span>
                              {isSuperAdmin && (p.source === 'excel' ? (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">Excel (Yuklangan)</span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">Dentos (Yaratilgan)</span>
                              ))}
                            </div>
                            <span className="text-[11px] text-slate-400 block mt-0.5">{subLabel}</span>
                          </div>
                        </div>
                      </td>
                      {activeTab !== 'foto' && (
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                          <div className="inline-flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{p.phone || tk('pt_no_phone')}</span>
                          </div>
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {p.category_status || 'Oddiy'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div
                          className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                            activeTab === 'foto'
                              ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                              : activeTab === 'rentgen'
                              ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-violet-50/80 dark:bg-violet-950/40 border-violet-100 dark:border-violet-900/60 text-violet-700 dark:text-violet-300'
                          }`}
                        >
                          {activeTab === 'foto' ? (
                            <Camera className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          ) : activeTab === 'rentgen' ? (
                            <Activity className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          ) : (
                            <Box className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                          )}
                          <span>{badgeTitle}</span>
                          <span
                            title={hasThisMedia ? tk('pt_media_has') : tk('pt_media_none')}
                            className={`inline-flex items-center justify-center w-4 h-4 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-900 ${
                              hasThisMedia ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          >
                            {hasThisMedia && <Check className="w-2.5 h-2.5 text-white" strokeWidth={4} />}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCardClick(p);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 group-hover:bg-blue-600 group-hover:text-white rounded-lg text-xs font-bold text-blue-600 dark:text-sky-400 transition cursor-pointer"
                        >
                          <span>{tk('pt_open')}</span>
                          <span className="text-[10px] opacity-80">({actionHint})</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            )}
          </div>
        </div>
        {/* Infinite scroll sentinel (jadval ko'rinishi) */}
        {loadMoreSentinel}
        </>
      )}

      {/* New Patient Modal */}
      <NewPatientModal
        isOpen={isNewPatientModalOpen}
        onClose={() => setIsNewPatientModalOpen(false)}
        onSave={handleCreatePatient}
      />

      {/* Barcha bemorlarni o'chirish tasdiqlash modali */}
      {isClearAllModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Barcha bemorlar ma'lumotlarini o‘chirish
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Qaytarib bo‘lmas amal
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-xs text-rose-700 dark:text-rose-300 leading-relaxed space-y-1.5">
              <p className="font-semibold">
                Diqqat! Klinikadagi jami {patients.length} nafar bemorning barcha ma’lumotlari:
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                <li>Ambulator tibbiy kartalari va tish formulalari</li>
                <li>Fotoprotokollar, rentgen va 3D skan fayllari</li>
                <li>Barcha qabullar va moliya/to‘lov tarixlari</li>
              </ul>
              <p className="font-bold text-rose-800 dark:text-rose-200 mt-1">
                butunlay yo‘q qilinadi. Buni ortga qaytarib bo‘lmaydi!
              </p>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Haqiqatan ham barcha bemorlar ma’lumotini o‘chirib yuborishni tasdiqlaysizmi?
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isClearingAll}
                onClick={() => setIsClearAllModalOpen(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isClearingAll}
                onClick={handleConfirmClearAll}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/25 transition disabled:opacity-50"
              >
                {isClearingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Ha, barchasini o‘chirish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast bildirishnomasi */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-bold shadow-xl border border-slate-700 dark:border-slate-200 animate-in fade-in slide-in-from-bottom-3 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

export default function PatientsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Yuklanmoqda...</div>}>
      <PatientsContent />
    </Suspense>
  );
}
