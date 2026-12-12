'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import Header from './Header';
import NewPatientModal from './NewPatientModal';
import LoginModal from './LoginModal';
import Link from 'next/link';
import { Lock, Sparkles, ArrowLeft, AlertTriangle, HardDrive, PhoneCall, CalendarClock } from 'lucide-react';
import SaveStatus from './SaveStatus';
import DemoBanner from './DemoBanner';
import { AuthProvider, useAuth } from '../lib/auth';
import { getBlockedRouteInfo } from '../lib/modules';
import { SUPPORT_PHONE } from '../lib/tariffs';
import { I18nProvider } from '../lib/i18n';
import { ThemeProvider } from '../lib/theme';
import { clinicApi } from '../lib/api';
import { Patient, ClinicStorageDetail } from '../lib/types';
import { BranchProvider } from '../lib/branchContext';

function ShellContent({ children }: { children: React.ReactNode }) {
  const { user, isInitialized } = useAuth();
  const [isNewPatientOpen, setIsNewPatientOpen] = useState(false);
  const pathname = usePathname();

  // Strict auth gate: If NOT logged in, redirect directly to /login
  React.useEffect(() => {
    if (isInitialized && !user && pathname !== '/' && pathname !== '/login') {
      window.location.href = '/login';
    }
  }, [isInitialized, user, pathname]);

  const [queryTab, setQueryTab] = React.useState<string | null>(null);
  const [storageWarning, setStorageWarning] = React.useState<{ serverPct: number; cloudPct: number; cloudQuota: number } | null>(null);
  const [storageBannerDismissed, setStorageBannerDismissed] = React.useState(false);
  const [expiryBannerDismissed, setExpiryBannerDismissed] = React.useState(false);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      setQueryTab(new URLSearchParams(window.location.search).get('tab'));
    }
  }, [pathname]);

  React.useEffect(() => {
    if (!isInitialized || !user || user.role === 'superadmin' || user.role === 'technician') return;
    if (!['director', 'deputy_director', 'admin'].includes(user.role)) return;
    let active = true;
    clinicApi.getClinicStorage().then((st: ClinicStorageDetail | null) => {
      if (!active || !st) return;
      const serverPct = Number(st.server?.usage_percent || 0);
      const cloudQuota = Number(st.cloud?.quota_gb || 0);
      const cloudPct = cloudQuota > 0 ? Number(st.cloud?.usage_percent || 0) : 0;
      if (serverPct >= 85 || (cloudQuota > 0 && cloudPct >= 85)) {
        setStorageWarning({ serverPct, cloudPct, cloudQuota });
      } else {
        setStorageWarning(null);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [isInitialized, user?.clinicId, user?.role]);

  const blockedInfo = React.useMemo(
    () => (isInitialized && user ? getBlockedRouteInfo(user, pathname, queryTab) : null),
    [isInitialized, user, pathname, queryTab]
  );

  const fallbackHome = user?.role === 'director' || user?.role === 'deputy_director' ? '/dashboard' : '/appointments';

  // 1. PUBLIC ROUTES: Bosh sahifa ('/') va Login sahifasi ('/login')
  // Sidebar va Header'siz, to'liq ekran sifatida render qilinadi.
  if (pathname === '/' || pathname === '/login') {
    return <>{children}</>;
  }

  // 2. Loading splash while auth initializes
  if (!isInitialized) {
    return (
      <div className="flex h-app w-screen items-center justify-center bg-[#070D1E] text-white">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto flex items-center justify-center animate-pulse">
            <img src="/logo.png" alt="DentOS" className="w-16 h-16 object-contain" />
          </div>
          <p className="text-xs text-slate-400 font-semibold tracking-wider uppercase">dentOS Dental System</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-app w-screen items-center justify-center bg-[#070D1E] text-white">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-400">Kirish sahifasiga yo‘naltirilmoqda…</p>
        </div>
      </div>
    );
  }

  const handleSavePatient = async (patientData: Partial<Patient>, profileRecord?: Record<string, any>) => {
    const created = await clinicApi.createPatient(patientData);
    if (created?.id && profileRecord) {
      clinicApi.savePatientProfileRecord(created.id, profileRecord);
    }
    setIsNewPatientOpen(false);
  };

  // 4. Authenticated shell with dark mode support
  return (
    <div className="flex flex-col h-app w-screen overflow-hidden bg-slate-100/70 dark:bg-[#080d19] font-sans antialiased text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Demo rejim ogohlantirishi (tepada aylanuvchi qator) */}
      <DemoBanner />

      <div className="flex flex-1 overflow-hidden">
      {/* Sidebar (Chap panel) */}
      <Sidebar />

      {/* Main Column */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Header (Yuqori panel) */}
        <Header
          onOpenNewPatient={() => setIsNewPatientOpen(true)}
          currentDateText="5 сен"
        />

        <SaveStatus />
        {/* Asosiy ishchi hudud (Main Content) */}
        <main className="flex-1 overflow-y-auto p-3 md:p-5 bg-[#F1F5F9]/70 dark:bg-[#0B132B] transition-colors duration-200">
          {user &&
            user.role !== 'superadmin' &&
            user.role !== 'technician' &&
            user.daysRemaining !== undefined &&
            user.daysRemaining !== null &&
            user.daysRemaining <= 10 &&
            !expiryBannerDismissed && (() => {
              const days = Number(user.daysRemaining);
              const isCritical = days <= 3;
              const contactPhone = user.supportPhone || SUPPORT_PHONE;
              return (
                <div
                  className={`mb-4 rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                    isCritical
                      ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-700/60 text-rose-900 dark:text-rose-200'
                      : 'border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700/60 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-sm">
                    <CalendarClock className={`w-5 h-5 shrink-0 ${isCritical ? 'text-rose-600' : 'text-amber-600'}`} />
                    <div>
                      <span className="font-bold">
                        {days <= 0
                          ? `Tarif muddati ${days === 0 ? 'bugun' : `${Math.abs(days)} kun oldin`} tugagan!`
                          : `Tarif muddati tugashiga ${days} kun qoldi!`}
                      </span>{' '}
                      <span className="text-xs opacity-90">
                        ({user.planTier || 'Standard'} · {user.billingCycle === 'annual' ? 'Yillik obuna' : 'Oylik obuna'}
                        {user.subscriptionExpiresAt ? ` · Tugash sanasi: ${user.subscriptionExpiresAt}` : ''}).{' '}
                        To‘lov va uzaytirish uchun bog‘laning:{' '}
                        <a href={`tel:${contactPhone.replace(/\s+/g, '')}`} className="font-bold underline">
                          {contactPhone}
                        </a>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:${contactPhone.replace(/\s+/g, '')}`}
                      className={`inline-flex items-center gap-1.5 rounded-lg text-white text-xs font-medium px-3 py-1.5 transition ${
                        isCritical ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      {contactPhone}
                    </a>
                    {(user.role === 'director' || user.role === 'deputy_director' || user.planTier?.toLowerCase() === 'solo') && (
                      <Link
                        href="/settings?tab=tariff"
                        className="inline-flex items-center gap-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-current/20 text-xs font-semibold px-3 py-1.5 hover:opacity-90 transition"
                      >
                        Tarifni ko‘rish
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpiryBannerDismissed(true)}
                      className="text-xs hover:underline px-2 py-1"
                    >
                      Yopish
                    </button>
                  </div>
                </div>
              );
            })()}

          {storageWarning && !storageBannerDismissed && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200 text-sm">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <span className="font-semibold">Xotira kvotasi to‘lishga yaqin: </span>
                  {storageWarning.serverPct >= 85 && (
                    <span>Server bazasi {storageWarning.serverPct.toFixed(0)}% to‘lgan. </span>
                  )}
                  {storageWarning.cloudQuota > 0 && storageWarning.cloudPct >= 85 && (
                    <span>Cloud S3 {storageWarning.cloudPct.toFixed(0)}% to‘lgan. </span>
                  )}
                  <span className="opacity-80">Tarifingizni kengaytirish yoki qo‘shimcha GB qo‘shish uchun SuperAdmin bilan bog‘laning.</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/settings?tab=storage"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium px-3 py-1.5 transition"
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  Xotirani ko‘rish
                </Link>
                <button
                  type="button"
                  onClick={() => setStorageBannerDismissed(true)}
                  className="text-xs text-amber-700 dark:text-amber-300 hover:underline px-2 py-1"
                >
                  Yopish
                </button>
              </div>
            </div>
          )}

          {blockedInfo ? (
            <div className="min-h-[68vh] flex items-center justify-center p-4">
              <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-7 text-center">
                <div className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700/50 flex items-center justify-center">
                  <Lock className="w-7 h-7 text-amber-600 dark:text-amber-400" />
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">
                  Joriy tarif: {user?.planTier || 'Start'}
                </span>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
                  Bu bo‘lim joriy tarifingizda mavjud emas
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                  <strong className="text-slate-800 dark:text-slate-200">{blockedInfo.label}</strong> — {blockedInfo.reason}
                </p>
                <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 mb-6 flex items-center justify-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    Ushbu imkoniyat <strong>{blockedInfo.requiredPlan}</strong> tarifidan boshlab ochiladi.
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Link
                    href={fallbackHome}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2.5 text-sm font-medium hover:opacity-90 transition"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Asosiy sahifaga qaytish
                  </Link>
                  <a
                    href="https://t.me/dentos_support"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-blue-600 text-blue-600 dark:text-blue-400 px-4 py-2.5 text-sm font-medium hover:bg-blue-50 dark:hover:bg-blue-950/30 transition"
                  >
                    Menejer bilan bog‘lanish
                  </a>
                </div>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      </div>

      {/* Global New Patient Modal */}
      <NewPatientModal
        isOpen={isNewPatientOpen}
        onClose={() => setIsNewPatientOpen(false)}
        onSave={handleSavePatient}
      />
    </div>
  );
}

export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <BranchProvider>
            <ShellContent>{children}</ShellContent>
          </BranchProvider>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
