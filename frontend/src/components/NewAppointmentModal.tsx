'use client';

import React, { useState, useEffect, useMemo, useRef, useDeferredValue } from 'react';
import { Employee, Patient, Appointment } from '../lib/types';
import { clinicApi } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { buildPatientMatcher } from '../lib/patientSearch';
import NaryadModal, { NaryadCartItem } from './NaryadModal';
import PhoneInput from './PhoneInput';
import MiniCalendarPicker from './MiniCalendarPicker';
import { checkDoctorOverlapLimit, MAX_CONCURRENT_APPOINTMENTS } from '../lib/appointmentOverlap';
import {
  X,
  User,
  Plus,
  Calendar,
  Clock,
  BellOff,
  Bell,
  FileText,
  ChevronDown,
  Check,
  Building2,
  Globe,
  Pencil,
  AlertTriangle
} from 'lucide-react';

interface NewAppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (appointmentData: Partial<Appointment> & { _markOldAsNoShow?: boolean; _extraDoctorIds?: number[] }) => void;
  employees: Employee[];
  patients: Patient[];
  appointments?: Appointment[];
  defaultDoctorId?: number;
  defaultTime?: string;
  defaultDurationMinutes?: number;
  selectedDate?: string;
  presetPatient?: Patient | null;
  presetPatientName?: string;
  presetPatientPhone?: string;
  presetNote?: string;
  appointmentToEdit?: Appointment | null;
  branchId?: number;
  branchName?: string;
}

const buildDurationOptions = () => {
  const opts: { minutes: number; labelUz: string; labelRu: string; labelEn: string }[] = [];
  for (let mins = 15; mins <= 360; mins += 15) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) {
      opts.push({ minutes: mins, labelUz: `${m} daqiqa`, labelRu: `${m} мин.`, labelEn: `${m} min` });
    } else if (m === 0) {
      opts.push({
        minutes: mins,
        labelUz: `${h} soat`,
        labelRu: `${h}ч.`,
        labelEn: h === 1 ? '1 hr' : `${h} hrs`
      });
    } else if (m === 30) {
      opts.push({
        minutes: mins,
        labelUz: `${h}.5 soat`,
        labelRu: `${h}.5ч.`,
        labelEn: `${h}.5 hrs`
      });
    } else {
      opts.push({
        minutes: mins,
        labelUz: `${h} soat ${m} daq.`,
        labelRu: `${h}ч. ${m}м.`,
        labelEn: `${h} hr ${m}m`
      });
    }
  }
  return opts;
};

const DURATION_OPTIONS = buildDurationOptions();

const getLocalDateStr = (d: Date = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseLocalDateStr = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date();
};

const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const RU_MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const RU_WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const formatDisplayDate = (dateStr: string, lang: 'uz' | 'ru' | 'en') => {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  const w = dt.getDay();
  if (lang === 'uz') return `${d}-${UZ_MONTHS[m - 1]}, ${UZ_WEEKDAYS[w]}`;
  if (lang === 'ru') return `${d} ${RU_MONTHS[m - 1]}, ${RU_WEEKDAYS[w]}`;
  return `${EN_MONTHS[m - 1]} ${d}, ${EN_WEEKDAYS[w]}`;
};

export default function NewAppointmentModal({
  isOpen,
  onClose,
  onSave,
  employees,
  patients,
  appointments = [],
  defaultDoctorId,
  defaultTime = '09:30',
  defaultDurationMinutes,
  selectedDate,
  presetPatient,
  presetPatientName,
  presetPatientPhone,
  presetNote,
  appointmentToEdit,
  branchId,
  branchName
}: NewAppointmentModalProps) {
  const { language, tk, tr } = useI18n();

  // Patient search & selection
  const [searchPatientText, setSearchPatientText] = useState('');
  const deferredSearchText = useDeferredValue(searchPatientText);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // Inline new patient fields
  const [inlinePhone, setInlinePhone] = useState('+998 ');
  const [inlineGender, setInlineGender] = useState<'Мужчина' | 'Женщина'>('Мужчина');

  // Appointment details
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(defaultDoctorId || employees[0]?.id || 1);
  const [extraDoctorIds, setExtraDoctorIds] = useState<number[]>([]);
  const [showMultiDoctors, setShowMultiDoctors] = useState(false);
  const [serviceName, setServiceName] = useState('');
  const [servicePrice, setServicePrice] = useState<number>(0);
  const [appointmentDate, setAppointmentDate] = useState<string>(selectedDate || getLocalDateStr());
  const [initialDate, setInitialDate] = useState<string>(selectedDate || getLocalDateStr());
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [rescheduleReason, setRescheduleReason] = useState(true);
  const [startTime, setStartTime] = useState(defaultTime);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [durationStep, setDurationStep] = useState<15 | 30>(30);
  const [workplace, setWorkplace] = useState('Кресло 1');
  const [dontNotify, setDontNotify] = useState(false);
  const [treatmentNote, setTreatmentNote] = useState('');
  const [serviceLang, setServiceLang] = useState<'uz' | 'ru' | 'en'>('uz');

  // Dropdown popovers
  const [isTimeDropdownOpen, setIsTimeDropdownOpen] = useState(false);
  const [isDurationDropdownOpen, setIsDurationDropdownOpen] = useState(false);

  // Optional services (naryad)
  const [showServiceNaryad, setShowServiceNaryad] = useState(false);
  const [addedServices, setAddedServices] = useState<NaryadCartItem[]>([]);

  // Refs for click outside, focus, and auto-scrolling
  const patientInputRef = useRef<HTMLInputElement>(null);
  const datePickerRef = useRef<HTMLDivElement>(null);
  const timeDropdownRef = useRef<HTMLDivElement>(null);
  const durationDropdownRef = useRef<HTMLDivElement>(null);
  const activeTimeSlotRef = useRef<HTMLDivElement>(null);
  const activeDurationRef = useRef<HTMLDivElement>(null);

  // Update default doctor and time when props change
  useEffect(() => {
    if (defaultDoctorId) setSelectedDoctorId(defaultDoctorId);
    if (defaultTime) setStartTime(defaultTime);
  }, [defaultDoctorId, defaultTime]);

  useEffect(() => {
    if (!isOpen) return;

    setIsDatePickerOpen(false);
    setRescheduleReason(true);

    if (appointmentToEdit) {
      const editDate = appointmentToEdit.start_time ? appointmentToEdit.start_time.split('T')[0] : (selectedDate || getLocalDateStr());
      setAppointmentDate(editDate);
      setInitialDate(editDate);
      setSearchPatientText(appointmentToEdit.patient_name || '');
      const pat = patients.find((p) => p.id === appointmentToEdit.patient);
      setSelectedPatient(pat || null);
      setServiceLang(appointmentToEdit.patient_service_lang || pat?.service_lang || 'uz');
      setInlinePhone(appointmentToEdit.patient_phone || '+998 ');
      setInlineGender('Мужчина');
      setSelectedDoctorId(appointmentToEdit.doctor || employees[0]?.id || 1);
      setServiceName(appointmentToEdit.procedure || '');
      setServicePrice(appointmentToEdit.price || 0);

      try {
        const d = new Date(appointmentToEdit.start_time);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        setStartTime(`${hh}:${mm}`);

        const durMin = Math.max(
          15,
          Math.round((new Date(appointmentToEdit.end_time).getTime() - d.getTime()) / 60000)
        );
        // Find closest matching duration
        const match = DURATION_OPTIONS.reduce((prev, curr) =>
          Math.abs(curr.minutes - durMin) < Math.abs(prev.minutes - durMin) ? curr : prev
        );
        const resolvedMin = match ? match.minutes : 60;
        setDurationMinutes(resolvedMin);
        setDurationStep(resolvedMin % 30 !== 0 ? 15 : 30);
      } catch {
        setStartTime(defaultTime || '09:30');
        setDurationMinutes(60);
        setDurationStep(30);
      }

      setWorkplace(appointmentToEdit.chair_name || '');
      setDontNotify(!appointmentToEdit.sms_sent);
      setTreatmentNote(appointmentToEdit.treatment_notes || '');
      setAddedServices([]);
      setShowServiceNaryad(false);
      return;
    }

    const initDate = selectedDate || getLocalDateStr();
    setAppointmentDate(initDate);
    setInitialDate(initDate);
    setSearchPatientText(presetPatient ? presetPatient.full_name : (presetPatientName || ''));
    setSelectedPatient(presetPatient || null);
    setServiceLang(presetPatient?.service_lang || 'uz');
    setInlinePhone(presetPatient ? '+998 ' : (presetPatientPhone || '+998 '));
    setInlineGender('Мужчина');
    setSelectedDoctorId(defaultDoctorId || employees[0]?.id || 1);
    setExtraDoctorIds([]);
    setShowMultiDoctors(false);
    setServiceName('');
    setServicePrice(0);
    const initDur = defaultDurationMinutes || 60;
    setStartTime(defaultTime || '09:30');
    setDurationMinutes(initDur);
    setDurationStep(initDur % 30 !== 0 ? 15 : 30);
    setWorkplace('');
    setDontNotify(false);
    setTreatmentNote(presetNote || '');
    setAddedServices([]);
    setShowServiceNaryad(false);

    if (!presetPatient) {
      const timer = setTimeout(() => {
        patientInputRef.current?.focus();
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [isOpen, appointmentToEdit, selectedDate, defaultDurationMinutes]);

  // Close date picker or modal on Escape key
  useEffect(() => {
    if (!isOpen || showServiceNaryad) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDatePickerOpen) {
          setIsDatePickerOpen(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showServiceNaryad, isDatePickerOpen, onClose]);

  // Click outside listener for custom dropdowns & mini calendar
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (datePickerRef.current && !datePickerRef.current.contains(event.target as Node)) {
        setIsDatePickerOpen(false);
      }
      if (timeDropdownRef.current && !timeDropdownRef.current.contains(event.target as Node)) {
        setIsTimeDropdownOpen(false);
      }
      if (durationDropdownRef.current && !durationDropdownRef.current.contains(event.target as Node)) {
        setIsDurationDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-scroll time & duration picker dropdowns when opened
  useEffect(() => {
    if (isTimeDropdownOpen && activeTimeSlotRef.current) {
      setTimeout(() => {
        activeTimeSlotRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 50);
    }
  }, [isTimeDropdownOpen]);

  useEffect(() => {
    if (isDurationDropdownOpen && activeDurationRef.current) {
      setTimeout(() => {
        activeDurationRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 40);
    }
  }, [isDurationDropdownOpen]);

  // Autocomplete search results from patients list using flexible multi-token matching (deferred & sliced to avoid UI lag)
  const searchResults = useMemo(() => {
    if (!isOpen || !deferredSearchText.trim() || selectedPatient) return [];
    const matcher = buildPatientMatcher(deferredSearchText);
    const results: Patient[] = [];
    for (let i = 0; i < patients.length; i++) {
      if (matcher(patients[i])) {
        results.push(patients[i]);
        if (results.length >= 20) break;
      }
    }
    return results;
  }, [isOpen, deferredSearchText, patients, selectedPatient]);

  // Selected date formatted cleanly for uz/ru/en
  const baseDateStr = appointmentDate || selectedDate || getLocalDateStr();
  const dateFormatted = formatDisplayDate(baseDateStr, language);
  const isRescheduled = Boolean(appointmentToEdit && appointmentDate !== initialDate);

  // Calculate end time based on durationMinutes
  const calculateEndTime = () => {
    const [h, m] = (startTime || '09:30').split(':').map(Number);
    const validH = isNaN(h) ? 9 : h;
    const validM = isNaN(m) ? 0 : m;
    const totalMinutes = validH * 60 + validM + (durationMinutes || 60);
    const endH = Math.floor(totalMinutes / 60) % 24;
    const endM = totalMinutes % 60;
    return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
  };

  // Helper: Short patient name "Лолахон Баҳодирова" -> "Лолахон Б."
  const formatShortName = (full?: string) => {
    if (!full) return 'Бемор';
    const parts = full.replace(/^(Dr\.?\s*)/i, '').trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return parts[0] || 'Бемор';
    return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
  };

  // Calculate free, partial (1/2), and full (2/2 or blocked) time slots for selected doctor on the date
  const { freeSlots, occupiedSlots } = useMemo(() => {
    if (!isOpen) return { freeSlots: [], occupiedSlots: [] };
    const docAppts = appointments.filter((a) => {
      if (a.status === 'cancelled' || a.status === 'no_show') return false;
      if (appointmentToEdit && a.id === appointmentToEdit.id) return false;
      if (a.doctor !== selectedDoctorId) return false;
      const aDate = a.start_time ? a.start_time.split('T')[0] : '';
      return aDate === baseDateStr;
    });

    const parsedAppts = docAppts.map((a) => {
      const s = new Date(a.start_time);
      const e = new Date(a.end_time);
      return {
        startMin: s.getHours() * 60 + s.getMinutes(),
        endMin: e.getHours() * 60 + e.getMinutes(),
        isBlocked: a.status === 'blocked',
        patientName: formatShortName(a.patient_name)
      };
    });

    // Slots from 08:00 to 21:00 every 15 minutes
    const slots: {
      time: string;
      minutes: number;
      count: number;
      isFull: boolean;
      isBlocked: boolean;
      patientNames: string[];
      isLast?: boolean;
    }[] = [];
    for (let h = 8; h <= 21; h++) {
      for (const m of [0, 15, 30, 45]) {
        if (h === 21 && m > 0) break;
        const totalM = h * 60 + m;
        const timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        const matches = parsedAppts.filter((a) => totalM >= a.startMin && totalM < a.endMin);
        const isBlocked = matches.some((a) => a.isBlocked);
        const count = matches.length;
        slots.push({
          time: timeStr,
          minutes: totalM,
          count,
          isBlocked,
          isFull: isBlocked || count >= MAX_CONCURRENT_APPOINTMENTS,
          patientNames: matches.map((mItem) => mItem.patientName)
        });
      }
    }

    // Mark free slots that are "последнее" (oxirgisi — immediately before a full slot)
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i].isFull) {
        const next = slots[i + 1];
        if (next && next.isFull) {
          slots[i].isLast = true;
        }
      }
    }

    return {
      freeSlots: slots.filter((s) => !s.isFull),
      occupiedSlots: slots.filter((s) => s.isFull)
    };
  }, [isOpen, appointments, selectedDoctorId, baseDateStr, appointmentToEdit]);

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setIsSubmitting(false);
  }, [isOpen]);

  // Live check for max 2 overlapping appointments on the selected doctor/date/time/duration
  const overlapCheck = useMemo(() => {
    if (!isOpen) return { allowed: true, maxConcurrent: 0, hasBlocked: false, conflicts: [] };
    const startMs = new Date(`${baseDateStr}T${startTime}:00`).getTime();
    const endMs = startMs + (durationMinutes || 60) * 60000;
    return checkDoctorOverlapLimit(
      appointments,
      selectedDoctorId,
      startMs,
      endMs,
      appointmentToEdit?.id ?? null
    );
  }, [isOpen, appointments, selectedDoctorId, baseDateStr, startTime, durationMinutes, appointmentToEdit]);

  // Prevent the same patient from being double-booked with the SAME doctor at overlapping time,
  // while allowing 1 patient to book multiple DIFFERENT doctors concurrently at the same time.
  const { patientOverlap, otherDoctorConflicts } = useMemo(() => {
    if (!isOpen) return { patientOverlap: false, otherDoctorConflicts: [] as Appointment[] };
    const pid = selectedPatient?.id || appointmentToEdit?.patient || null;
    const typedName = (selectedPatient ? selectedPatient.full_name : searchPatientText).trim().toLowerCase();
    if (!pid && !typedName) return { patientOverlap: false, otherDoctorConflicts: [] as Appointment[] };
    const startMs = new Date(`${baseDateStr}T${startTime}:00`).getTime();
    const endMs = startMs + (durationMinutes || 60) * 60000;
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return { patientOverlap: false, otherDoctorConflicts: [] as Appointment[] };
    }
    const targetDoctorIds = new Set<number>([selectedDoctorId, ...extraDoctorIds]);
    const overlapping = appointments.filter((a) => {
      if (appointmentToEdit && a.id === appointmentToEdit.id) return false;
      if (a.status === 'cancelled' || a.status === 'no_show' || a.status === 'blocked') return false;
      const aStart = new Date(a.start_time).getTime();
      const aEnd = new Date(a.end_time).getTime();
      if (!(aStart < endMs && aEnd > startMs)) return false;
      if (pid && a.patient === pid) return true;
      if (!pid && typedName && (a.patient_name || '').trim().toLowerCase() === typedName) return true;
      return false;
    });
    const sameDoc = overlapping.some((a) => targetDoctorIds.has(a.doctor));
    const otherDocs = overlapping.filter((a) => !targetDoctorIds.has(a.doctor));
    return { patientOverlap: sameDoc, otherDoctorConflicts: otherDocs };
  }, [isOpen, appointments, selectedPatient, searchPatientText, appointmentToEdit, baseDateStr, startTime, durationMinutes, selectedDoctorId, extraDoctorIds]);

  const handleSelectPatient = (patient: Patient) => {
    setSelectedPatient(patient);
    setSearchPatientText(patient.full_name);
    if (patient.service_lang) {
      setServiceLang(patient.service_lang);
    }
  };

  const handleClearPatient = () => {
    setSelectedPatient(null);
    setSearchPatientText('');
  };

  const currentDurationObj =
    DURATION_OPTIONS.find((d) => d.minutes === durationMinutes) ||
    DURATION_OPTIONS.find((d) => d.minutes === 60) ||
    DURATION_OPTIONS[0];

  const currentDurationLabel =
    language === 'ru'
      ? currentDurationObj.labelRu
      : language === 'uz'
      ? currentDurationObj.labelUz
      : currentDurationObj.labelEn;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overlapCheck.allowed || patientOverlap || isSubmitting) return;
    setIsSubmitting(true);

    const patientName = selectedPatient ? selectedPatient.full_name : searchPatientText.trim();
    if (!patientName) return;

    const rawPhone = selectedPatient ? selectedPatient.phone : inlinePhone;
    const patientPhone = rawPhone && rawPhone.trim() !== '+998' && rawPhone.trim() !== '+998 '
      ? rawPhone.trim()
      : '';

    const doctor = employees.find((emp) => emp.id === selectedDoctorId);
    const endTimeStr = calculateEndTime();

    const startISO = `${baseDateStr}T${startTime}:00`;
    const endISO = `${baseDateStr}T${endTimeStr}:00`;

    const servicesTotal = addedServices.reduce((s, it) => s + it.price * it.quantity, 0);
    const plannedName = addedServices.length
      ? addedServices.map((s) => s.name).join(', ')
      : serviceName.trim();
    const finalPrice = addedServices.length ? servicesTotal : servicePrice;

    // Preserve existing patient ID if editing, or selected patient ID
    const patientId = selectedPatient ? selectedPatient.id : (appointmentToEdit?.patient || undefined);

    if (patientId && addedServices.length > 0) {
      const draftItems = addedServices.map((s, idx) => ({
        id: `apt-srv-${Date.now()}-${idx}`,
        name: s.name,
        price: s.price,
        quantity: s.quantity,
        doctor: doctor?.full_name || ''
      }));
      clinicApi.saveCheckoutDraft(patientId, draftItems);
      const patientItems = addedServices.map((s, idx) => ({
        id: Date.now() + idx,
        title: s.name,
        name: s.name,
        unitPrice: s.price,
        doctor_id: doctor?.id,
        percent: s.percent,
        doctor_share: Math.round(s.price * s.quantity * (s.percent ?? 0)) / 100,
        clinic_share: Math.round(s.price * s.quantity * (100 - (s.percent ?? 0))) / 100,
        created_at: new Date().toISOString(),
        teeth: s.teeth || [],
        doctor: doctor?.full_name || '',
        date: 'Bugun',
        price: s.price * s.quantity,
        isDebt: false,
        quantity: s.quantity
      }));
      clinicApi.savePatientNaryads(patientId, [...patientItems, ...clinicApi.getPatientNaryads(patientId)]);
    }

    // Treatment notes: if empty, DO NOT force 'Konsultatsiya'! Save empty or planned service
    let finalNote = treatmentNote.trim();
    if (isRescheduled && rescheduleReason) {
      const rescheduleTag =
        language === 'ru'
          ? `Пациент не пришёл, дата перенесена (${initialDate} → ${baseDateStr})`
          : language === 'en'
          ? `Patient did not attend, rescheduled (${initialDate} → ${baseDateStr})`
          : `Bemor kelmadi, keladigan kuni o'zgartirildi (${initialDate} → ${baseDateStr})`;
      if (!finalNote.includes(rescheduleTag)) {
        finalNote = finalNote ? `${finalNote} • ${rescheduleTag}` : rescheduleTag;
      }
    }
    const combinedNotes = finalNote
      ? (plannedName ? `${plannedName} • ${finalNote}` : finalNote)
      : (plannedName || '');

    const nextStatus = appointmentToEdit
      ? (isRescheduled && (appointmentToEdit.status === 'no_show' || appointmentToEdit.status === 'late')
          ? 'unconfirmed'
          : appointmentToEdit.status)
      : 'unconfirmed';

    const isSameDayOrPastReschedule = Boolean(
      appointmentToEdit && isRescheduled && initialDate <= getLocalDateStr() && rescheduleReason
    );

    onSave({
      ...(appointmentToEdit ? { id: appointmentToEdit.id } : {}),
      ...(isSameDayOrPastReschedule ? { _markOldAsNoShow: true } : {}),
      ...(!appointmentToEdit && extraDoctorIds.length > 0 ? { _extraDoctorIds: extraDoctorIds } : {}),
      patient: patientId,
      patient_name: patientName,
      patient_phone: patientPhone,
      patient_service_lang: serviceLang,
      doctor: selectedDoctorId,
      doctor_name: doctor?.full_name || '',
      doctor_color: doctor?.color || '#0EA5E9',
      branch: branchId || doctor?.branch || appointmentToEdit?.branch || undefined,
      branch_name: branchName || doctor?.branch_name || appointmentToEdit?.branch_name || undefined,
      start_time: startISO,
      end_time: endISO,
      treatment_notes: combinedNotes,
      procedure: plannedName || '',
      sms_sent: !dontNotify,
      status: nextStatus,
      color_code: doctor?.color || '#F59E0B',
      price: finalPrice,
      paid_amount: appointmentToEdit ? appointmentToEdit.paid_amount : 0,
      chair_name: workplace
    });

    if (patientId) {
      clinicApi.updatePatientLang(patientId, serviceLang);
    }
  };

  const doctors = employees.filter(
    (e) =>
      e.role === 'doctor' ||
      ((e.role === 'deputy_director' || e.role === 'director') &&
        (Boolean(e.chair && e.chair.trim()) ||
          Boolean(e.specialty) ||
          (Array.isArray(e.schedule_details) &&
            e.schedule_details.some((s) => (s.enabled ?? s.is_workday) && s.intervals && s.intervals.length > 0))))
  );

  if (!isOpen) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-150"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-slate-900 rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 my-auto text-slate-900 dark:text-white"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold">
                {appointmentToEdit ? tr('newapptx.editAppointment') : tk('new_appointment')}
              </h2>
              {branchName && (
                <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-blue-800">
                  <Building2 className="w-3.5 h-3.5" />
                  {branchName}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {/* Patient */}
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 mb-2">
                <User className="w-4 h-4" />
                {tk('patient')}
              </label>
              <div className="relative">
                <input
                  ref={patientInputRef}
                  type="text"
                  required
                  value={searchPatientText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchPatientText(val);
                    if (selectedPatient) setSelectedPatient(null);

                    // If user types/pastes a phone number inside the name field, auto-populate inlinePhone
                    const digits = val.replace(/\D/g, '');
                    if (digits.length >= 7 && (!inlinePhone || inlinePhone === '+998 ')) {
                      setInlinePhone(digits.startsWith('998') ? `+${digits}` : `+998 ${digits.slice(-9)}`);
                    }
                  }}
                  placeholder={tk('name_or_phone')}
                  className="w-full text-sm p-3.5 bg-white dark:bg-slate-800 border-2 border-blue-400 focus:border-blue-600 rounded-xl outline-none focus:ring-4 focus:ring-blue-500/10 text-slate-900 dark:text-white transition"
                />
                {searchPatientText && (
                  <button
                    type="button"
                    onClick={handleClearPatient}
                    className="absolute right-3.5 top-4 text-slate-400 hover:text-slate-600 text-sm font-bold"
                  >
                    ✕
                  </button>
                )}

                {/* Dropdown search results with patient name and phone together */}
                {searchResults.length > 0 && !selectedPatient && (
                  <div className="absolute left-0 right-0 top-16 z-30 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-60 overflow-y-auto p-1.5 space-y-1">
                    {searchResults.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => handleSelectPatient(p)}
                        className="p-2.5 rounded-lg hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer flex items-center justify-between text-xs transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 font-bold flex items-center justify-center text-[10px] shrink-0">
                            {p.full_name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate">{p.full_name}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{p.phone}</p>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 shrink-0 ml-2">
                          {tk('select')}
                        </span>
                      </div>
                    ))}
                    {/* Add as new patient option */}
                    <div
                      onClick={() => {
                        setSelectedPatient(null);
                      }}
                      className="p-2.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-slate-700/80 cursor-pointer flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-bold border-t border-slate-100 dark:border-slate-700 transition"
                    >
                      <Plus className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">
                        + {language === 'ru' ? 'Записать нового пациента' : 'Yangi bemor sifatida yozish'}: "{searchPatientText.trim()}"
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Selected existing patient badge (shows name and phone together) */}
              {selectedPatient && (
                <div className="mt-2.5 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center justify-between text-xs animate-in fade-in">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                    <span className="font-bold text-blue-900 dark:text-blue-200 truncate">{selectedPatient.full_name}</span>
                    <span className="text-slate-600 dark:text-slate-300 font-mono shrink-0">({selectedPatient.phone})</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tk('k_27')}: {selectedPatient.balance.toLocaleString()} UZS
                    </span>
                    <button
                      type="button"
                      onClick={handleClearPatient}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-white dark:hover:bg-slate-800 transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* If no existing patient is selected and user typed a name, show new patient phone fields */}
              {!selectedPatient && searchPatientText.trim().length > 0 && (
                <div className="mt-2.5 p-3.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2.5 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs font-bold text-blue-600 dark:text-sky-400">
                    <span className="flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5" />
                      {language === 'ru' ? 'Новый пациент (будет создан с этим номером)' : 'Yangi bemor (ushbu raqam bilan yaratiladi)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        {language === 'ru' ? 'Телефон пациента' : 'Bemor telefoni'}
                      </label>
                      <PhoneInput
                        value={inlinePhone}
                        onChange={setInlinePhone}
                        className="text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        {language === 'ru' ? 'Пол' : 'Jinsi'}
                      </label>
                      <select
                        value={inlineGender}
                        onChange={(e) => setInlineGender(e.target.value as 'Мужчина' | 'Женщина')}
                        className="w-full text-xs p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white"
                      >
                        <option value="Мужчина">{tr('newappt.male')}</option>
                        <option value="Женщина">{tr('newappt.female')}</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Date + time bar (clickable to open Image-3 calendar picker immediately) */}
            <div className="relative space-y-2" ref={datePickerRef}>
              <button
                type="button"
                onClick={() => setIsDatePickerOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-2 p-3.5 border rounded-xl text-sm transition cursor-pointer ${
                  isDatePickerOpen || isRescheduled
                    ? 'border-blue-400 bg-blue-50/50 dark:bg-blue-950/30 dark:border-blue-700'
                    : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-slate-600 hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Calendar className={`w-4 h-4 ${isDatePickerOpen || isRescheduled ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`} />
                  <span className="font-medium">{dateFormatted}</span>
                  <span className="text-slate-400">—</span>
                  <span className="font-mono font-semibold">{startTime}</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-sky-400">
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{language === 'ru' ? 'Изменить дату' : language === 'en' ? 'Change date' : "Kunni o'zgartirish"}</span>
                </span>
              </button>

              {isDatePickerOpen && (
                <MiniCalendarPicker
                  selectedDate={parseLocalDateStr(baseDateStr)}
                  onSelectDate={(d) => {
                    setAppointmentDate(getLocalDateStr(d));
                    setIsDatePickerOpen(false);
                  }}
                  onClose={() => setIsDatePickerOpen(false)}
                  appointments={appointments}
                  className="absolute left-0 top-full mt-2 z-50"
                />
              )}

              {isRescheduled && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-amber-800 dark:text-amber-200">
                    {language === 'ru'
                      ? `Дата перенесена: ${formatDisplayDate(initialDate, language)} → ${dateFormatted}`
                      : language === 'en'
                      ? `Rescheduled: ${formatDisplayDate(initialDate, language)} → ${dateFormatted}`
                      : `Keladigan kun o'zgartirildi: ${formatDisplayDate(initialDate, language)} → ${dateFormatted}`}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-amber-900 dark:text-amber-100 font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rescheduleReason}
                      onChange={(e) => setRescheduleReason(e.target.checked)}
                      className="rounded border-amber-400 text-blue-600 focus:ring-blue-500"
                    />
                    <span>
                      {language === 'ru'
                        ? 'Записать «пациент не пришёл»'
                        : language === 'en'
                        ? 'Note "did not attend"'
                        : '«Bemor kelmadi» deb saqlash'}
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Doctor / Start / Duration */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Doctor */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  {tk('doctor')}
                </label>
                <select
                  value={selectedDoctorId}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setSelectedDoctorId(nextId);
                    setExtraDoctorIds((prev) => prev.filter((id) => id !== nextId));
                    setAddedServices([]);
                  }}
                  className="w-full text-sm p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-blue-500 text-slate-900 dark:text-white"
                >
                  {doctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.full_name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Start Time (Picture 4 dropdown picker) */}
              <div className="relative" ref={timeDropdownRef}>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  {tk('start')}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIsTimeDropdownOpen(!isTimeDropdownOpen);
                    setIsDurationDropdownOpen(false);
                  }}
                  className="w-full text-sm p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-blue-500 font-mono text-slate-900 dark:text-white flex items-center justify-between shadow-2xs hover:border-blue-400 transition"
                >
                  <span className="font-bold text-sm">{startTime}</span>
                  <Clock className="w-4 h-4 text-slate-400" />
                </button>

                {/* Time Picker Dropdown matching Picture 4 */}
                {isTimeDropdownOpen && (
                  <div className="absolute left-0 top-full mt-1.5 z-40 w-64 sm:w-72 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                    <div className="p-2 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">
                        {language === 'ru' ? 'Выберите время' : 'Vaqtni tanlang'}
                      </span>
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="text-xs p-1 rounded-md border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 font-mono"
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/60">
                      {/* Free & 1/2 partial slots (still bookable up to 2 concurrent) */}
                      <div className="py-1">
                        {freeSlots.map((slot) => {
                          const isSelected = slot.time === startTime;
                          return (
                            <div
                              key={slot.time}
                              ref={isSelected ? activeTimeSlotRef : null}
                              onClick={() => {
                                setStartTime(slot.time);
                                setIsTimeDropdownOpen(false);
                              }}
                              className={`px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-sky-400 font-bold'
                                  : slot.count === 1
                                  ? 'bg-sky-50/40 dark:bg-sky-950/20 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-slate-800 dark:text-slate-100'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              <span className="font-mono text-sm">{slot.time}</span>
                              {slot.count === 1 ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 font-semibold truncate max-w-[140px]">
                                  1/2 · {slot.patientNames[0]}
                                </span>
                              ) : slot.isLast ? (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                                  {language === 'ru' ? 'последнее' : language === 'en' ? 'last' : 'oxirgisi'}
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      {/* Full (2/2) or Blocked slots */}
                      {occupiedSlots.length > 0 && (
                        <div>
                          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/60 text-[10px] font-black uppercase tracking-wider text-slate-400">
                            {language === 'ru' ? 'ЗАНЯТО (2/2)' : language === 'en' ? 'FULL (2/2)' : 'BAND (2/2)'}
                          </div>
                          <div className="py-1">
                            {occupiedSlots.map((slot) => {
                              const isSelected = slot.time === startTime;
                              return (
                                <div
                                  key={slot.time}
                                  ref={isSelected ? activeTimeSlotRef : null}
                                  className={`px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-not-allowed opacity-65 ${
                                    isSelected
                                      ? 'bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-bold'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  <span className="font-mono text-sm line-through">{slot.time}</span>
                                  <span className="text-[11px] truncate max-w-[145px] text-slate-500 dark:text-slate-400">
                                    {slot.isBlocked
                                      ? (language === 'ru' ? 'Блок' : language === 'en' ? 'Blocked' : 'Bloklangan')
                                      : slot.patientNames.join(', ')}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Duration (Davomiylik) — step toggle 15m / 30m + stepped dropdown */}
              <div className="relative" ref={durationDropdownRef}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tk('duration')}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDurationStep(15);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                        durationStep === 15
                          ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-sky-400'
                      }`}
                    >
                      {language === 'ru' ? '15 м.' : '15 m.'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDurationStep(30);
                        if (durationMinutes % 30 !== 0) {
                          setDurationMinutes(Math.max(30, Math.round(durationMinutes / 30) * 30));
                        }
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                        durationStep === 30
                          ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-sky-400'
                      }`}
                    >
                      {language === 'ru' ? '30 м.' : '30 m.'}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsDurationDropdownOpen(!isDurationDropdownOpen);
                    setIsTimeDropdownOpen(false);
                  }}
                  className="w-full text-sm p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-blue-500 text-slate-900 dark:text-white flex items-center justify-between shadow-2xs hover:border-blue-400 transition"
                >
                  <span className="font-semibold">{currentDurationLabel}</span>
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                </button>

                {/* Duration Dropdown: 15-min or 30-min increments based on selected step */}
                {isDurationDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                    <div className="max-h-[195px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/60">
                      {DURATION_OPTIONS.filter((opt) => durationStep === 15 || opt.minutes % 30 === 0).map((opt) => {
                        const isSelected = opt.minutes === durationMinutes;
                        const label =
                          language === 'ru'
                            ? opt.labelRu
                            : language === 'uz'
                            ? opt.labelUz
                            : opt.labelEn;
                        return (
                          <div
                            key={opt.minutes}
                            ref={isSelected ? activeDurationRef : null}
                            onClick={() => {
                              setDurationMinutes(opt.minutes);
                              setIsDurationDropdownOpen(false);
                            }}
                            className={`h-[39px] px-3.5 flex items-center justify-between text-xs cursor-pointer transition ${
                              isSelected
                                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-sky-400 font-bold'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span>{label}</span>
                            {isSelected && <Check className="w-4 h-4 text-blue-600 dark:text-sky-400" />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Optional Multi-Doctor Concurrent Booking (1 patient with 2–4 doctors at the same time) */}
            {!appointmentToEdit && doctors.length > 1 && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowMultiDoctors((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-sky-400 hover:text-blue-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {language === 'ru'
                      ? `Добавить ещё врачей на это же время${extraDoctorIds.length > 0 ? ` (+${extraDoctorIds.length})` : ''}`
                      : language === 'en'
                      ? `Book additional doctors at this time${extraDoctorIds.length > 0 ? ` (+${extraDoctorIds.length})` : ''}`
                      : `Shu vaqtga yana shifokor qo‘shish${extraDoctorIds.length > 0 ? ` (+${extraDoctorIds.length})` : ''}`}
                  </span>
                </button>
                {(showMultiDoctors || extraDoctorIds.length > 0) && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                    {doctors
                      .filter((d) => d.id !== selectedDoctorId)
                      .map((doc) => {
                        const startMs = new Date(`${baseDateStr}T${startTime}:00`).getTime();
                        const endMs = startMs + (durationMinutes || 60) * 60000;
                        const docOv = checkDoctorOverlapLimit(appointments, doc.id, startMs, endMs);
                        const checked = extraDoctorIds.includes(doc.id);
                        const disabled = !docOv.allowed && !checked;
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setExtraDoctorIds((prev) =>
                                prev.includes(doc.id) ? prev.filter((id) => id !== doc.id) : [...prev, doc.id]
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                              checked
                                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: checked ? '#FFFFFF' : (doc.color || '#0EA5E9') }}
                            />
                            <span className="truncate max-w-[140px]">{doc.full_name}</span>
                            {disabled && <span className="text-[10px] font-mono opacity-80">{docOv.hasBlocked ? '🔒' : '2/2'}</span>}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {/* Overlap status notice (same-doctor block vs multi-doctor info) */}
            {otherDoctorConflicts.length > 0 && !patientOverlap && (
              <div className="px-3.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0 text-sky-600" />
                <span>
                  {language === 'ru'
                    ? `Пациент уже записан на это время к другому врачу (${otherDoctorConflicts.map((a) => a.doctor_name || 'Врач').join(', ')}) — параллельная запись к другим врачам разрешена.`
                    : language === 'en'
                    ? `Patient already has a visit at this time with another doctor (${otherDoctorConflicts.map((a) => a.doctor_name || 'Doctor').join(', ')}) — concurrent multi-doctor booking is allowed.`
                    : `Bemor shu vaqtda boshqa shifokorda ham yozilgan (${otherDoctorConflicts.map((a) => a.doctor_name || 'Shifokor').join(', ')}) — bir nechta shifokorga parallel yozish mumkin.`}
                </span>
              </div>
            )}
            {patientOverlap && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {language === 'ru'
                    ? 'Этот пациент уже записан к выбранному врачу на это время.'
                    : language === 'en'
                    ? 'This patient is already booked with the selected doctor at this time.'
                    : 'Bu bemor ushbu shifokorda bu vaqtga allaqachon yozilgan.'}
                </span>
              </div>
            )}
            {!overlapCheck.allowed ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {overlapCheck.hasBlocked
                    ? language === 'ru'
                      ? 'Выбранное время заблокировано для этого врача.'
                      : language === 'en'
                      ? 'The selected time is blocked for this doctor.'
                      : 'Tanlangan vaqt ushbu shifokor uchun bloklangan.'
                    : language === 'ru'
                    ? 'На это время у врача уже записано 2 пациента (максимум 2).'
                    : language === 'en'
                    ? 'This doctor already has 2 overlapping appointments at this time (maximum 2).'
                    : 'Bu shifokorda ushbu vaqtda allaqachon 2 ta qabul bor (maksimum 2 ta ruxsat etilgan).'}
                </span>
              </div>
            ) : overlapCheck.maxConcurrent === 1 ? (
              <div className="px-3.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-medium flex items-center justify-between gap-2">
                <span>
                  {language === 'ru'
                    ? 'В это время уже есть 1 запись — будет добавлена 2-я параллельная запись.'
                    : language === 'en'
                    ? '1 appointment already exists at this time — this will be added as a 2nd concurrent booking.'
                    : 'Bu vaqtda 1 ta qabul mavjud — 2-parallel qabul sifatida qo‘shiladi.'}
                </span>
                <span className="font-mono font-bold text-[11px] shrink-0">2/2</span>
              </div>
            ) : null}

            {/* Chair */}
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {tk('chair')}
              </label>
              <select
                value={workplace}
                onChange={(e) => setWorkplace(e.target.value)}
                className="w-full text-sm p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-blue-500 text-slate-900 dark:text-white"
              >
                <option value="">{tk('not_set')}</option>
                {[1, 2, 3, 4].map((num) => (
                  <option key={num} value={`Кресло ${num}`}>
                    {`${tk('chair_num')} ${num}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Services (naryad) */}
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {tk('services_naryad_optional')}
              </label>
              {addedServices.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setShowServiceNaryad(true)}
                  className="w-full py-6 rounded-2xl border-2 border-dashed border-blue-300 dark:border-blue-800 text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-bold text-sm flex flex-col items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-6 h-6" />
                  <span>{tk('add_a_service')}</span>
                  <span className="text-[11px] font-medium text-slate-400">{tk('k_47')}</span>
                </button>
              ) : (
                <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-700 p-3">
                  {addedServices.map((s, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {s.name}
                        {s.teeth.length ? ` (${s.teeth.join(', ')})` : ''} × {s.quantity}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold font-mono">{(s.price * s.quantity).toLocaleString()}</span>
                        <button
                          type="button"
                          onClick={() => setAddedServices((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-sm font-bold">
                    <span>{tk('k_10')}</span>
                    <span className="font-mono">
                      {addedServices.reduce((a, s) => a + s.price * s.quantity, 0).toLocaleString()} UZS
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowServiceNaryad(true)}
                    className="w-full mt-1 py-2 rounded-xl border border-dashed border-blue-300 dark:border-blue-800 text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-bold transition"
                  >
                    + {tk('k_48')}
                  </button>
                </div>
              )}
            </div>

            {/* Notify toggle + Note (no default 'Konsultatsiya') */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDontNotify(!dontNotify)}
                className={`flex items-center gap-2 p-3 rounded-xl border text-sm font-medium transition ${
                  dontNotify
                    ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {dontNotify ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                <span>{dontNotify ? tk('k_55') : tk('sms')}</span>
              </button>
              <div className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={treatmentNote}
                  onChange={(e) => setTreatmentNote(e.target.value)}
                  placeholder={tk('add_a_note')}
                  className="flex-1 text-sm bg-transparent outline-none text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Service Language: Only shown for NEW patients, CLOSED if existing patient */}
            {!selectedPatient && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-500 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
                      {tr('newappt.serviceLanguageRemindersAreSentIn')}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {tr('newappt.canBeChangedAtAnyTime')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setServiceLang('uz')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      serviceLang === 'uz'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    uz O‘zbek
                  </button>
                  <button
                    type="button"
                    onClick={() => setServiceLang('ru')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      serviceLang === 'ru'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    RU Русский
                  </button>
                  <button
                    type="button"
                    onClick={() => setServiceLang('en')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      serviceLang === 'en'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    GB English
                  </button>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-semibold transition"
              >
                {tk('cancel_3')}
              </button>
              <button
                type="submit"
                disabled={!overlapCheck.allowed || patientOverlap || isSubmitting}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed dark:disabled:bg-slate-700 dark:disabled:text-slate-400 text-white rounded-xl text-sm font-bold shadow-md shadow-blue-500/25 disabled:shadow-none transition active:scale-95"
              >
                {tk('save')}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Big naryad modal for adding services */}
      <NaryadModal
        isOpen={showServiceNaryad}
        onClose={() => setShowServiceNaryad(false)}
        patientName={selectedPatient?.full_name || searchPatientText || tk('k_49')}
        patientPhone={selectedPatient?.phone || inlinePhone}
        patientBalance={selectedPatient?.balance || 0}
        doctorId={selectedDoctorId}
        doctorName={employees.find((e) => e.id === selectedDoctorId)?.full_name}
        onSave={(items, _total, _debt, _note, doctorId) => {
          if (doctorId) setSelectedDoctorId(doctorId);
          setAddedServices((prev) => (doctorId === selectedDoctorId ? [...prev, ...items] : items));
          setShowServiceNaryad(false);
        }}
      />
    </>
  );
}
