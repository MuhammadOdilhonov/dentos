'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Appointment } from '../lib/types';
import { useI18n } from '../lib/i18n';

const MONTH_NAMES: Record<'uz' | 'ru' | 'en', string[]> = {
  uz: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'],
  ru: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};

const MONTH_NAMES_GENITIVE: Record<'uz' | 'ru' | 'en', string[]> = {
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};

const WEEKDAY_NAMES_FULL: Record<'uz' | 'ru' | 'en', string[]> = {
  uz: ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'],
  ru: ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
};

const WEEKDAY_NAMES_SHORT: Record<'uz' | 'ru' | 'en', string[]> = {
  uz: ['Du', 'Se', 'Cho', 'Pay', 'Ju', 'Sha', 'Yak'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
};

export const formatCalendarDate = (d: Date, lang: string): string => {
  const l: 'uz' | 'ru' | 'en' = lang === 'uz' || lang === 'ru' || lang === 'en' ? lang : 'ru';
  const day = d.getDate();
  const month = MONTH_NAMES_GENITIVE[l][d.getMonth()];
  const weekday = WEEKDAY_NAMES_FULL[l][d.getDay()];

  if (l === 'uz') return `${weekday}, ${day}-${month}`;
  if (l === 'ru') {
    const capitalizedMonth = month.charAt(0).toUpperCase() + month.slice(1);
    return `${weekday}, ${day} ${capitalizedMonth}`;
  }
  return `${weekday}, ${MONTH_NAMES.en[d.getMonth()]} ${day}`;
};

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

interface MiniCalendarPickerProps {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onClose: () => void;
  appointments?: Appointment[];
  activeDateStrings?: string[];
  className?: string;
}

export default function MiniCalendarPicker({
  selectedDate,
  onSelectDate,
  onClose,
  appointments = [],
  activeDateStrings = [],
  className = ''
}: MiniCalendarPickerProps) {
  const { t, language } = useI18n();
  const [pickerMonthDate, setPickerMonthDate] = useState<Date>(() => new Date(selectedDate));

  useEffect(() => {
    setPickerMonthDate(new Date(selectedDate));
  }, [selectedDate]);

  const pickerMonthTitle = useMemo(() => {
    const l: 'uz' | 'ru' | 'en' = language === 'uz' || language === 'ru' || language === 'en' ? language : 'ru';
    return `${MONTH_NAMES[l][pickerMonthDate.getMonth()]} ${pickerMonthDate.getFullYear()}`;
  }, [pickerMonthDate, language]);

  const appointmentDayKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const ds of activeDateStrings) {
      if (!ds) continue;
      const parts = ds.split('-').map(Number);
      if (parts.length === 3 && !parts.some(Number.isNaN)) {
        keys.add(`${parts[0]}-${parts[1] - 1}-${parts[2]}`);
      }
    }
    for (const a of appointments) {
      if (!a.start_time || a.status === 'cancelled' || a.status === 'blocked') continue;
      const d = new Date(a.start_time);
      if (!Number.isNaN(d.getTime())) {
        keys.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
      }
    }
    return keys;
  }, [appointments, activeDateStrings]);

  const pickerCells = useMemo(() => {
    const year = pickerMonthDate.getFullYear();
    const month = pickerMonthDate.getMonth();
    const first = new Date(year, month, 1);
    const startDow = (first.getDay() + 6) % 7;
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - startDow);

    const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = startDow + lastDayOfMonth > 35 ? 42 : 35;

    const cells: Date[] = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push(d);
    }
    return cells;
  }, [pickerMonthDate]);

  const handlePrevPickerMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPickerMonthDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextPickerMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPickerMonthDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handlePickerToday = (e: React.MouseEvent) => {
    e.stopPropagation();
    const today = new Date();
    setPickerMonthDate(today);
    onSelectDate(today);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl p-3.5 w-[300px] sm:w-[320px] select-none animate-in fade-in zoom-in-95 duration-150 ${className}`}
    >
      {/* Header: Prev month, Month Year Title, Next month */}
      <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={handlePrevPickerMonth}
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition cursor-pointer"
          title={language === 'uz' ? 'Oldingi oy' : language === 'en' ? 'Previous month' : 'Предыдущий месяц'}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 capitalize tracking-wide">
          {pickerMonthTitle}
        </div>

        <button
          type="button"
          onClick={handleNextPickerMonth}
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition cursor-pointer"
          title={language === 'uz' ? 'Keyingi oy' : language === 'en' ? 'Next month' : 'Следующий месяц'}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekdays Row */}
      <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
        {([0, 1, 2, 3, 4, 5, 6] as const).map((i) => {
          const l: 'uz' | 'ru' | 'en' = language === 'uz' || language === 'ru' || language === 'en' ? language : 'ru';
          const dayLabel = WEEKDAY_NAMES_SHORT[l][i];
          const isWeekend = i >= 5;
          return (
            <div
              key={i}
              className={`text-[11px] font-bold uppercase py-1 ${
                isWeekend ? 'text-rose-500/80 dark:text-rose-400/80' : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {dayLabel}
            </div>
          );
        })}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1">
        {pickerCells.map((cell) => {
          const inMonth = cell.getMonth() === pickerMonthDate.getMonth();
          const isToday = isSameDay(cell, new Date());
          const isSelected = isSameDay(cell, selectedDate);
          const hasAppts = appointmentDayKeys.has(`${cell.getFullYear()}-${cell.getMonth()}-${cell.getDate()}`);

          let cellStyle = '';
          if (isSelected && isToday) {
            cellStyle = 'bg-blue-600 text-white font-bold ring-2 ring-blue-300 dark:ring-blue-400 shadow-xs';
          } else if (isSelected) {
            cellStyle = 'bg-blue-600 text-white font-bold shadow-xs hover:bg-blue-700';
          } else if (isToday) {
            cellStyle = 'bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 font-extrabold ring-2 ring-blue-500 hover:bg-blue-200 dark:hover:bg-blue-900';
          } else if (inMonth) {
            cellStyle = 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium';
          } else {
            cellStyle = 'text-slate-300 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-[11px]';
          }

          return (
            <button
              key={cell.toISOString()}
              type="button"
              onClick={() => onSelectDate(new Date(cell))}
              className={`relative h-8 w-8 sm:h-8.5 sm:w-8.5 mx-auto rounded-xl flex flex-col items-center justify-center text-xs transition-all cursor-pointer ${cellStyle}`}
              title={formatCalendarDate(cell, language)}
            >
              <span>{cell.getDate()}</span>
              {hasAppts && (
                <span
                  className={`w-1 h-1 rounded-full mt-0.5 ${
                    isSelected ? 'bg-white' : isToday ? 'bg-blue-600 dark:bg-blue-400' : 'bg-blue-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Footer: Quick "Bugun" action + Close */}
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <button
          type="button"
          onClick={handlePickerToday}
          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline cursor-pointer flex items-center gap-1.5"
        >
          <span className="w-2 h-2 rounded-full bg-blue-500 inline-block animate-pulse" />
          <span>{t.today}</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:underline cursor-pointer"
        >
          {language === 'uz' ? 'Yopish' : language === 'en' ? 'Close' : 'Закрыть'}
        </button>
      </div>
    </div>
  );
}
