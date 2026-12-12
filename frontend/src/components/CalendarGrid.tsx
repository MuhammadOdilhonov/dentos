'use client';

import React, { useState, useMemo } from 'react';
import { Employee, Appointment, WorkplaceItem } from '../lib/types';
import AppointmentCard from './AppointmentCard';
import MiniCalendarPicker, { formatCalendarDate } from './MiniCalendarPicker';
import { computeColumnCardLayouts, CardLaneLayout, softenCalendarColor } from '../lib/appointmentOverlap';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { clinicApi } from '../lib/api';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar,
  BookOpen,
  Check,
  Maximize2,
  Clock,
  User,
  Armchair,
  Plus,
  DollarSign,
  AlertTriangle,
  CreditCard,
  CheckCircle2,
  Wallet,
  Lock,
  UserPlus
} from 'lucide-react';

interface CalendarGridProps {
  currentDate: Date;
  onDateChange: (newDate: Date) => void;
  employees: Employee[];
  appointments: Appointment[];
  onSelectAppointment: (apt: Appointment, rect?: DOMRect) => void;
  onSlotClick: (doctorId: number, timeStr: string, durationMinutes?: number, targetDate?: Date) => void;
  onBlockTimeClick?: (doctorId: number, startTime: string, endTime: string, durationMinutes: number) => void;
  workplaces?: WorkplaceItem[];
  currentBranchId?: number | null;
  isWaitingOpen?: boolean;
  waitingCount?: number;
  onToggleWaiting?: () => void;
  isLoading?: boolean;
  isWindowLoading?: boolean;
  activeDateStrings?: string[];
  onViewRangeChange?: (dateFrom: string, dateTo: string) => void;
}

export default function CalendarGrid({
  currentDate,
  onDateChange,
  employees,
  appointments,
  onSelectAppointment,
  onSlotClick,
  onBlockTimeClick,
  workplaces = [],
  currentBranchId = null,
  isWaitingOpen = false,
  waitingCount = 0,
  onToggleWaiting,
  isLoading = false,
  isWindowLoading = false,
  activeDateStrings = [],
  onViewRangeChange
}: CalendarGridProps) {
  const { t, language, tr } = useI18n();
  const { user } = useAuth();
  // Administrator/kassa (reception) moliyaviy/monitoring KPI panelni KO'RMAYDI.
  const canSeeFinance = ['director', 'deputy_director', 'superadmin'].includes(user?.role || '');
  const [viewMode, setViewMode] = useState<'day' | '3days' | 'week' | 'month'>('day');
  const [groupMode, setGroupMode] = useState<'employees' | 'chairs'>('employees');
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [hoveredAptId, setHoveredAptId] = useState<number | null>(null);

  // Shifokor ustunlarini surib qayta tartiblash — har bir akkaunt uchun saqlanadi
  const orderStorageKey = user ? `32desk_doc_order_${user.id}` : null;
  const [doctorOrder, setDoctorOrder] = useState<number[]>([]);
  const [dragDocId, setDragDocId] = useState<number | null>(null);
  const [dragOverDocId, setDragOverDocId] = useState<number | null>(null);

  React.useEffect(() => {
    if (!orderStorageKey) return;
    // 1) localStorage — darhol (instant + offline/demo zaxira)
    try {
      const raw = localStorage.getItem(orderStorageKey);
      setDoctorOrder(raw ? JSON.parse(raw) : []);
    } catch { setDoctorOrder([]); }
    // 2) SERVERDAN — akkauntga saqlangan tartib (boshqa qurilma/brauzerdan ham bir xil)
    let cancelled = false;
    clinicApi.getUserPrefs().then((prefs) => {
      if (cancelled) return;
      const order = prefs?.calendar_doctor_order;
      if (Array.isArray(order)) {
        setDoctorOrder(order);
        try { localStorage.setItem(orderStorageKey, JSON.stringify(order)); } catch {}
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [orderStorageKey]);

  // Ism to'liq, familiya qisqa: "Muhammad Odilxonov" -> "Muhammad O."
  const shortDocName = (full?: string) => {
    if (!full) return '';
    const parts = full.replace(/^(Dr\.?\s*)/i, '').trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return parts[0] || '';
    const rest = parts.slice(1).map((p) => `${p[0].toUpperCase()}.`).join(' ');
    return `${parts[0]} ${rest}`;
  };

  // Live timer for current time red line
  React.useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Drag selection state for selecting multiple slots (e.g. 10:00 - 13:00)
  const [dragSelection, setDragSelection] = useState<{
    colKey: string;
    doctorId: number;
    startIndex: number;
    endIndex: number;
  } | null>(null);
  const [isMouseDownOnSlot, setIsMouseDownOnSlot] = useState(false);

  // Floating action popover ("Записать пациента" vs "Блокировать время")
  const [slotActionMenu, setSlotActionMenu] = useState<{
    doctorId: number;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    x: number;
    y: number;
  } | null>(null);

  // Time slots from 09:00 to 22:30 (every 30 mins)
  const timeSlots: string[] = [];
  for (let h = 9; h <= 22; h++) {
    timeSlots.push(`${h.toString().padStart(2, '0')}:00`);
    if (h < 22 || (h === 22)) {
      timeSlots.push(`${h.toString().padStart(2, '0')}:30`);
    }
  }

  const SLOT_HEIGHT = 64; // px per 30 mins — fits 3-row header + note cleanly even on 30-min slots
  const BASE_HOUR = 9;
  const BASE_MINUTE = 0;
  const BASE_TOTAL_MINUTES = BASE_HOUR * 60 + BASE_MINUTE;

  // Real-time position calculation for the red line
  const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
  const minutesFromStart = currentMinutes - BASE_TOTAL_MINUTES;
  const currentTopOffset = (minutesFromStart / 30) * SLOT_HEIGHT;
  const isWithinRange = minutesFromStart >= 0 && minutesFromStart <= timeSlots.length * 30;
  const currentTimeFormatted = currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Global mouseup & ESC key listener for slot drag-selection popover
  React.useEffect(() => {
    const handleGlobalMouseUp = (e: MouseEvent) => {
      if (isMouseDownOnSlot && dragSelection) {
        setIsMouseDownOnSlot(false);
        const minIdx = Math.min(dragSelection.startIndex, dragSelection.endIndex);
        const maxIdx = Math.max(dragSelection.startIndex, dragSelection.endIndex);
        const startT = timeSlots[minIdx] || '10:00';

        // SINGLE CLICK (no drag): directly open appointment modal!
        if (minIdx === maxIdx) {
          if (dragSelection.doctorId) {
            onSlotClick(dragSelection.doctorId, startT, 30);
          }
          setDragSelection(null);
          setSlotActionMenu(null);
          return;
        }

        // DRAG DOWN (multiple slots): show action menu popover (Block time / Book appointment)
        const [lastH, lastM] = (timeSlots[maxIdx] || '10:00').split(':').map(Number);
        const endTotalMin = (lastH || 0) * 60 + (lastM || 0) + 30;
        const endH = Math.min(23, Math.floor(endTotalMin / 60));
        const endM = endTotalMin % 60;
        const endT = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
        const duration = (maxIdx - minIdx + 1) * 30;

        const popoverWidth = 230;
        const popoverHeight = 110;
        const x = Math.min(window.innerWidth - popoverWidth - 10, Math.max(10, e.clientX));
        const y = Math.min(window.innerHeight - popoverHeight - 10, Math.max(10, e.clientY));

        setSlotActionMenu({
          doctorId: dragSelection.doctorId,
          startTime: startT,
          endTime: endT,
          durationMinutes: duration,
          x,
          y
        });
      } else {
        setIsMouseDownOnSlot(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSlotActionMenu(null);
        setDragSelection(null);
      }
    };

    window.addEventListener('mouseup', handleGlobalMouseUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMouseDownOnSlot, dragSelection, timeSlots, onSlotClick]);

  // Shifokor shu SANADA ishlaydimi: istisno sana (schedule_exceptions) haftalik
  // grafikdan USTUN. Grafik umuman kiritilmagan bo'lsa — ishlaydi deb hisoblanadi.
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const isDoctorWorkingOn = (doc: Employee, date: Date): boolean => {
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const exc = (doc.schedule_exceptions || []).find((e) => e.date === iso);
    if (exc) return Boolean(exc.is_workday);
    const details = doc.schedule_details;
    if (!details || details.length === 0) return true;
    const dowNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
    const d = details.find((s) => s.day === dowNames[date.getDay()]);
    if (!d) return true;
    return Boolean((d.enabled ?? d.is_workday) || (d.intervals && d.intervals.length > 0));
  };

  // Filter doctors and sort by branch so colleagues of same filial are clustered together.
  // Shifokorlar va qabul olib boruvchi direktor o'rinbosarlari (kreslo yoki faol grafigi bor) kalendarda chiqadi.
  const isClinicalStaff = (e: Employee) =>
    e.role === 'doctor' ||
    ((e.role === 'deputy_director' || e.role === 'director') &&
      (Boolean(e.chair && e.chair.trim()) ||
        Boolean(e.specialty) ||
        (Array.isArray(e.schedule_details) && e.schedule_details.some((s) => (s.enabled ?? s.is_workday) && s.intervals && s.intervals.length > 0))));
  const allDoctors = employees.filter(isClinicalStaff);
  // KUN ko'rinishida tanlangan sanada ishlamaydigan shifokor ustuni chiqarilmaydi.
  // Lekin o'sha kuni qabuli bor bo'lsa (ma'lumot nomuvofiqligi) — baribir ko'rsatamiz.
  // Xodimlar bo'yicha filter popover: null = barcha shifokorlar tanlangan, number[] = aniq tanlanganlar
  const [selectedDoctorIds, setSelectedDoctorIds] = useState<number[] | null>(null);
  const [isEmployeeFilterOpen, setIsEmployeeFilterOpen] = useState(false);
  const employeeFilterRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isEmployeeFilterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (employeeFilterRef.current && !employeeFilterRef.current.contains(e.target as Node)) {
        setIsEmployeeFilterOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsEmployeeFilterOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isEmployeeFilterOpen]);

  const rawDoctors = viewMode === 'day'
    ? allDoctors.filter((d) =>
        isDoctorWorkingOn(d, currentDate) ||
        appointments.some((a) => a.doctor === d.id && sameDay(new Date(a.start_time), currentDate))
      )
    : allDoctors;
  const allOrderedDoctors = useMemo(() => {
    const branchSort = (a: Employee, b: Employee) => {
      const aBranch = a.branch_name || (typeof a.branch === 'object' ? (a.branch as any)?.name : '') || 'Boshqa';
      const bBranch = b.branch_name || (typeof b.branch === 'object' ? (b.branch as any)?.name : '') || 'Boshqa';
      return aBranch.localeCompare(bBranch);
    };
    const base = [...rawDoctors];
    if (doctorOrder.length > 0) {
      return base.sort((a, b) => {
        const ia = doctorOrder.indexOf(a.id);
        const ib = doctorOrder.indexOf(b.id);
        if (ia === -1 && ib === -1) return branchSort(a, b);
        if (ia === -1) return 1; // saqlanmaganlar oxiriga
        if (ib === -1) return -1;
        return ia - ib;
      });
    }
    return base.sort(branchSort);
  }, [rawDoctors, doctorOrder]);

  // Tanlangan xodimlar (Xodimlar bo'yicha modal/popoverdan filtrlanganda)
  const doctors = useMemo(() => {
    if (selectedDoctorIds === null) return allOrderedDoctors;
    const idSet = new Set(selectedDoctorIds);
    return allOrderedDoctors.filter((d) => idSet.has(d.id));
  }, [allOrderedDoctors, selectedDoctorIds]);

  // Ustunni boshqa ustun ustiga tashlaganda tartibni yangilab, akkauntga saqlaymiz
  const reorderable = viewMode === 'day' && groupMode === 'employees';
  const handleReorderDrop = (targetDocId: number) => {
    const src = dragDocId;
    setDragDocId(null);
    setDragOverDocId(null);
    if (src == null || src === targetDocId) return;
    const ids = doctors.map((d) => d.id);
    const from = ids.indexOf(src);
    const to = ids.indexOf(targetDocId);
    if (from === -1 || to === -1) return;
    ids.splice(from, 1);
    ids.splice(to, 0, src);
    setDoctorOrder(ids);
    if (orderStorageKey) {
      try { localStorage.setItem(orderStorageKey, JSON.stringify(ids)); } catch {}
    }
    // SERVERGA saqlaymiz — faqat shu akkauntga, boshqa qurilmadan ham ko'rinadi
    clinicApi.saveUserPref('calendar_doctor_order', ids);
  };

  // Format date display dynamically by active locale (human-readable, robust across environments)
  const localeMap = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US' };
  const dateString = useMemo(() => {
    return formatCalendarDate(currentDate, language);
  }, [currentDate, language]);

  const handlePrevDay = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 1);
    onDateChange(d);
  };

  const handleNextDay = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + 1);
    onDateChange(d);
  };

  const handleToday = () => {
    onDateChange(new Date());
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Group columns by employee or by chairs (loaded from real workplaces for the active branch)
  const chairColors = ['#0EA5E9', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899', '#6366F1'];

  const columns = groupMode === 'employees'
    ? doctors.map((doc) => {
        const bName = doc.branch_name || (typeof doc.branch === 'object' ? (doc.branch as any)?.name : '') || '';
        return {
          id: doc.id,
          title: doc.full_name,
          subtitle: doc.specialty,
          chair: doc.chair,
          avatar: doc.avatar,
          color: doc.color,
          doctorId: doc.id,
          chairName: doc.chair,
          branchName: bName
        };
      })
    : (workplaces && workplaces.length > 0
        ? workplaces.map((wp, idx) => {
            const assignedDoc = doctors.find((d) => d.chair === wp.name || (d as any).chair_name === wp.name);
            return {
              id: wp.id,
              title: wp.name,
              subtitle: assignedDoc ? assignedDoc.full_name : (wp.branch_name || t.chair),
              chair: String(wp.id),
              doctorId: assignedDoc?.id || (doctors[idx % (doctors.length || 1)]?.id) || 1,
              chairName: wp.name,
              color: wp.color || chairColors[idx % chairColors.length],
              avatar: assignedDoc?.avatar,
              branchName: wp.branch_name || ''
            };
          })
        : [
            { id: 101, title: `${t.chair} 1`, subtitle: doctors[0]?.full_name || 'Dr. Alimov', chair: '1', doctorId: doctors[0]?.id || 1, chairName: 'Кресло 1', color: '#0EA5E9', avatar: doctors[0]?.avatar, branchName: '' },
            { id: 102, title: `${t.chair} 2`, subtitle: doctors[1]?.full_name || 'Dr. Usmanov', chair: '2', doctorId: doctors[1]?.id || 2, chairName: 'Кресло 2', color: '#8B5CF6', avatar: doctors[1]?.avatar, branchName: '' },
            { id: 103, title: `${t.chair} 3`, subtitle: doctors[2]?.full_name || 'Dr. Rasulov', chair: '3', doctorId: doctors[2]?.id || 3, chairName: 'Кресло 3', color: '#10B981', avatar: doctors[2]?.avatar, branchName: '' },
            { id: 104, title: `${t.chair} 4`, subtitle: doctors[3]?.full_name || 'Dr. Abdullaeva', chair: '4', doctorId: doctors[3]?.id || 4, chairName: 'Кресло 4', color: '#F59E0B', avatar: doctors[3]?.avatar, branchName: '' }
          ]
      );

  // Helper to compute card position + overlap lane + hover expansion
  const getCardStyle = (
    apt: Appointment,
    layout: CardLaneLayout | undefined,
    isHovered: boolean,
    isLastCol: boolean
  ): React.CSSProperties => {
    const start = new Date(apt.start_time);
    const end = new Date(apt.end_time);

    const startMinutes = start.getHours() * 60 + start.getMinutes();
    const endMinutes = end.getHours() * 60 + end.getMinutes();

    const diffMinutes = Math.max(endMinutes - startMinutes, 15);
    const offsetMinutes = startMinutes - BASE_TOTAL_MINUTES;

    const top = (offsetMinutes / 30) * SLOT_HEIGHT;
    const rawHeight = (diffMinutes / 30) * SLOT_HEIGHT - 3;
    const baseHeight = Math.max(rawHeight, 26);

    const totalLanes = layout?.totalLanes ?? 1;
    const lane = layout?.lane ?? 0;
    const isOverlapping = totalLanes > 1;

    const style: React.CSSProperties = {
      top: `${Math.max(top, 0)}px`,
      height: `${baseHeight}px`,
      zIndex: isHovered ? 25 : 10 + lane
    };

    if (isOverlapping) {
      if (isHovered) {
        if (isLastCol) {
          if (lane === 0) {
            style.left = '3px';
            style.right = 'auto';
            style.width = 'calc(100% - 6px)';
          } else {
            style.right = '3px';
            style.left = 'auto';
            style.width = 'max(calc(100% - 6px), 196px)';
          }
        } else {
          style.left = '3px';
          style.right = 'auto';
          style.width = 'max(calc(100% - 6px), 196px)';
        }
        if (baseHeight < 74) {
          style.height = 'auto';
          style.minHeight = '74px';
        }
      } else if (totalLanes === 2) {
        // 2 ta bemor ustma-ust tushganda ham o'ng tomonda + uchun 22px bo'sh joy qoldirish
        if (lane === 0) {
          style.left = '3px';
          style.right = 'auto';
          style.width = 'calc((100% - 25px) * 0.56)';
          style.zIndex = 11;
        } else {
          style.left = 'calc(3px + (100% - 25px) * 0.44)';
          style.right = 'auto';
          style.width = 'calc((100% - 25px) * 0.56)';
          style.zIndex = 13;
        }
      } else {
        style.left = `calc(3px + (100% - 25px) * ${lane / totalLanes})`;
        style.right = 'auto';
        style.width = `calc((100% - 25px) / ${totalLanes} - 2px)`;
      }
    } else {
      // Hover bo'lganda kartochka + joyini ham yopib to'liq kenglikda ko'rinadi
      style.left = '3px';
      style.right = 'auto';
      style.width = isHovered ? 'calc(100% - 6px)' : 'calc(100% - 25px)';
      if (isHovered && diffMinutes <= 20) {
        style.height = 'auto';
        style.minHeight = '74px';
      }
    }

    return style;
  };

  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const aptDate = (a: Appointment) => new Date(a.start_time);

  // Dates shown as columns for the 3-day / week views
  const viewDates: Date[] = [];
  if (viewMode === '3days' || viewMode === 'week') {
    const count = viewMode === '3days' ? 3 : 7;
    const start = new Date(currentDate);
    if (viewMode === 'week') {
      const dow = (start.getDay() + 6) % 7; // Monday-based
      start.setDate(start.getDate() - dow);
    }
    for (let i = 0; i < count; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      viewDates.push(d);
    }
  }

  // Month matrix (6 weeks × 7 days) for the month view
  const monthCells: Date[] = [];
  if (viewMode === 'month') {
    const first = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const startDow = (first.getDay() + 6) % 7; // Monday-based
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - startDow);
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      monthCells.push(d);
    }
  }

  // Mini calendar datepicker state & logic
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const datePickerRef = React.useRef<HTMLDivElement>(null);

  // Click outside and Escape key to close popover
  React.useEffect(() => {
    if (!isDatePickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setIsDatePickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDatePickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDatePickerOpen]);

  const handleSelectPickerDate = (cellDate: Date) => {
    onDateChange(new Date(cellDate));
    setViewMode('day');
    setIsDatePickerOpen(false);
  };

  React.useEffect(() => {
    if (!onViewRangeChange) return;
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (viewMode === 'month' && monthCells.length > 0) {
      onViewRangeChange(fmt(monthCells[0]), fmt(monthCells[monthCells.length - 1]));
    } else if ((viewMode === 'week' || viewMode === '3days') && viewDates.length > 0) {
      onViewRangeChange(fmt(viewDates[0]), fmt(viewDates[viewDates.length - 1]));
    }
  }, [viewMode, currentDate]);

  // Unified grid columns for time-based views (day = doctors/chairs, 3day/week = dates)
  interface GridCol {
    key: string;
    headerTop: string;
    headerSub: string;
    badge?: string;
    branchName?: string;
    color: string;
    avatar?: string;
    doctorId?: number;
    appts: Appointment[];
    onSlot: (time: string) => void;
    isToday?: boolean;
    perApptColor?: boolean;
  }

  const selectedDoctorSet = useMemo(
    () => (selectedDoctorIds === null ? null : new Set(selectedDoctorIds)),
    [selectedDoctorIds]
  );
  const singleFilteredDoctorId = selectedDoctorIds && selectedDoctorIds.length === 1 ? selectedDoctorIds[0] : null;
  const isSlotSelectedDateFiltered = (a: Appointment) =>
    !selectedDoctorSet || selectedDoctorSet.has(a.doctor);

  const gridCols: GridCol[] =
    viewMode === 'day'
      ? columns.map((col) => ({
          key: String(col.id),
          headerTop: col.title,
          headerSub: col.subtitle,
          badge: col.chair,
          branchName: (col as any).branchName || '',
          color: col.color || '#0EA5E9',
          avatar: col.avatar,
          doctorId: col.doctorId,
          appts: appointments.filter((a) => {
            if (!isSameDay(aptDate(a), currentDate)) return false;
            if (groupMode === 'employees') {
              return a.doctor === col.doctorId || (a as any).doctor_id === col.doctorId;
            } else {
              return a.chair_name === col.chairName || (a as any).workplace === col.id || (a as any).workplace_id === col.id;
            }
          }),
          onSlot: (time: string) => onSlotClick(col.doctorId, time)
        }))
      : viewDates.map((d) => ({
          key: d.toISOString(),
          headerTop: d.toLocaleDateString(localeMap[language] || 'ru-RU', { weekday: 'short' }),
          headerSub: d.toLocaleDateString(localeMap[language] || 'ru-RU', { day: 'numeric', month: 'short' }),
          color: singleFilteredDoctorId
            ? (allOrderedDoctors.find((doc) => doc.id === singleFilteredDoctorId)?.color || '#3B82F6')
            : '#3B82F6',
          doctorId: singleFilteredDoctorId || undefined,
          appts: appointments.filter((a) => isSameDay(aptDate(a), d) && isSlotSelectedDateFiltered(a)),
          onSlot: (time: string) => {
            if (singleFilteredDoctorId) {
              onSlotClick(singleFilteredDoctorId, time, 30, new Date(d));
            } else {
              onDateChange(new Date(d));
              setViewMode('day');
            }
          },
          isToday: isSameDay(d, new Date()),
          perApptColor: !singleFilteredDoctorId
        }));

  // Check if a specific time slot is within a doctor's blocked time
  const isSlotBlocked = (col: GridCol, time: string): boolean => {
    const [h, m] = time.split(':').map(Number);
    const slotMin = (h || 0) * 60 + (m || 0);

    return col.appts.some((apt) => {
      if (apt.status !== 'blocked') return false;
      const s = new Date(apt.start_time);
      const e = new Date(apt.end_time);
      const sMin = s.getHours() * 60 + s.getMinutes();
      const eMin = e.getHours() * 60 + e.getMinutes();
      return slotMin >= sMin && slotMin < eMin;
    });
  };

  // Ustun kengligi: noutbukda 12 tagacha shifokor ekranga sig'adi (gorizontal scroll yo'q),
  // 12 tadan ko'p bo'lsa — har biriga 128px beriladi va scroll paydo bo'ladi.
  const manyDocs = viewMode === 'day' && gridCols.length > 12;
  const colMinPx = viewMode === 'day' ? (manyDocs ? 128 : 0) : 120;
  const gridTemplateColumns = `repeat(${gridCols.length}, minmax(${colMinPx}px, 1fr))`;
  // 80px = chapdagi vaqt ustuni kengligi
  const gridMinWidthPx = colMinPx > 0 ? 80 + colMinPx * gridCols.length : undefined;

  // Dynamic daily/period appointments & financial stats
  const activeDayAppointments = useMemo(() => {
    if (viewMode === 'day') {
      return appointments.filter((a) => isSameDay(aptDate(a), currentDate));
    }
    if (viewMode === '3days' || viewMode === 'week') {
      return appointments.filter((a) => viewDates.some((d) => isSameDay(aptDate(a), d)));
    }
    // month
    return appointments.filter((a) => {
      const d = aptDate(a);
      return d.getFullYear() === currentDate.getFullYear() && d.getMonth() === currentDate.getMonth();
    });
  }, [appointments, viewMode, currentDate, viewDates]);

  const stats = useMemo(() => {
    const totalVisits = activeDayAppointments.length;
    const completedVisits = activeDayAppointments.filter((a) => a.status === 'completed').length;
    const inProgressVisits = activeDayAppointments.filter((a) => a.status === 'in_progress').length;
    const waitingVisits = activeDayAppointments.filter((a) =>
      ['confirmed', 'unconfirmed', 'reserved', 'arrived'].includes(a.status)
    ).length;

    const totalRevenuePaid = activeDayAppointments.reduce((sum, a) => sum + (Number(a.paid_amount) || 0), 0);
    const totalValue = activeDayAppointments.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
    const totalDebt = activeDayAppointments.reduce(
      (sum, a) => sum + Math.max(0, (Number(a.price) || 0) - (Number(a.paid_amount) || 0)),
      0
    );
    const debtCount = activeDayAppointments.filter(
      (a) => a.status === 'debt' || (Number(a.price) || 0) > (Number(a.paid_amount) || 0)
    ).length;

    return {
      totalVisits,
      completedVisits,
      inProgressVisits,
      waitingVisits,
      totalRevenuePaid,
      totalValue,
      totalDebt,
      debtCount
    };
  }, [activeDayAppointments]);


  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden select-none transition-colors">
      {/* 2.1. Taqvim Boshqaruvi (Filtrlar paneli) — z-20 ensures popovers float above sticky header & scrollable grid, below top Header */}
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-3 transition-colors relative z-20">
        {/* Date Navigator */}
        <div className="flex items-center space-x-2">
          <div className="flex items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 shadow-xs">
            <button
              onClick={handlePrevDay}
              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title={tr('calgrid.previous')}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={handleToday}
              className="px-3 py-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-100 transition cursor-pointer"
            >
              {t.today}
            </button>
            <button
              onClick={handleNextDay}
              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title={tr('calgrid.next')}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Interactive Date Trigger Button with Mini-Calendar Popover */}
          <div className="relative z-50" ref={datePickerRef}>
            <button
              type="button"
              onClick={() => setIsDatePickerOpen((prev) => !prev)}
              className={`flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-800 border rounded-xl shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700/60 transition cursor-pointer select-none ${
                isDatePickerOpen
                  ? 'border-blue-500 ring-2 ring-blue-500/20 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
              title={language === 'uz' ? 'Taqvimdan sanani tanlash' : language === 'en' ? 'Select date from calendar' : 'Выбрать дату из календаря'}
            >
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-xs font-bold capitalize">{dateString}</span>
              {isWindowLoading && (
                <span className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                  isDatePickerOpen ? 'rotate-180 text-blue-600 dark:text-blue-400' : ''
                }`}
              />
            </button>

            {/* Mini Calendar Modal / Popover */}
            {isDatePickerOpen && (
              <MiniCalendarPicker
                selectedDate={currentDate}
                onSelectDate={handleSelectPickerDate}
                onClose={() => setIsDatePickerOpen(false)}
                appointments={appointments}
                activeDateStrings={activeDateStrings}
                className="absolute top-full left-0 mt-2 z-50"
              />
            )}
          </div>
        </div>

        {/* View mode tabs (Kun / 3 Kun / Hafta / Oy) */}
        <div className="flex items-center bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300">
          <button
            onClick={() => setViewMode('day')}
            className={`px-3 py-1.5 rounded-lg transition ${
              viewMode === 'day'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-xs font-bold'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.dayView}
          </button>
          <button
            onClick={() => setViewMode('3days')}
            className={`px-3 py-1.5 rounded-lg transition ${
              viewMode === '3days'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-xs font-bold'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.threeDaysView}
          </button>
          <button
            onClick={() => setViewMode('week')}
            className={`px-3 py-1.5 rounded-lg transition ${
              viewMode === 'week'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-xs font-bold'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.weekView}
          </button>
          <button
            onClick={() => setViewMode('month')}
            className={`px-3 py-1.5 rounded-lg transition ${
              viewMode === 'month'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-xs font-bold'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.monthView}
          </button>
        </div>

        {/* Grouping mode: Xodimlar bo'yicha (dropdown filter) / Kreslolar bo'yicha */}
        <div className="relative flex items-center space-x-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold" ref={employeeFilterRef}>
          <button
            type="button"
            onClick={() => {
              if (groupMode !== 'employees') {
                setGroupMode('employees');
                setIsEmployeeFilterOpen(true);
              } else {
                setIsEmployeeFilterOpen((prev) => !prev);
              }
            }}
            className={`group flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition cursor-pointer ${
              groupMode === 'employees'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>{t.byEmployees}</span>
            {selectedDoctorIds !== null && (
              <span className="px-1.5 py-0.2 rounded-md bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-sky-300 text-[10px] font-mono font-bold">
                {selectedDoctorIds.length}/{allOrderedDoctors.length}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 opacity-70 group-hover:opacity-100 ${
                isEmployeeFilterOpen ? 'rotate-180 text-blue-600 dark:text-sky-400 opacity-100' : ''
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => {
              setGroupMode('chairs');
              setIsEmployeeFilterOpen(false);
            }}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition cursor-pointer ${
              groupMode === 'chairs'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Armchair className="w-3.5 h-3.5" />
            <span>{t.byChairs}</span>
          </button>

          {/* Employee Multi-Select Filter Dropdown (Image 4) */}
          {isEmployeeFilterOpen && (() => {
            const allChecked = selectedDoctorIds === null || selectedDoctorIds.length === allOrderedDoctors.length;
            const checkedSet = selectedDoctorIds === null ? null : new Set(selectedDoctorIds);
            return (
              <div className="absolute left-0 top-full mt-2 z-50 w-72 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/50">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {language === 'ru' ? 'Сотрудники' : language === 'en' ? 'Employees' : 'Xodimlar'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (allChecked) {
                        setSelectedDoctorIds([]);
                      } else {
                        setSelectedDoctorIds(null);
                      }
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {allChecked
                      ? (language === 'ru' ? 'Снять все' : language === 'en' ? 'Clear all' : 'Hammasini yechish')
                      : (language === 'ru' ? 'Выбрать все' : language === 'en' ? 'Select all' : 'Hammasini tanlash')}
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto py-1.5 px-1.5 space-y-0.5">
                  {allOrderedDoctors.map((doc) => {
                    const isChecked = checkedSet === null || checkedSet.has(doc.id);
                    const softDocColor = softenCalendarColor(doc.color || '#0EA5E9');
                    const count = appointments.filter((a) => {
                      if (a.status === 'cancelled' || a.status === 'blocked') return false;
                      if (a.doctor !== doc.id && (a as any).doctor_id !== doc.id) return false;
                      if (viewMode === 'day') return isSameDay(aptDate(a), currentDate);
                      if (viewMode === '3days' || viewMode === 'week') return viewDates.some((vd) => isSameDay(aptDate(a), vd));
                      const d = aptDate(a);
                      return d.getFullYear() === currentDate.getFullYear() && d.getMonth() === currentDate.getMonth();
                    }).length;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => {
                          const allIds = allOrderedDoctors.map((d) => d.id);
                          const current = selectedDoctorIds === null ? allIds : [...selectedDoctorIds];
                          const next = current.includes(doc.id)
                            ? current.filter((id) => id !== doc.id)
                            : [...current, doc.id];
                          if (next.length === allIds.length) {
                            setSelectedDoctorIds(null);
                          } else {
                            setSelectedDoctorIds(next);
                          }
                        }}
                        className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border transition shrink-0 ${
                              isChecked ? 'text-white border-transparent shadow-2xs' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                            }`}
                            style={isChecked ? { backgroundColor: softDocColor } : undefined}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {shortDocName(doc.full_name)}
                          </span>
                        </div>
                        {count > 0 && (
                          <span className="text-[11px] font-mono font-semibold text-slate-400 dark:text-slate-500 shrink-0">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Action icons: Fullscreen, Waiting List BookOpen (Filter and Print removed per request) */}
        <div className="flex items-center space-x-1.5">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-xl transition shadow-xs cursor-pointer"
            title={tr('calgrid.fullscreen')}
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          {onToggleWaiting && (
            <button
              type="button"
              onClick={onToggleWaiting}
              className={`relative p-2 border rounded-xl transition shadow-xs cursor-pointer ${
                isWaitingOpen
                  ? 'bg-blue-600 text-white border-blue-600 shadow-blue-500/25'
                  : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
              title={language === 'ru' ? 'Лист ожидания и онлайн записи' : language === 'en' ? 'Waiting list & Online bookings' : 'Kutish ro‘yxati va onlayn yozuvlar'}
            >
              <BookOpen className="w-4 h-4" />
              {waitingCount > 0 && (
                <span className={`absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-black flex items-center justify-center shadow-xs ${
                  isWaitingOpen ? 'bg-amber-400 text-slate-900' : 'bg-blue-600 text-white'
                }`}>
                  {waitingCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* 2.1.B. Real-time Daily Financial & Operational Statistics Bar —
          FAQAT moliyaviy ruxsatli rollarga. Administrator/kassa (reception) KO'RMAYDI. */}
      {canSeeFinance && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 px-3.5 py-2.5 bg-slate-100/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 transition-colors relative z-10">
        {/* 1. Received Payment (Kirim / Paid) */}
        <div className="bg-white dark:bg-[#1E293B] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">
              {tr('calstats.revenue')}
            </span>
            <div className="flex items-baseline space-x-1 mt-0.5">
              <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400">
                {stats.totalRevenuePaid.toLocaleString()}
              </span>
              <span className="text-[10px] font-bold text-slate-400">UZS</span>
            </div>
            <span className="text-[10px] font-semibold text-emerald-600/90 dark:text-emerald-400/90 block truncate mt-0.5">
              ✓ {stats.completedVisits} {tr('calstats.paidVisits')}
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 ml-2">
            <DollarSign className="w-4 h-4" />
          </div>
        </div>

        {/* 2. Outstanding Debt (Dolg / Qarz) */}
        <div className="bg-white dark:bg-[#1E293B] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">
              {tr('calstats.debt')}
            </span>
            <div className="flex items-baseline space-x-1 mt-0.5">
              <span className={`text-sm sm:text-base font-black ${stats.totalDebt > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>
                {stats.totalDebt.toLocaleString()}
              </span>
              <span className="text-[10px] font-bold text-slate-400">UZS</span>
            </div>
            <span className={`text-[10px] font-semibold block truncate mt-0.5 ${stats.debtCount > 0 ? 'text-rose-600/90 dark:text-rose-400/90 font-bold' : 'text-slate-400'}`}>
              {stats.debtCount > 0 ? `⚠️ ${stats.debtCount} ${tr('calstats.debtVisits')}` : tr('calstats.noDebt')}
            </span>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ml-2 ${stats.totalDebt > 0 ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' : 'bg-slate-200/60 dark:bg-slate-800 text-slate-500'}`}>
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>

        {/* 3. Total Services Value (Jami xizmatlar) */}
        <div className="bg-white dark:bg-[#1E293B] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">
              {tr('calstats.total')}
            </span>
            <div className="flex items-baseline space-x-1 mt-0.5">
              <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {stats.totalValue.toLocaleString()}
              </span>
              <span className="text-[10px] font-bold text-slate-400">UZS</span>
            </div>
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate mt-0.5">
              {tr('calstats.avg')}: {stats.totalVisits > 0 ? Math.round(stats.totalValue / stats.totalVisits).toLocaleString() : 0} UZS
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 ml-2">
            <CreditCard className="w-4 h-4" />
          </div>
        </div>

        {/* 4. Appointments Monitor (Qabullar soni) */}
        <div className="bg-white dark:bg-[#1E293B] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block truncate">
              {tr('calstats.visits')}
            </span>
            <div className="flex items-baseline space-x-1 mt-0.5">
              <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {stats.totalVisits}
              </span>
              <span className="text-[10px] font-bold text-slate-400">{tr('calstats.unitVisits')}</span>
            </div>
            <span className="text-[10px] font-semibold text-indigo-600 dark:text-sky-400 block truncate mt-0.5">
              {stats.completedVisits} {tr('calstats.completed')} • {stats.inProgressVisits} {tr('calstats.inProgress')}
            </span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 ml-2">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>
      )}

      {/* 2.2. Calendar body — month = month grid, otherwise a time grid */}
      {viewMode === 'month' ? (
        <div className="flex-1 overflow-auto p-3 bg-slate-50/30 dark:bg-slate-900/20 relative z-10">
          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const ref = new Date(2024, 0, 1 + i); // Mon..Sun
              return (
                <div key={i} className="text-center text-[11px] font-bold text-slate-400 uppercase py-1">
                  {ref.toLocaleDateString(localeMap[language] || 'ru-RU', { weekday: 'short' })}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell) => {
              const dayAppts = appointments
                .filter((a) => isSameDay(aptDate(a), cell) && isSlotSelectedDateFiltered(a))
                .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
              const inMonth = cell.getMonth() === currentDate.getMonth();
              const today = isSameDay(cell, new Date());
              return (
                <button
                  key={cell.toISOString()}
                  onClick={() => {
                    onDateChange(new Date(cell));
                    setViewMode('day');
                  }}
                  className={`min-h-[96px] text-left p-1.5 rounded-xl border transition hover:border-blue-400 hover:shadow-sm ${
                    inMonth ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/60 dark:bg-slate-900/40 opacity-60'
                  } ${today ? 'border-blue-500 ring-1 ring-blue-400' : 'border-slate-200 dark:border-slate-800'}`}
                >
                  <div className={`text-xs font-bold mb-1 ${today ? 'text-blue-600' : 'text-slate-600 dark:text-slate-300'}`}>
                    {cell.getDate()}
                  </div>
                  <div className="space-y-0.5">
                    {dayAppts.slice(0, 3).map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center gap-1 text-[10px] truncate rounded px-1 py-0.5"
                        style={{ backgroundColor: `${a.doctor_color || '#3B82F6'}22` }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: a.doctor_color || '#3B82F6' }} />
                        <span className="truncate text-slate-700 dark:text-slate-200">
                          {new Date(a.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} {a.patient_name}
                        </span>
                      </div>
                    ))}
                    {dayAppts.length > 3 && (
                      <div className="text-[10px] font-bold text-blue-600 dark:text-sky-400 px-1">
                        +{dayAppts.length - 3}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : isLoading && gridCols.length === 0 ? (
        <div className="flex-1 overflow-hidden relative z-10 flex flex-col bg-slate-50/30 dark:bg-slate-900/20">
          <div className="flex bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="w-20 flex-shrink-0 p-3 bg-slate-100/90 dark:bg-slate-800/90 border-r border-slate-200 dark:border-slate-700/80 flex items-center justify-center text-xs font-bold text-slate-400">
              <Clock className="w-4 h-4 mr-1" />
              <span>{t.time}</span>
            </div>
            <div className="flex-1 grid grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="px-2 py-2 min-h-[60px] border-r border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  <div className="w-2 h-12 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse shrink-0" />
                  <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                    <div className="h-2.5 w-14 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex-1 relative flex">
            <div className="w-20 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
              {['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'].map((tm) => (
                <div key={tm} className="h-16 border-b border-slate-200/70 dark:border-slate-800/70 flex items-start justify-center pt-1.5 text-[11px] font-mono font-semibold text-slate-400">
                  {tm}
                </div>
              ))}
            </div>
            <div className="flex-1 grid grid-cols-4 relative">
              {[0, 1, 2, 3].map((colIdx) => (
                <div key={colIdx} className="border-r border-slate-200/70 dark:border-slate-800/70 p-2 space-y-6">
                  <div className="h-16 rounded-xl bg-blue-100/50 dark:bg-slate-800/60 border border-blue-200/40 dark:border-slate-700/50 animate-pulse" style={{ marginTop: `${(colIdx % 2) * 28}px` }} />
                  <div className="h-20 rounded-xl bg-emerald-100/40 dark:bg-slate-800/50 border border-emerald-200/40 dark:border-slate-700/50 animate-pulse" />
                </div>
              ))}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="px-4 py-2 rounded-full bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <span className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <span>
                    {language === 'ru'
                      ? 'Загрузка расписания...'
                      : language === 'en'
                      ? 'Loading schedule...'
                      : 'Qabul jadvali yuklanmoqda...'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : gridCols.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/30 dark:bg-slate-900/20 space-y-3">
          <User className="w-10 h-10 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            {language === 'ru'
              ? 'Сотрудники не выбраны'
              : language === 'en'
              ? 'No employees selected'
              : 'Birorta ham xodim tanlanmagan'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDoctorIds(null)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              {language === 'ru' ? 'Выбрать всех' : language === 'en' ? 'Select all' : 'Hammasini tanlash'}
            </button>
            <button
              type="button"
              onClick={() => setIsEmployeeFilterOpen(true)}
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
            >
              {language === 'ru' ? 'Выбрать врача' : language === 'en' ? 'Choose doctor' : 'Shifokor tanlash'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-auto relative z-10 flex flex-col bg-slate-50/30 dark:bg-slate-900/20">
          {/* Sticky header (doctors/chairs for day, dates for 3-day/week) */}
          <div className="sticky top-0 z-30 flex bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-xs" style={{ minWidth: gridMinWidthPx }}>
            <div className="w-20 flex-shrink-0 p-3 bg-slate-100/90 dark:bg-slate-800/90 border-r border-slate-200 dark:border-slate-700/80 flex items-center justify-center text-xs font-bold text-slate-500 dark:text-slate-400">
              <Clock className="w-4 h-4 mr-1 text-slate-400 dark:text-slate-500" />
              <span>{t.time}</span>
            </div>
            <div className="flex-1 grid" style={{ gridTemplateColumns: gridTemplateColumns }}>
              {gridCols.map((col) => {
                const canDrag = reorderable && col.doctorId != null;
                const isDragTarget = canDrag && dragOverDocId === col.doctorId && dragDocId !== col.doctorId;
                return (
                <div
                  key={col.key}
                  draggable={canDrag}
                  onDragStart={canDrag ? () => setDragDocId(col.doctorId!) : undefined}
                  onDragOver={canDrag ? (e) => { e.preventDefault(); if (dragOverDocId !== col.doctorId) setDragOverDocId(col.doctorId!); } : undefined}
                  onDragLeave={canDrag ? () => setDragOverDocId((prev) => (prev === col.doctorId ? null : prev)) : undefined}
                  onDrop={canDrag ? () => handleReorderDrop(col.doctorId!) : undefined}
                  onDragEnd={canDrag ? () => { setDragDocId(null); setDragOverDocId(null); } : undefined}
                  title={canDrag ? tr('calgrid.dragReorder') : undefined}
                  className={`px-1.5 py-1.5 min-h-[60px] border-r border-slate-200 dark:border-slate-800 flex items-center transition ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''} ${
                    isDragTarget ? 'ring-2 ring-inset ring-blue-500 bg-blue-50 dark:bg-blue-950/40' : col.isToday ? 'bg-blue-50/70 dark:bg-blue-950/30' : 'bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/60'
                  } ${dragDocId === col.doctorId ? 'opacity-40' : ''}`}
                >
                  {viewMode === 'day' ? (
                    // Shifokor ustuni: chapda kattaroq rang + kattaroq rasm, yonida ism-familiya (... bilan), tagida kichikroq kreslo va filial
                    <div className="relative w-full flex items-center gap-2 py-1 px-1.5 overflow-hidden rounded-lg text-left">
                      <div className="relative shrink-0 flex items-center gap-1.5">
                        <span
                          className="w-2 h-12 rounded-full shrink-0"
                          style={{ backgroundColor: softenCalendarColor(col.color) }}
                        />
                        {col.avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={col.avatar}
                            alt={col.headerTop}
                            draggable={false}
                            className="w-12 h-12 rounded-full object-cover shadow-xs shrink-0"
                            style={{ boxShadow: `0 0 0 2px ${softenCalendarColor(col.color)}` }}
                          />
                        ) : (
                          <div
                            className="w-12 h-12 rounded-full flex items-center justify-center text-white font-black text-base shadow-xs shrink-0"
                            style={{ backgroundColor: softenCalendarColor(col.color) }}
                          >
                            {col.headerTop[0]}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col justify-center">
                        <p className="text-[11.5px] font-bold text-slate-800 dark:text-white truncate leading-tight" title={col.headerTop}>
                          {col.headerTop}
                        </p>
                        {(() => {
                          const showBranch = !currentBranchId && !!col.branchName;
                          const showBadge = !!col.badge;
                          if (!showBranch && !showBadge) return null;
                          return (
                            <div className="flex items-center gap-1 min-w-0 mt-0.5">
                              {showBadge && (
                                <span className="text-[8.5px] font-medium text-blue-600/80 dark:text-sky-400/80 truncate" title={col.badge}>
                                  {col.badge}
                                </span>
                              )}
                              {showBadge && showBranch && <span className="text-[8.5px] text-slate-300 dark:text-slate-600 shrink-0">·</span>}
                              {showBranch && (
                                <span className="text-[8.5px] font-medium text-slate-500 dark:text-slate-400 truncate" title={col.branchName}>
                                  {col.branchName}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ) : (
                    <div className="w-full text-center py-0.5">
                      <p className={`text-[11px] font-semibold uppercase ${col.isToday ? 'text-blue-600' : 'text-slate-400'}`}>{col.headerTop}</p>
                      <p className={`text-sm font-black ${col.isToday ? 'text-blue-600' : 'text-slate-800 dark:text-white'}`}>{col.headerSub}</p>
                      {singleFilteredDoctorId && (
                        <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {shortDocName(allOrderedDoctors.find((d) => d.id === singleFilteredDoctorId)?.full_name)}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>

          {/* Time labels + columns */}
          <div className="flex relative flex-1" style={{ minWidth: gridMinWidthPx }}>
            <div className="w-20 flex-shrink-0 bg-slate-50/80 dark:bg-slate-900/80 border-r border-slate-200 dark:border-slate-800 select-none relative">
              {isWithinRange && (
                <div
                  style={{ top: `${currentTopOffset - 9}px` }}
                  className="absolute left-1 right-1 z-[5] bg-rose-500/85 text-white text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md shadow-xs flex items-center justify-between pointer-events-none opacity-90 transition-opacity"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-white/90" />
                  <span>{currentTimeFormatted}</span>
                </div>
              )}
              {timeSlots.map((time) => (
                <div
                  key={time}
                  style={{ height: `${SLOT_HEIGHT}px` }}
                  className="flex items-start justify-center pt-1 border-b border-slate-200 dark:border-slate-800"
                >
                  <span className={`text-[11px] font-mono ${time.endsWith(':00') ? 'font-bold text-slate-700 dark:text-slate-200' : 'font-medium text-slate-500 dark:text-slate-300'}`}>
                    {time}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex-1 grid relative" style={{ gridTemplateColumns: gridTemplateColumns }}>
              {isWithinRange && (
                <div style={{ top: `${currentTopOffset}px` }} className="absolute left-0 right-0 z-[5] pointer-events-none flex items-center">
                  <div className="w-2 h-2 rounded-full bg-rose-400 -ml-1 ring-2 ring-white dark:ring-slate-900 shadow-xs" />
                  <div className="flex-1 h-[1.5px] bg-rose-400/70" />
                </div>
              )}

              {gridCols.map((col, colIdx) => {
                const { sorted: sortedAppts, layouts } = computeColumnCardLayouts(col.appts);
                const isLastCol = colIdx === gridCols.length - 1;
                return (
                <div key={col.key} className="border-r border-slate-200 dark:border-slate-800 relative min-h-full">
                  {timeSlots.map((time, timeIdx) => {
                    const blocked = isSlotBlocked(col, time);
                    const [slotH, slotM] = time.split(':').map(Number);
                    const slotStartMin = (slotH || 0) * 60 + (slotM || 0);
                    const slotEndMin = slotStartMin + 30;
                    const slotConcurrentCount = col.appts.filter((a) => {
                      if (a.status === 'cancelled' || a.status === 'no_show' || a.status === 'blocked') return false;
                      const s = new Date(a.start_time);
                      const e = new Date(a.end_time);
                      const aS = s.getHours() * 60 + s.getMinutes();
                      const aE = e.getHours() * 60 + e.getMinutes();
                      return aS < slotEndMin && aE > slotStartMin;
                    }).length;
                    const isSelectedInDrag = Boolean(
                      dragSelection &&
                      dragSelection.colKey === col.key &&
                      timeIdx >= Math.min(dragSelection.startIndex, dragSelection.endIndex) &&
                      timeIdx <= Math.max(dragSelection.startIndex, dragSelection.endIndex)
                    );

                    return (
                      <div
                        key={time}
                        style={{ height: `${SLOT_HEIGHT}px` }}
                        onMouseDown={(e) => {
                          if (e.button !== 0 || blocked || !col.doctorId) return;
                          e.preventDefault();
                          setIsMouseDownOnSlot(true);
                          setDragSelection({
                            colKey: col.key,
                            doctorId: col.doctorId,
                            startIndex: timeIdx,
                            endIndex: timeIdx
                          });
                          setSlotActionMenu(null);
                        }}
                        onMouseEnter={() => {
                          if (isMouseDownOnSlot && dragSelection && dragSelection.colKey === col.key) {
                            setDragSelection(prev => prev ? { ...prev, endIndex: timeIdx } : null);
                          }
                        }}
                        onClick={() => {
                          if (blocked) return;
                          if (!isMouseDownOnSlot && !dragSelection) {
                            col.onSlot(time);
                          }
                        }}
                        className={`border-b border-b-slate-200 dark:border-b-slate-800 transition-colors relative group flex items-center justify-center select-none ${
                          blocked
                            ? 'cursor-not-allowed bg-slate-100/50 dark:bg-slate-800/40'
                            : isSelectedInDrag
                            ? 'bg-sky-200/70 dark:bg-sky-900/60 border-y border-sky-400 dark:border-sky-500 cursor-pointer'
                            : 'hover:bg-blue-50/40 dark:hover:bg-blue-900/20 cursor-pointer'
                        }`}
                      >
                        {!blocked && !isSelectedInDrag && slotConcurrentCount === 0 && (
                          <span className="opacity-0 group-hover:opacity-100 transition text-[10px] text-blue-600 dark:text-sky-400 font-bold bg-white/95 dark:bg-slate-800 px-2 py-0.5 rounded-full shadow-xs border border-blue-200 dark:border-slate-700 flex items-center space-x-1 pointer-events-none">
                            <Plus className="w-3 h-3" />
                            <span>{t.bookSlot} {time}</span>
                          </span>
                        )}
                        {!blocked && !isSelectedInDrag && slotConcurrentCount >= 1 && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              col.onSlot(time);
                            }}
                            title={`${t.bookSlot} ${time}`}
                            className="absolute right-0.5 top-1 bottom-1 w-[20px] z-[16] opacity-0 group-hover:opacity-100 transition bg-indigo-50/95 hover:bg-indigo-100 dark:bg-indigo-950/80 dark:hover:bg-indigo-900 text-indigo-600 dark:text-sky-300 border border-indigo-200/80 dark:border-indigo-700/70 rounded-md flex items-center justify-center shadow-2xs cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isSelectedInDrag && (
                          <span className="text-[10px] text-sky-800 dark:text-sky-200 font-extrabold bg-sky-100/90 dark:bg-sky-950/90 px-2 py-0.5 rounded-full shadow-xs border border-sky-300 pointer-events-none">
                            {time}
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {/* "Kelmadi" (no_show) qabullar o'z kunida kalendarda KO'RINIB turadi (bemor kelmagani belgisi
                      sifatida — bugun yozilgan bemor ertaga ko'chirilsa, bugungi kunda "Kelmadi" cardi qoladi).
                      1 kun oldin ko'chirilgan qabul esa shunchaki yangi sanaga ko'chadi, eski sanada qolmaydi;
                      o'chirilgan qabul butunlay o'chadi. */}
                  {sortedAppts.map((apt) => {
                    const layout = layouts.get(apt.id);
                    const isOverlapping = (layout?.totalLanes ?? 1) > 1;
                    const isHovered = hoveredAptId === apt.id;
                    return (
                      <AppointmentCard
                        key={apt.id}
                        appointment={apt}
                        doctorColor={col.perApptColor ? (apt.doctor_color || '#0EA5E9') : col.color}
                        isOverlapping={isOverlapping}
                        overlapLane={layout?.lane ?? 0}
                        isHovered={isHovered}
                        onMouseEnter={() => setHoveredAptId(apt.id)}
                        onMouseLeave={() => setHoveredAptId((prev) => (prev === apt.id ? null : prev))}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          onSelectAppointment(apt, rect);
                        }}
                        style={getCardStyle(apt, layout, isHovered, isLastCol)}
                      />
                    );
                  })}
                </div>
                );
              })}
            </div>

            {/* Floating Popover on slot selection: "Записать пациента" / "Блокировать время" */}
            {slotActionMenu && (
              <div
                style={{ left: `${slotActionMenu.x}px`, top: `${slotActionMenu.y}px` }}
                className="fixed z-50 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-1.5 min-w-[220px] animate-in fade-in zoom-in-95 duration-100 select-none"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-700/60 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {slotActionMenu.startTime} - {slotActionMenu.endTime}
                  </span>
                  <span className="text-[10px] bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded font-sans font-semibold">
                    {slotActionMenu.durationMinutes >= 60 ? `${slotActionMenu.durationMinutes / 60}ч.` : `${slotActionMenu.durationMinutes}м.`}
                  </span>
                </div>
                <div className="pt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSlotClick(slotActionMenu.doctorId, slotActionMenu.startTime, slotActionMenu.durationMinutes);
                      setSlotActionMenu(null);
                      setDragSelection(null);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-sky-400 flex items-center space-x-2 transition cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-blue-500" />
                    <span>{language === 'ru' ? 'Записать пациента' : language === 'uz' ? 'Qabulga yozish' : 'Book appointment'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (onBlockTimeClick) {
                        onBlockTimeClick(
                          slotActionMenu.doctorId,
                          slotActionMenu.startTime,
                          slotActionMenu.endTime,
                          slotActionMenu.durationMinutes
                        );
                      }
                      setSlotActionMenu(null);
                      setDragSelection(null);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700/60 flex items-center space-x-2 transition cursor-pointer"
                  >
                    <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>{language === 'ru' ? 'Блокировать время' : language === 'uz' ? 'Vaqtni bloklash' : 'Block time'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
