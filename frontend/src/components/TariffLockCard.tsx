'use client';

import React from 'react';
import { Lock, Sparkles } from 'lucide-react';

interface TariffLockCardProps {
  title: string;
  description: string;
  requiredPlan?: string;
  currentPlan?: string;
  compact?: boolean;
}

export default function TariffLockCard({
  title,
  description,
  requiredPlan = 'Pro',
  currentPlan,
  compact = false,
}: TariffLockCardProps) {
  return (
    <div
      className={`rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 ${
        compact ? 'p-4' : 'p-6 sm:p-8 text-center'
      }`}
    >
      <div className={compact ? 'flex items-start gap-3' : 'flex flex-col items-center'}>
        <div
          className={`rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 ${
            compact ? 'w-10 h-10' : 'w-14 h-14 mb-4'
          }`}
        >
          <Lock className={compact ? 'w-5 h-5' : 'w-7 h-7'} />
        </div>
        <div className={compact ? 'flex-1' : 'max-w-md'}>
          <div className={`flex flex-wrap items-center gap-2 ${compact ? '' : 'justify-center mb-2'}`}>
            <h3 className={`font-bold text-slate-900 dark:text-white ${compact ? 'text-sm' : 'text-lg'}`}>
              {title}
            </h3>
            {currentPlan && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                Joriy: {currentPlan}
              </span>
            )}
          </div>
          <p className={`text-slate-600 dark:text-slate-300 ${compact ? 'text-xs mt-1' : 'text-sm mt-1 mb-4'}`}>
            {description}
          </p>
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-blue-800 dark:text-blue-200 text-xs font-semibold px-3 py-1.5 ${
              compact ? 'mt-2.5' : ''
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>{requiredPlan} tarifidan boshlab ochiladi</span>
          </div>
        </div>
      </div>
    </div>
  );
}
