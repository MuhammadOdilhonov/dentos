'use client';

import React from 'react';
import { Appointment } from '../lib/types';
import {
  formatCompactPatientName,
  getContrastTextColor
} from '../lib/appointmentOverlap';
import {
  Circle,
  Check,
  AlertCircle,
  Clock,
  ArrowDownCircle,
  PlayCircle,
  XCircle,
  EyeOff,
  CheckCircle2,
  FileText,
  MessageSquare,
  AlertTriangle,
  Stethoscope,
  Lock
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

interface AppointmentCardProps {
  appointment: Appointment;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  style?: React.CSSProperties;
  doctorColor?: string;
  isOverlapping?: boolean;
  overlapLane?: number;
  isHovered?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const APPOINTMENT_STATUS_MAP: Record<
  string,
  {
    icon: React.ElementType;
    color: string;
    bg: string;
    labelKey: string;
  }
> = {
  new: { icon: Circle, color: '#3B82F6', bg: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-400/40', labelKey: 'aptst_new' },
  confirmed: { icon: Check, color: '#06B6D4', bg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-400/40', labelKey: 'aptst_confirmed' },
  unconfirmed: { icon: AlertCircle, color: '#F59E0B', bg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-400/40', labelKey: 'aptst_unconfirmed' },
  late: { icon: Clock, color: '#F97316', bg: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-400/40', labelKey: 'aptst_late' },
  arrived: { icon: ArrowDownCircle, color: '#EAB308', bg: 'bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-400/40', labelKey: 'aptst_arrived' },
  in_progress: { icon: PlayCircle, color: '#10B981', bg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-400/40', labelKey: 'aptst_in_progress' },
  waiting_bill: { icon: FileText, color: '#8B5CF6', bg: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-400/40', labelKey: 'aptst_waiting_bill' },
  cancelled: { icon: XCircle, color: '#EF4444', bg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-400/40', labelKey: 'aptst_cancelled' },
  no_show: { icon: EyeOff, color: '#64748B', bg: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-400/40', labelKey: 'aptst_no_show' },
  completed: { icon: CheckCircle2, color: '#0D9488', bg: 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-400/40', labelKey: 'aptst_completed' },
  debt: { icon: AlertTriangle, color: '#D97706', bg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-400/40', labelKey: 'aptst_debt' },
  reserved: { icon: Circle, color: '#3B82F6', bg: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-400/40', labelKey: 'aptst_reserved' },
  blocked: { icon: Lock, color: '#64748B', bg: 'bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700', labelKey: 'aptst_blocked' }
};

export default function AppointmentCard({
  appointment,
  onClick,
  style,
  doctorColor,
  isOverlapping = false,
  overlapLane = 0,
  isHovered = false,
  onMouseEnter,
  onMouseLeave
}: AppointmentCardProps) {
  const { language, tk } = useI18n();
  const { user } = useAuth();

  // Role check for doctor
  const isDoctorRole = user?.role === 'doctor';
  const isMyAppointment = isDoctorRole && Boolean(
    (user.id && String(appointment.doctor) === String(user.id)) ||
    (user.name && appointment.doctor_name && (
      user.name.toLowerCase().includes(appointment.doctor_name.toLowerCase()) ||
      appointment.doctor_name.toLowerCase().includes(user.name.toLowerCase())
    ))
  );

  // Doctor color indicator & contrast text
  const docColor = doctorColor || appointment.doctor_color || '#0EA5E9';
  const headerFg = getContrastTextColor(docColor);
  const isDarkTextHeader = headerFg === '#0F172A';

  // Status mapping
  const statusCfg = APPOINTMENT_STATUS_MAP[appointment.status] || APPOINTMENT_STATUS_MAP.new;
  const StatusIcon = statusCfg.icon;
  const statusLabel = tk(statusCfg.labelKey);

  // Time format
  const startTimeStr = new Date(appointment.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const endTimeStr = new Date(appointment.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Duration in minutes to dynamically adjust layout density
  const startMs = new Date(appointment.start_time).getTime();
  const endMs = new Date(appointment.end_time).getTime();
  const diffMinutes = Math.max(15, Math.round((endMs - startMs) / 60000));
  const isMini = diffMinutes <= 20; // 15-min ultra-short slot
  const isCompact = diffMinutes > 20 && diffMinutes <= 35; // 30-min short slot
  const isMedium = diffMinutes > 35 && diffMinutes <= 65; // 45-60 min standard slot
  const isLarge = diffMinutes > 65; // 75+ min extended slot

  const isNarrow = isOverlapping && !isHovered;
  const showExpandedMini = isMini && isHovered;

  // Smart patient name: shorten surname to initial when compact/narrow/long unless hovered wide
  const rawName = (appointment.patient_name || '').trim();
  const shouldShortenName = isHovered
    ? rawName.length > 26
    : isMini || isCompact || isNarrow || rawName.length > 16;
  const displayName = formatCompactPatientName(rawName, shouldShortenName);

  // Comment / Note text (Izoh)
  const noteText = (() => {
    const note = (appointment.treatment_notes || '').trim();
    const proc = (appointment.procedure || '').trim();
    if (note && proc) {
      return note.toLowerCase().includes(proc.toLowerCase()) ? note : `${proc} • ${note}`;
    }
    return note || proc;
  })();

  // Financial calculations
  const price = appointment.price || 0;
  const paid = appointment.paid_amount || 0;
  const debt = Math.max(0, price - paid);
  const hasDebt = debt > 0 || appointment.status === 'debt';
  const isFullyPaid = paid > 0 && debt === 0;
  const hasFinancialInfo = price > 0 || paid > 0 || hasDebt;

  // Localized texts
  const tPaid = tk('apt_paid');
  const tDebt = tk('aptst_debt');
  const tUnpaid = tk('apt_unpaid');
  const tTotal = tk('total_2');

  // Container status ring
  const borderRingClass = appointment.status === 'completed'
    ? 'ring-1 ring-teal-500/70'
    : appointment.status === 'debt'
    ? 'ring-1 ring-amber-500/70'
    : appointment.status === 'in_progress'
    ? 'ring-1 ring-emerald-500/80'
    : '';

  const isFaded = appointment.status === 'no_show' || appointment.status === 'cancelled';
  const fadedClass = isFaded
    ? 'opacity-45 saturate-[0.5] hover:opacity-100 hover:saturate-100'
    : '';

  // Overlap hairline separation for staggered right card (Image 5)
  const overlapBorderClass =
    isOverlapping && overlapLane > 0 && !isHovered
      ? 'ring-1 ring-white dark:ring-slate-900 shadow-sm'
      : '';

  const hoverScaleClass = isHovered
    ? isOverlapping
      ? 'shadow-2xl ring-2 ring-white dark:ring-slate-900'
      : 'shadow-lg'
    : 'shadow-xs';

  const cardTooltip = [
    `${startTimeStr}–${endTimeStr}`,
    rawName,
    appointment.patient_phone,
    statusLabel,
    noteText
  ]
    .filter(Boolean)
    .join(' · ');

  // 0. BLOCKED TIME CARD (Qabul bloklash)
  if (appointment.status === 'blocked') {
    return (
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        style={style}
        title={language === 'ru' ? 'Блокировка времени (нажмите чтобы изменить или удалить)' : 'Vaqt bloklangan (o‘zgartirish yoki o‘chirish uchun bosing)'}
        className={`absolute rounded-xl cursor-pointer transition-shadow duration-150 hover:shadow-md hover:border-slate-400 dark:hover:border-slate-500 bg-slate-100/95 dark:bg-slate-800/95 border-2 border-dashed border-slate-300 dark:border-slate-600 overflow-hidden flex flex-col select-none group ${
          !style?.left && !style?.right ? 'left-1 right-1' : ''
        }`}
      >
        <div className="px-2 py-1 bg-slate-200/90 dark:bg-slate-700/90 flex items-center justify-between gap-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0 truncate">
            <Lock className="w-3 h-3 text-slate-600 dark:text-slate-300 shrink-0" />
            <span className="font-bold text-[11px] text-slate-700 dark:text-slate-100 truncate">
              {language === 'ru' ? 'Блокировка' : language === 'uz' ? 'Bloklangan' : 'Blocked'}
            </span>
          </div>
          <span className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-200 shrink-0">
            {startTimeStr}–{endTimeStr}
          </span>
        </div>

        <div className="flex-1 px-2 py-1 flex flex-col justify-between overflow-hidden min-w-0 bg-[repeating-linear-gradient(45deg,transparent,transparent_8px,rgba(148,163,184,0.09)_8px,rgba(148,163,184,0.09)_16px)]">
          {appointment.treatment_notes && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate italic font-medium">
              «{appointment.treatment_notes}»
            </p>
          )}
          <div className="flex items-center justify-between mt-auto text-[10px] text-slate-400 font-medium">
            <span className="truncate">{appointment.doctor_name || 'Shifokor'}</span>
            <span className="text-[9px] uppercase font-bold text-slate-500 group-hover:text-blue-600 transition shrink-0 ml-1">
              {language === 'ru' ? 'Изменить' : 'O‘zgartirish'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const isCompactResting = isCompact && !isHovered;
  const isMiniResting = isMini && !showExpandedMini;

  // Unified single root <div> for all non-blocked cards so hovering never unmounts/remounts the DOM node
  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      title={cardTooltip}
      style={{
        ...style,
        ...(isMiniResting
          ? { backgroundColor: docColor, color: headerFg, borderColor: docColor }
          : { borderColor: isHovered ? docColor : `${docColor}85` })
      }}
      className={`absolute cursor-pointer transition-shadow duration-150 overflow-hidden select-none border ${borderRingClass} ${fadedClass} ${overlapBorderClass} ${hoverScaleClass} ${
        isMiniResting
          ? 'rounded-lg flex items-center justify-between gap-1 px-1.5'
          : 'rounded-xl flex flex-col bg-white dark:bg-[#1E293B]'
      } ${isDoctorRole && isMyAppointment ? 'ring-2 ring-blue-500/70' : ''} ${
        !style?.left && !style?.right ? 'left-1 right-1' : ''
      }`}
    >
      {isMiniResting ? (
        <>
          <div className="flex items-center gap-1 min-w-0 truncate leading-none">
            <span className={`font-mono text-[9.5px] font-bold shrink-0 ${isDarkTextHeader ? 'text-slate-900/80' : 'text-white/90'}`}>
              {startTimeStr}
            </span>
            <span className="font-extrabold text-[11px] truncate">
              {displayName}
            </span>
          </div>
          <div
            className="w-3.5 h-3.5 rounded-full bg-white/95 flex items-center justify-center shrink-0 shadow-2xs"
            title={`${tk('appointment_status_label')}: ${statusLabel}`}
          >
            <StatusIcon className="w-2.5 h-2.5" style={{ color: statusCfg.color }} />
          </div>
        </>
      ) : isCompactResting ? (
        <>
          {/* COMPACT 30-MIN TOP COLORED HEADER */}
          <div
            className="px-2 py-[3px] shrink-0 flex flex-col justify-center min-w-0"
            style={{ backgroundColor: docColor, color: headerFg }}
          >
            <div className="flex items-center justify-between gap-1 min-w-0 leading-[13px]">
              <div className="flex items-center gap-1 min-w-0 truncate">
                <span className={`font-mono text-[10px] font-bold shrink-0 ${isDarkTextHeader ? 'text-slate-900/80' : 'text-white/90'}`}>
                  {startTimeStr}
                </span>
                <span className="font-extrabold text-[11px] truncate tracking-tight">
                  {displayName}
                </span>
              </div>
              <div
                className="w-3.5 h-3.5 rounded-full bg-white/95 flex items-center justify-center shrink-0 shadow-2xs"
                title={`${tk('appointment_status_label')}: ${statusLabel}`}
              >
                <StatusIcon className="w-2.5 h-2.5" style={{ color: statusCfg.color }} />
              </div>
            </div>

            {appointment.patient_phone && (
              <div className="flex items-center justify-between gap-1 min-w-0 leading-[11px] mt-[1px]">
                <span className={`font-mono text-[9.5px] font-semibold truncate ${isDarkTextHeader ? 'text-slate-900/80' : 'text-white/90'}`}>
                  {appointment.patient_phone}
                </span>
                {appointment.sms_sent && (
                  <MessageSquare className={`w-2.5 h-2.5 shrink-0 ${isDarkTextHeader ? 'text-slate-900/80' : 'text-white/90'}`} />
                )}
              </div>
            )}
          </div>

          {/* COMPACT WHITE BODY */}
          <div className="flex-1 px-2 py-[2px] flex items-center justify-between gap-1 min-w-0 min-h-0 bg-white dark:bg-[#1E293B]">
            <span className="truncate text-[10.5px] font-medium text-slate-700 dark:text-slate-200 leading-tight">
              {noteText}
            </span>
            {hasDebt ? (
              <span className="px-1 py-[1px] rounded font-black text-[8.5px] bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 shrink-0 border border-rose-200 dark:border-rose-900/60">
                {debt > 0 ? debt.toLocaleString() : tDebt}
              </span>
            ) : isFullyPaid ? (
              <span className="px-1 py-[1px] rounded font-black text-[8.5px] bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 shrink-0 border border-emerald-200 dark:border-emerald-900/60">
                ✓ {paid.toLocaleString()}
              </span>
            ) : price > 0 ? (
              <span className="px-1 py-[1px] rounded font-bold text-[8.5px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
                {price.toLocaleString()}
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <>
          {/* 1. COLORED TOP HEADER: Time + Status + Patient Name + Phone */}
          <div
            className="px-2.5 py-1.5 shrink-0 flex flex-col gap-0.5 min-w-0"
            style={{ backgroundColor: docColor, color: headerFg }}
          >
            {/* Row 1: Time & Status */}
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className={`flex items-center gap-1 font-mono text-[10.5px] font-bold truncate leading-none ${isDarkTextHeader ? 'text-slate-900/85' : 'text-white/95'}`}>
                <Clock className="w-2.5 h-2.5 shrink-0 opacity-85" />
                <span className="truncate">{isNarrow ? startTimeStr : `${startTimeStr}–${endTimeStr}`}</span>
              </span>

              {isNarrow ? (
                <div
                  className="w-4 h-4 rounded-full bg-white/95 flex items-center justify-center shrink-0 shadow-2xs"
                  title={`${tk('appointment_status_label')}: ${statusLabel}`}
                >
                  <StatusIcon className="w-2.5 h-2.5" style={{ color: statusCfg.color }} />
                </div>
              ) : (
                <div
                  className="flex items-center gap-1 px-1.5 py-[2px] rounded-md text-[9.5px] font-bold bg-white/95 dark:bg-slate-900/90 shadow-2xs shrink-0 max-w-[92px]"
                  style={{ color: statusCfg.color }}
                  title={`${tk('appointment_status_label')}: ${statusLabel}`}
                >
                  <StatusIcon className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{statusLabel}</span>
                </div>
              )}
            </div>

            {/* Row 2: Patient Name (full or smart shortened surname) + SMS icon */}
            <div className="flex items-center justify-between gap-1 min-w-0">
              <h4 className="font-black text-[12px] sm:text-[12.5px] leading-tight truncate tracking-tight">
                {displayName}
              </h4>
              {appointment.sms_sent && (
                <span title="SMS yuborilgan" className={`shrink-0 ${isDarkTextHeader ? 'text-slate-900/80' : 'text-white/90'}`}>
                  <MessageSquare className="w-3 h-3" />
                </span>
              )}
            </div>

            {/* Row 3: Phone Number underneath */}
            {appointment.patient_phone && (
              <div className={`font-mono text-[10px] font-semibold leading-tight truncate ${isDarkTextHeader ? 'text-slate-900/80' : 'text-white/90'}`}>
                {appointment.patient_phone}
              </div>
            )}
          </div>

          {/* 2. WHITE BODY: Izoh (Comment/Procedure) + Financial Chip (only when > 0) */}
          <div className="flex-1 px-2.5 py-1.5 flex flex-col justify-between min-w-0 min-h-0 bg-white dark:bg-[#1E293B]">
            <div className="min-w-0 overflow-hidden">
              {noteText ? (
                <p
                  className={`text-[11px] font-medium text-slate-700 dark:text-slate-200 leading-snug ${
                    isLarge ? 'line-clamp-4' : isMedium ? 'line-clamp-2' : 'truncate'
                  }`}
                >
                  {noteText}
                </p>
              ) : isLarge && appointment.doctor_name ? (
                <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium truncate">
                  <Stethoscope className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{appointment.doctor_name}</span>
                </div>
              ) : null}
            </div>

            {hasFinancialInfo && (
              <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between text-[9.5px] gap-1 min-w-0 mt-1">
                {hasDebt ? (
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    {paid > 0 ? (
                      <>
                        <span className="px-1.5 py-0.5 rounded font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60 shrink-0">
                          {tPaid}: {paid.toLocaleString()}
                        </span>
                        <span className="px-1.5 py-0.5 rounded font-black bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/60 shrink-0">
                          {tDebt}: {debt.toLocaleString()} UZS
                        </span>
                      </>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded font-black bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/60 flex items-center gap-1 shrink-0">
                        <AlertTriangle className="w-2.5 h-2.5 inline shrink-0" />
                        <span>{tUnpaid}: {debt.toLocaleString()} UZS</span>
                      </span>
                    )}
                  </div>
                ) : isFullyPaid ? (
                  <span className="px-1.5 py-0.5 rounded font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-1 shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                    <span>{tPaid}: {paid.toLocaleString()} UZS</span>
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                    {tTotal}: {price.toLocaleString()} UZS
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
