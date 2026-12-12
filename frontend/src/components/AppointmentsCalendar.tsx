'use client';

import React, { useState, useEffect } from 'react';
import CalendarGrid from './CalendarGrid';
import AppointmentPopover, { STATUS_CONFIG } from './AppointmentPopover';
import { PaidInvoiceModal, InvoiceItem } from './PaidInvoiceModal';
import { ActiveCheckoutModal } from './ActiveCheckoutModal';
import NewAppointmentModal from './NewAppointmentModal';
import BlockTimeModal from './BlockTimeModal';
import CalendarWaitingDrawer, { WaitingListItem } from './CalendarWaitingDrawer';
import { clinicApi, bustApiCache, getClinicStorageKey } from '../lib/api';
import { useRealtimeSync } from '../lib/realtime';
import { checkDoctorOverlapLimit } from '../lib/appointmentOverlap';
import { Employee, Patient, Appointment, AppointmentStatus, WorkplaceItem } from '../lib/types';
import { useBranch } from '../lib/branchContext';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

export default function AppointmentsCalendar() {
  const { currentBranchId, currentBranch } = useBranch();
  const { language, tr } = useI18n();
  const { user } = useAuth();
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [dismissedOnline, setDismissedOnline] = useState<number[]>([]);

  // Waiting list & Online bookings drawer state
  const [isWaitingOpen, setIsWaitingOpen] = useState(false);
  const [waitingItems, setWaitingItems] = useState<WaitingListItem[]>([]);
  const [waitingPresetPatient, setWaitingPresetPatient] = useState<Patient | null>(null);
  const [waitingPresetName, setWaitingPresetName] = useState<string>('');
  const [waitingPresetPhone, setWaitingPresetPhone] = useState<string>('');
  const [waitingPresetNote, setWaitingPresetNote] = useState<string>('');
  const [bookingFromWaitingId, setBookingFromWaitingId] = useState<number | null>(null);

  useEffect(() => {
    const key = getClinicStorageKey('32desk_waiting_list', user?.clinicId);
    try {
      const raw = localStorage.getItem(key);
      if (raw) setWaitingItems(JSON.parse(raw));
    } catch {}
    let cancelled = false;
    clinicApi.getUserPrefs().then((prefs) => {
      if (cancelled) return;
      if (Array.isArray(prefs?.calendar_waiting_list)) {
        setWaitingItems(prefs.calendar_waiting_list);
        try { localStorage.setItem(key, JSON.stringify(prefs.calendar_waiting_list)); } catch {}
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [user?.clinicId]);

  const updateWaitingItems = (next: WaitingListItem[]) => {
    setWaitingItems(next);
    const key = getClinicStorageKey('32desk_waiting_list', user?.clinicId);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
    clinicApi.saveUserPref('calendar_waiting_list', next).catch(() => {});
  };

  // Telegram/online booking bannerini bir marta ko'rsatib, rad etilganini eslab qolamiz
  useEffect(() => {
    try {
      const raw = localStorage.getItem('32desk_dismissed_online_apts');
      if (raw) setDismissedOnline(JSON.parse(raw));
    } catch {}
  }, []);
  const dismissOnline = (id: number) => {
    setDismissedOnline((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      try { localStorage.setItem('32desk_dismissed_online_apts', JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [workplaces, setWorkplaces] = useState<WorkplaceItem[]>([]);

  useEffect(() => {
    async function loadWorkplaces() {
      const data = await clinicApi.getWorkplaces(currentBranchId || undefined);
      setWorkplaces(data || []);
    }
    loadWorkplaces();
  }, [currentBranchId]);

  // Modals state
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [selectedCardRect, setSelectedCardRect] = useState<DOMRect | null>(null);
  const [isActiveCheckoutOpen, setIsActiveCheckoutOpen] = useState(false);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [invoiceData, setInvoiceData] = useState<{
    items?: InvoiceItem[];
    paymentMethod?: string;
    isDebt?: boolean;
    totalAmount?: number;
    paidAmount?: number;
    discountAmount?: number;
  }>({});

  // New appointment modal state
  const [isNewAptModalOpen, setIsNewAptModalOpen] = useState(false);
  const [slotDoctorId, setSlotDoctorId] = useState<number | undefined>(undefined);
  const [slotTime, setSlotTime] = useState<string>('09:30');
  const [slotDuration, setSlotDuration] = useState<number>(60);
  const [appointmentToEdit, setAppointmentToEdit] = useState<Appointment | null>(null);

  // Block time modal state
  const [isBlockTimeModalOpen, setIsBlockTimeModalOpen] = useState(false);
  const [blockDoctorId, setBlockDoctorId] = useState<number | undefined>(undefined);
  const [blockStartTime, setBlockStartTime] = useState<string>('10:00');
  const [blockEndTime, setBlockEndTime] = useState<string>('13:00');
  const [blockDurationMinutes, setBlockDurationMinutes] = useState<number>(180);
  const [appointmentToUnblock, setAppointmentToUnblock] = useState<Appointment | null>(null);

  const loadSeqRef = React.useRef(0);
  const loadedDatesRef = React.useRef<Set<string>>(new Set());
  const scopeKeyRef = React.useRef<string>('');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isWindowLoading, setIsWindowLoading] = useState(false);
  const [activeDateStrings, setActiveDateStrings] = useState<string[]>([]);

  const toLocalDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const addDaysStr = (dateStr: string, delta: number): string => {
    const [y, m, day] = dateStr.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1, day || 1);
    d.setDate(d.getDate() + delta);
    return toLocalDateStr(d);
  };

  const listDatesInRange = (fromStr: string, toStr: string): string[] => {
    const [y1, m1, d1] = fromStr.split('-').map(Number);
    const [y2, m2, d2] = toStr.split('-').map(Number);
    const cur = new Date(y1, (m1 || 1) - 1, d1 || 1);
    const end = new Date(y2, (m2 || 1) - 1, d2 || 1);
    const out: string[] = [];
    while (cur <= end && out.length < 62) {
      out.push(toLocalDateStr(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return out;
  };

  const localAptDateStr = (startTime?: string) => {
    if (!startTime) return '';
    const d = new Date(startTime);
    if (Number.isNaN(d.getTime())) return startTime.slice(0, 10);
    return toLocalDateStr(d);
  };

  const mergeRangeAppointments = (
    prev: Appointment[],
    incoming: Appointment[],
    fromStr: string,
    toStr: string
  ): Appointment[] => {
    const map = new Map<number, Appointment>();
    for (const a of prev) {
      const ds = localAptDateStr(a.start_time);
      if (ds >= fromStr && ds <= toStr) continue;
      map.set(a.id, a);
    }
    for (const a of incoming) {
      map.set(a.id, a);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
    );
  };

  const dateParam = toLocalDateStr(currentDate);
  const currentScopeKey = `${user?.clinicId || 0}:${currentBranchId || 'all'}`;

  const fetchWindowMissing = async (seq: number, centerDate: string, branchFilter?: number) => {
    const plusDates = listDatesInRange(addDaysStr(centerDate, 1), addDaysStr(centerDate, 7));
    if (plusDates.some((ds) => !loadedDatesRef.current.has(ds))) {
      const plusFrom = plusDates[0];
      const plusTo = plusDates[plusDates.length - 1];
      const plusData = await clinicApi.getAppointmentsRange(plusFrom, plusTo, branchFilter);
      if (seq !== loadSeqRef.current) return;
      plusDates.forEach((ds) => loadedDatesRef.current.add(ds));
      setAppointments((prev) => mergeRangeAppointments(prev, plusData, plusFrom, plusTo));
    }

    const minusDates = listDatesInRange(addDaysStr(centerDate, -7), addDaysStr(centerDate, -1));
    if (minusDates.some((ds) => !loadedDatesRef.current.has(ds))) {
      const minusFrom = minusDates[0];
      const minusTo = minusDates[minusDates.length - 1];
      const minusData = await clinicApi.getAppointmentsRange(minusFrom, minusTo, branchFilter);
      if (seq !== loadSeqRef.current) return;
      minusDates.forEach((ds) => loadedDatesRef.current.add(ds));
      setAppointments((prev) => mergeRangeAppointments(prev, minusData, minusFrom, minusTo));
    }
  };

  const loadData = async () => {
    const seq = ++loadSeqRef.current;
    const branchFilter = currentBranchId || undefined;
    const scopeChanged = scopeKeyRef.current !== currentScopeKey;
    if (scopeChanged) {
      scopeKeyRef.current = currentScopeKey;
      loadedDatesRef.current = new Set();
      setIsInitialLoading(true);
    }

    const needEmployees = scopeChanged || employees.length === 0;
    const needTargetDay = !loadedDatesRef.current.has(dateParam);

    // 1. BIRINCHI: Faqat tanlangan kunning zapislarini (+ xodimlar agar hali kelmagan bo'lsa) darhol yuklaymiz
    if (needEmployees || needTargetDay) {
      if (needEmployees) setIsInitialLoading(true);
      else setIsWindowLoading(true);

      const [empData, dayApts] = await Promise.all([
        needEmployees ? clinicApi.getEmployees(branchFilter) : Promise.resolve(null),
        clinicApi.getAppointments(dateParam, branchFilter),
      ]);
      if (seq !== loadSeqRef.current) return;

      if (empData) setEmployees(empData);
      loadedDatesRef.current.add(dateParam);
      setAppointments((prev) => mergeRangeAppointments(prev, dayApts, dateParam, dateParam));
      setIsInitialLoading(false);
      setIsWindowLoading(false);
    } else {
      setIsInitialLoading(false);
    }

    // 2. FONDA: Ko'k nuqta sanalari, bemorlar ro'yxati va +7 / -7 kunlik zapislar sekin chaqiriladi
    clinicApi.getAppointmentActiveDates(branchFilter).then((dates) => {
      if (seq === loadSeqRef.current) setActiveDateStrings(dates);
    }).catch(() => {});

    if (scopeChanged || patients.length === 0) {
      clinicApi.getPatients().then((patData) => {
        if (seq === loadSeqRef.current) setPatients(patData);
      }).catch(() => {});
    }

    void fetchWindowMissing(seq, dateParam, branchFilter);
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateParam, currentScopeKey]);

  const handleViewRangeChange = React.useCallback(async (fromStr: string, toStr: string) => {
    const dates = listDatesInRange(fromStr, toStr);
    if (!dates.some((ds) => !loadedDatesRef.current.has(ds))) return;
    const seq = loadSeqRef.current;
    setIsWindowLoading(true);
    try {
      const rangeData = await clinicApi.getAppointmentsRange(fromStr, toStr, currentBranchId || undefined);
      if (seq !== loadSeqRef.current) return;
      dates.forEach((ds) => loadedDatesRef.current.add(ds));
      setAppointments((prev) => mergeRangeAppointments(prev, rangeData, fromStr, toStr));
    } finally {
      if (seq === loadSeqRef.current) setIsWindowLoading(false);
    }
  }, [currentBranchId]);

  useRealtimeSync(['appointments', 'patients', 'employees'], async (changed) => {
    bustApiCache();
    const branchFilter = currentBranchId || undefined;
    const tasks: Promise<void>[] = [];
    if (changed.includes('appointments')) {
      const wFrom = addDaysStr(dateParam, -7);
      const wTo = addDaysStr(dateParam, 7);
      loadedDatesRef.current = new Set(listDatesInRange(wFrom, wTo));
      tasks.push(
        clinicApi.getAppointmentsRange(wFrom, wTo, branchFilter).then((d) =>
          setAppointments((prev) => mergeRangeAppointments(prev, d, wFrom, wTo))
        )
      );
      tasks.push(
        clinicApi.getAppointmentActiveDates(branchFilter).then((dates) => setActiveDateStrings(dates))
      );
    }
    if (changed.includes('patients')) {
      tasks.push(clinicApi.getPatients().then((d) => setPatients(d)));
    }
    if (changed.includes('employees')) {
      tasks.push(clinicApi.getEmployees(branchFilter).then((d) => setEmployees(d)));
    }
    await Promise.all(tasks);
  });

  // Click an appointment card on calendar grid
  const handleSelectAppointment = (apt: Appointment, rect?: DOMRect) => {
    if (apt.status === 'blocked') {
      // It's a blocked time! Open BlockTimeModal so user can view/edit/unblock
      setAppointmentToUnblock(apt);
      setIsBlockTimeModalOpen(true);
      return;
    }
    setSelectedAppointment(apt);
    setSelectedCardRect(rect || null);
    setIsPopoverOpen(true);
  };

  // Status change handler (called from Popover or anywhere)
  const handleStatusChange = async (id: number, status: AppointmentStatus) => {
    await clinicApi.updateAppointmentStatus(id, status);
    const color = STATUS_CONFIG[status]?.color || '#3B82F6';

    const targetApt = appointments.find(a => a.id === id);
    if (status === 'completed' && targetApt && (targetApt.paid_amount < targetApt.price || targetApt.paid_amount === 0)) {
      const amountToPay = targetApt.paid_amount === 0 ? (targetApt.price || 350000) : (targetApt.price - targetApt.paid_amount);
      await clinicApi.recordPayment(id, amountToPay, 'Наличные', targetApt.doctor_name || 'Kassir', 'cash');
    }

    setAppointments((prev) =>
      prev.map((apt) => (apt.id === id ? { ...apt, status, color_code: color, paid_amount: status === 'completed' ? (apt.price || apt.paid_amount) : apt.paid_amount } : apt))
    );

    if (selectedAppointment && selectedAppointment.id === id) {
      setSelectedAppointment((prev) => (prev ? { ...prev, status, color_code: color, paid_amount: status === 'completed' ? (prev.price || prev.paid_amount) : prev.paid_amount } : null));
    }
  };

  // Opening the bill from popover (uses REAL saved invoice items/payment when available)
  const handleOpenBill = async (apt: Appointment) => {
    setIsPopoverOpen(false);

    if (apt.status === 'completed' || apt.status === 'debt') {
      let matchedInv: any = null;
      if (apt.patient) {
        try {
          await clinicApi.hydratePatient(apt.patient);
          const patPayments = clinicApi.getPatientPayments(apt.patient) || [];
          matchedInv =
            patPayments.find((p: any) => p.appointment_id === apt.id && p.status !== 'Отменен') ||
            patPayments.find((p: any) => p.appointment_id === apt.id);
        } catch {}
      }

      const realItems: InvoiceItem[] =
        matchedInv?.items && matchedInv.items.length > 0
          ? matchedInv.items.map((it: any) => ({
              name: it.name,
              doctor: it.doctor || apt.doctor_name,
              quantity: Number(it.quantity) || 1,
              price: Number(it.price) || 0,
              total: Number(it.total) || (Number(it.price) || 0) * (Number(it.quantity) || 1),
            }))
          : [
              {
                name: apt.procedure || apt.treatment_notes || (language === 'ru' ? 'Приём и лечение' : language === 'en' ? 'Consultation & treatment' : 'Qabul va muolaja'),
                doctor: apt.doctor_name,
                quantity: 1,
                price: Number(apt.price) || 0,
                total: Number(apt.price) || 0,
              },
            ];

      const resolvedTotal =
        matchedInv?.total !== undefined
          ? Number(matchedInv.total)
          : Number(apt.price) || realItems.reduce((s, it) => s + it.total, 0);
      const resolvedPaid =
        matchedInv?.paid_amount !== undefined
          ? Number(matchedInv.paid_amount)
          : matchedInv?.paid !== undefined
          ? Number(matchedInv.paid)
          : Number(apt.paid_amount) || (apt.status === 'completed' ? resolvedTotal : 0);

      setInvoiceData({
        items: realItems,
        paymentMethod: matchedInv?.method || 'Наличные',
        isDebt: apt.status === 'debt' || matchedInv?.status === 'Долг',
        totalAmount: resolvedTotal,
        paidAmount: resolvedPaid,
        discountAmount: Number(matchedInv?.discount) || 0,
      });
      setIsInvoiceModalOpen(true);
    } else {
      // Not completed -> Open Active Checkout / Work Order Modal
      setIsActiveCheckoutOpen(true);
    }
  };

  // When checkout modal finishes (Screenshot 4 completion)
  const handleCheckoutComplete = async (data: {
    isDebt: boolean;
    finalTotal: number;
    paymentMethod: string;
    items: Array<{ name: string; price: number; quantity: number; doctor: string }>;
    doctorName: string;
    paidAmount: number;
    balanceApplied: number;
    debtAmount: number;
    discountAmount?: number;
    payments: { method: string; amount: number }[];
    closedBy: string;
    closedByRole: string;
  }) => {
    if (!selectedAppointment) return;

    const patientId = selectedAppointment.patient;
    const opName = data.closedBy || selectedAppointment.doctor_name || 'Kassir';
    try {
      // Spend the prepayment balance, record real money paid, and put any
      // remainder into debt (split-payment aware).
      if (patientId && data.balanceApplied > 0) {
        await clinicApi.updatePatientBalance(patientId, -data.balanceApplied);
      }
      if (data.paidAmount > 0) {
        const splitRows = (data.payments || []).filter((p) => p.amount > 0);
        if (splitRows.length > 0) {
          for (let i = 0; i < splitRows.length; i++) {
            const row = splitRows[i];
            await clinicApi.recordPayment(selectedAppointment.id, row.amount, row.method, opName, undefined, i === 0 ? (data.discountAmount || 0) : 0);
          }
        } else {
          await clinicApi.recordPayment(selectedAppointment.id, data.paidAmount, data.paymentMethod, opName, undefined, data.discountAmount || 0);
        }
      }
      if (data.debtAmount > 0 && patientId) {
        await clinicApi.updatePatientBalance(patientId, -data.debtAmount);
      }
      const nextStatus: AppointmentStatus = data.debtAmount > 0 ? 'debt' : 'completed';
      await clinicApi.updateAppointment(selectedAppointment.id, {
        price: data.finalTotal,
        status: nextStatus,
      });

      // Synchronize to patient profile (Оплаты, Карзинка, Лечение)
      if (patientId) {
        const existingPayments = clinicApi.getPatientPayments(patientId);
        const newPayment = {
          id: Date.now(),
          date: new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }),
          status: data.isDebt ? 'Долг' : 'Оплачен',
          paid: data.paidAmount ?? (data.isDebt ? 0 : data.finalTotal),
          paid_amount: data.paidAmount ?? (data.isDebt ? 0 : data.finalTotal),
          total: data.finalTotal,
          discount: data.discountAmount || 0,
          method: data.paymentMethod,
          operator: opName,
          operator_role: data.closedByRole || '',
          target: data.debtAmount > 0 ? 'debt' : 'balance',
          source: 'zapis' as const,
          appointment_id: selectedAppointment.id,
          balance_applied: data.balanceApplied || 0,
          debt_amount: data.debtAmount || 0,
          items: data.items.map(it => ({ name: it.name, doctor: it.doctor, quantity: it.quantity, price: it.price, total: it.price * it.quantity })),
          description: data.items.map(i => `${i.name} (${i.quantity}x)`).join(', ')
        };
        clinicApi.savePatientPayments(patientId, [newPayment, ...existingPayments]);

        // Clear patient karzinka & draft
        clinicApi.clearPatientNaryads(patientId);
        clinicApi.clearCheckoutDraft(patientId);

        // Record treatment into patient treatments history
        const existingTreatments = clinicApi.getPatientTreatments(patientId);
        const newTreatments = data.items.map((it, idx) => ({
          id: Date.now() + idx,
          title: it.name,
          doctor: it.doctor || selectedAppointment.doctor_name || '',
          price: it.price * it.quantity,
          status: data.isDebt ? 'Долг' : 'Сделано',
          date: new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
        }));
        clinicApi.savePatientTreatments(patientId, [...newTreatments, ...existingTreatments]);
      }

      // Prepare items for paid invoice display
      const mappedItems: InvoiceItem[] = data.items.map(item => ({
        name: item.name,
        doctor: item.doctor,
        quantity: item.quantity,
        price: item.price,
        total: item.price * item.quantity
      }));

      setInvoiceData({
        items: mappedItems,
        paymentMethod: data.paymentMethod,
        isDebt: data.isDebt,
        totalAmount: data.finalTotal,
        paidAmount: data.paidAmount,
        discountAmount: data.discountAmount || 0,
      });

      setIsActiveCheckoutOpen(false);
      setIsInvoiceModalOpen(true);
      await loadData();
    } catch (err: any) {
      console.error('Checkout complete error:', err);
      alert(err?.message || 'Hisobni yakunlashda xatolik yuz berdi.');
    }
  };

  // Preview invoice from ActiveCheckoutModal
  const handlePreviewInvoice = (
    items: Array<{ name: string; price: number; quantity: number; doctor: string }>,
    total: number,
    paymentMethod: string,
    isDebt: boolean
  ) => {
    const mappedItems: InvoiceItem[] = items.map(item => ({
      name: item.name,
      doctor: item.doctor,
      quantity: item.quantity,
      price: item.price,
      total: item.price * item.quantity
    }));

    setInvoiceData({
      items: mappedItems,
      paymentMethod,
      isDebt,
      totalAmount: total
    });
    setIsInvoiceModalOpen(true);
  };

  // Click on empty slot (or right-gutter + button next to an existing card)
  const handleSlotClick = (doctorId: number, timeStr: string, durationMinutes?: number, targetDate?: Date) => {
    if (targetDate) {
      setCurrentDate(new Date(targetDate));
    }
    setAppointmentToEdit(null);
    setWaitingPresetPatient(null);
    setWaitingPresetName('');
    setWaitingPresetPhone('');
    setWaitingPresetNote('');
    setBookingFromWaitingId(null);
    setSlotDoctorId(doctorId);
    setSlotTime(timeStr);
    setSlotDuration(durationMinutes && durationMinutes >= 15 ? durationMinutes : 60);
    setIsNewAptModalOpen(true);
  };

  // Book from Waiting List card ("Yozish")
  const handleBookFromWaiting = (item: WaitingListItem) => {
    const matchedPatient =
      (item.patientId ? patients.find((p) => p.id === item.patientId) : undefined) ||
      patients.find((p) => p.full_name.trim().toLowerCase() === item.patientName.trim().toLowerCase()) ||
      null;
    if (item.preferredDate) {
      const [y, m, d] = item.preferredDate.split('-').map(Number);
      if (y && m && d) setCurrentDate(new Date(y, m - 1, d));
    }
    setAppointmentToEdit(null);
    setWaitingPresetPatient(matchedPatient);
    setWaitingPresetName(matchedPatient ? '' : item.patientName);
    setWaitingPresetPhone(matchedPatient ? '' : (item.patientPhone || ''));
    const noteParts = [item.serviceName, item.note].filter(Boolean);
    setWaitingPresetNote(noteParts.join(' • '));
    setBookingFromWaitingId(item.id);
    setSlotDoctorId(item.doctorId || displayEmployees[0]?.id);
    setSlotTime('09:30');
    setSlotDuration(60);
    setIsNewAptModalOpen(true);
  };

  // Add a 2nd concurrent appointment at the selected appointment's start time
  const handleAddConcurrent = (apt: Appointment) => {
    const startD = new Date(apt.start_time);
    const hh = String(startD.getHours()).padStart(2, '0');
    const mm = String(startD.getMinutes()).padStart(2, '0');
    setIsPopoverOpen(false);
    setAppointmentToEdit(null);
    setSlotDoctorId(apt.doctor);
    setSlotTime(`${hh}:${mm}`);
    setSlotDuration(60);
    setIsNewAptModalOpen(true);
  };

  // Block time clicked from drag-selection popover
  const handleBlockTimeClick = (doctorId: number, startTime: string, endTime: string, durationMinutes: number) => {
    setAppointmentToUnblock(null);
    setBlockDoctorId(doctorId);
    setBlockStartTime(startTime);
    setBlockEndTime(endTime);
    setBlockDurationMinutes(durationMinutes);
    setIsBlockTimeModalOpen(true);
  };

  // Save new or updated blocked time
  const handleSaveBlockedTime = async (data: {
    doctorId: number;
    doctorName?: string;
    date: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    isAllDay: boolean;
    notes: string;
  }) => {
    const branchVal = currentBranchId || undefined;
    const branchNameVal = currentBranch?.name || undefined;
    const startIso = `${data.date}T${data.startTime}:00`;
    const endIso = `${data.date}T${data.endTime}:00`;

    if (appointmentToUnblock) {
      await clinicApi.updateAppointment(appointmentToUnblock.id, {
        doctor: data.doctorId,
        doctor_name: data.doctorName,
        start_time: startIso,
        end_time: endIso,
        treatment_notes: data.notes,
        status: 'blocked'
      });
      setAppointments((prev) =>
        prev.map((a) =>
          a.id === appointmentToUnblock.id
            ? { ...a, doctor: data.doctorId, doctor_name: data.doctorName || a.doctor_name, start_time: startIso, end_time: endIso, treatment_notes: data.notes }
            : a
        )
      );
      setAppointmentToUnblock(null);
    } else {
      const created = await clinicApi.createAppointment({
        doctor: data.doctorId,
        doctor_name: data.doctorName,
        start_time: startIso,
        end_time: endIso,
        status: 'blocked',
        color_code: '#64748B',
        treatment_notes: data.notes,
        patient_name: data.notes ? `Bloklangan (${data.notes})` : 'Vaqt bloklangan',
        branch: branchVal,
        branch_name: branchNameVal,
        price: 0,
        paid_amount: 0
      });
      setAppointments((prev) => [created, ...prev]);
    }
    setIsBlockTimeModalOpen(false);
  };

  // Delete / unblock time
  const handleDeleteBlockedTime = async (id: number) => {
    await clinicApi.deleteAppointment(id);
    setAppointments((prev) => prev.filter((a) => a.id !== id));
    setIsBlockTimeModalOpen(false);
    setAppointmentToUnblock(null);
  };

  // Edit appointment from Popover
  const handleEditAppointment = (apt: Appointment) => {
    setIsPopoverOpen(false);
    setAppointmentToEdit(apt);
    setIsNewAptModalOpen(true);
  };

  // Delete appointment from Popover
  const handleDeleteAppointment = async (id: number) => {
    await clinicApi.deleteAppointment(id);
    setAppointments((prev) => prev.filter((a) => a.id !== id));
    if (selectedAppointment && selectedAppointment.id === id) {
      setSelectedAppointment(null);
    }
    setIsPopoverOpen(false);
  };

  // Save new or updated appointment (supports concurrent multi-doctor booking via _extraDoctorIds)
  const handleSaveNewAppointment = async (
    aptData: Partial<Appointment> & { _markOldAsNoShow?: boolean; _extraDoctorIds?: number[] }
  ) => {
    try {
      // Invalidate any in-flight background polling loadData() so it cannot overwrite the newly saved appointment
      loadSeqRef.current++;
      if (appointmentToEdit) {
        if (aptData._markOldAsNoShow) {
          const oldNote = appointmentToEdit.treatment_notes
            ? `${appointmentToEdit.treatment_notes} • Kelmadi, ko'chirildi`
            : 'Kelmadi, ko\'chirildi';
          await clinicApi.updateAppointment(appointmentToEdit.id, {
            status: 'no_show',
            color_code: STATUS_CONFIG['no_show']?.color || '#EF4444',
            treatment_notes: oldNote
          });
          const { _markOldAsNoShow, _extraDoctorIds, id: _oldId, ...newAptPayload } = aptData;
          const branchVal = currentBranchId || (newAptPayload.branch ?? undefined);
          const branchNameVal = currentBranch?.name || newAptPayload.branch_name || undefined;
          const created = await clinicApi.createAppointment({
            ...newAptPayload,
            status: 'unconfirmed',
            branch: branchVal,
            branch_name: branchNameVal
          });
          setAppointments((prev) => [
            created,
            ...prev.map((a) =>
              a.id === appointmentToEdit.id
                ? { ...a, status: 'no_show' as AppointmentStatus, color_code: STATUS_CONFIG['no_show']?.color || '#EF4444', treatment_notes: oldNote }
                : a
            )
          ]);
        } else {
          const { _markOldAsNoShow, _extraDoctorIds, ...cleanData } = aptData;
          const updated = await clinicApi.updateAppointment(appointmentToEdit.id, cleanData);
          setAppointments((prev) =>
            prev.map((a) => (a.id === appointmentToEdit.id ? { ...a, ...cleanData, ...(updated || {}) } : a))
          );
        }
        setAppointmentToEdit(null);
      } else {
        const { _markOldAsNoShow, _extraDoctorIds, ...primaryPayload } = aptData;
        const branchVal = currentBranchId || (primaryPayload.branch ?? undefined);
        const branchNameVal = currentBranch?.name || primaryPayload.branch_name || undefined;
        const created = await clinicApi.createAppointment({
          ...primaryPayload,
          branch: branchVal,
          branch_name: branchNameVal
        });
        const createdList: Appointment[] = [created];

        // Create concurrent appointments for any additional selected doctors
        if (_extraDoctorIds && _extraDoctorIds.length > 0) {
          const sharedPatientId = created?.patient ?? primaryPayload.patient;
          for (const extraDocId of _extraDoctorIds) {
            if (!extraDocId || extraDocId === primaryPayload.doctor) continue;
            const docObj = employees.find((e) => e.id === extraDocId);
            const extraCreated = await clinicApi.createAppointment({
              ...primaryPayload,
              patient: sharedPatientId,
              doctor: extraDocId,
              doctor_name: docObj?.full_name || '',
              doctor_color: docObj?.color || '#0EA5E9',
              color_code: docObj?.color || '#0EA5E9',
              branch: branchVal || docObj?.branch || undefined,
              branch_name: branchNameVal || docObj?.branch_name || undefined,
              price: 0,
            });
            createdList.push(extraCreated);
          }
        }

        setAppointments((prev) => [...createdList, ...prev]);

        if (bookingFromWaitingId !== null) {
          updateWaitingItems(waitingItems.filter((w) => w.id !== bookingFromWaitingId));
          setBookingFromWaitingId(null);
        }
      }
      setWaitingPresetPatient(null);
      setWaitingPresetNote('');
      setIsNewAptModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('Error saving appointment:', err);
      alert(err?.message || 'Qabulni saqlashda xatolik yuz berdi');
    }
  };

  // Selected patient
  const currentPatient = patients.find(p => p.id === selectedAppointment?.patient) || null;

  // Helper to extract integer branch ID
  const getBranchId = (branch: any): number | null => {
    if (!branch) return null;
    if (typeof branch === 'object' && branch.id !== undefined) return Number(branch.id);
    const n = Number(branch);
    return isNaN(n) ? null : n;
  };

  // Branch filtered view:
  const displayEmployees = currentBranchId
    ? employees.filter((e) => {
        const bId = getBranchId(e.branch);
        if (bId === Number(currentBranchId)) return true;
        return appointments.some((a) => a.doctor === e.id && getBranchId(a.branch) === Number(currentBranchId));
      })
    : employees;

  const displayAppointments = currentBranchId
    ? appointments.filter((a) => {
        const bId = getBranchId(a.branch);
        if (bId !== null) return bId === Number(currentBranchId);
        const doc = employees.find((e) => e.id === a.doctor);
        if (doc && doc.branch) return getBranchId(doc.branch) === Number(currentBranchId);
        return true;
      })
    : appointments;

  const displayWorkplaces = currentBranchId
    ? workplaces.filter((w) => getBranchId(w.branch) === Number(currentBranchId))
    : workplaces;

  // Online/Telegram bookinglar — FAQAT kelgusi (o'tib ketmagan) qabullar, eng yaqini birinchi
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const onlineAppointments = appointments.filter((a) => {
    const notes = (a.treatment_notes || '').toLowerCase();
    const isOnline = notes.includes('onlayn') || notes.includes('telegram') || notes.includes('ai');
    return isOnline && new Date(a.start_time) >= startOfToday;
  }).sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  // eng yaqin kelgusi, hali rad etilmagan bookingni ko'rsatamiz
  const latestOnlineApt = onlineAppointments.find((a) => !dismissedOnline.includes(a.id)) || null;
  const isOnlineAptDifferentDate = latestOnlineApt
    ? new Date(latestOnlineApt.start_time).toDateString() !== currentDate.toDateString()
    : false;
  const bannerDateLocale = language === 'uz' ? 'uz-UZ' : language === 'en' ? 'en-US' : 'ru-RU';

  return (
    <div className="h-full flex flex-col space-y-3">
      {/* Telegram / AI Online Booking Alert Banner */}
      {latestOnlineApt && isOnlineAptDifferentDate && (
        <div className="bg-gradient-to-r from-sky-500/10 via-blue-500/10 to-indigo-500/10 border border-sky-300 dark:border-sky-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs transition-all">
          <div className="flex items-center space-x-2.5">
            <span className="flex h-2.5 w-2.5 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sky-500"></span>
            </span>
            <span className="text-xs font-bold text-sky-900 dark:text-sky-200">
              {tr('calbanner.newViaTelegram')}
            </span>
            <span className="text-xs text-slate-700 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-white">
                {patients.find((p) => p.id === latestOnlineApt.patient)?.full_name || latestOnlineApt.patient_name || 'Muhammad Odilxonov'}
              </strong>{' '}
              —{' '}
              <span className="font-semibold text-blue-600 dark:text-sky-400">
                {new Date(latestOnlineApt.start_time).toLocaleDateString(bannerDateLocale, { day: 'numeric', month: 'long', year: 'numeric' })}
              </span>{' '}
              {tr('calbanner.atWord')}{' '}
              <span className="font-semibold text-blue-600 dark:text-sky-400">
                {new Date(latestOnlineApt.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>{' '}
              ({employees.find((e) => e.id === latestOnlineApt.doctor)?.full_name || latestOnlineApt.doctor_name || 'Dr. Alimov'})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setCurrentDate(new Date(latestOnlineApt.start_time)); dismissOnline(latestOnlineApt.id); }}
              className="px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer flex items-center space-x-1"
            >
              <span>{tr('calbanner.goToDate')}</span>
              <span>→</span>
            </button>
            <button
              onClick={() => dismissOnline(latestOnlineApt.id)}
              title={tr('calbanner.closeTitle')}
              className="w-6 h-6 flex items-center justify-center rounded-lg text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/40 transition cursor-pointer text-sm font-bold"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Calendar Grid + Side Waiting List Drawer */}
      <div className="flex-1 min-h-0 flex gap-3">
        <div className="flex-1 min-w-0 h-full">
          <CalendarGrid
            currentDate={currentDate}
            onDateChange={setCurrentDate}
            employees={displayEmployees}
            appointments={displayAppointments}
            onSelectAppointment={handleSelectAppointment}
            onSlotClick={handleSlotClick}
            onBlockTimeClick={handleBlockTimeClick}
            workplaces={displayWorkplaces}
            currentBranchId={currentBranchId}
            isWaitingOpen={isWaitingOpen}
            waitingCount={waitingItems.length}
            onToggleWaiting={() => setIsWaitingOpen((prev) => !prev)}
            isLoading={isInitialLoading}
            isWindowLoading={isWindowLoading}
            activeDateStrings={activeDateStrings}
            onViewRangeChange={handleViewRangeChange}
          />
        </div>

        <CalendarWaitingDrawer
          isOpen={isWaitingOpen}
          onClose={() => setIsWaitingOpen(false)}
          items={waitingItems}
          onChangeItems={updateWaitingItems}
          onlineAppointments={onlineAppointments}
          employees={displayEmployees}
          patients={patients}
          onBookFromWaiting={handleBookFromWaiting}
          onOpenOnlineAppointment={(apt) => {
            setCurrentDate(new Date(apt.start_time));
            setSelectedAppointment(apt);
            setIsPopoverOpen(true);
          }}
        />
      </div>

      {/* Appointment Popover matching Screenshot 1 & 2 */}
      {isPopoverOpen && selectedAppointment && (
        <AppointmentPopover
          appointment={selectedAppointment}
          patient={currentPatient}
          anchorRect={selectedCardRect}
          onClose={() => {
            setIsPopoverOpen(false);
            setSelectedCardRect(null);
          }}
          onStatusChange={handleStatusChange}
          onOpenBill={handleOpenBill}
          onEdit={handleEditAppointment}
          onDelete={handleDeleteAppointment}
          onAddConcurrent={handleAddConcurrent}
          canAddConcurrent={(() => {
            const s = new Date(selectedAppointment.start_time).getTime();
            return checkDoctorOverlapLimit(
              displayAppointments,
              selectedAppointment.doctor,
              s,
              s + 15 * 60000
            ).allowed;
          })()}
        />
      )}

      {/* Active Checkout & Work Order Modal matching Screenshot 4 */}
      {isActiveCheckoutOpen && selectedAppointment && (
        <ActiveCheckoutModal
          isOpen={isActiveCheckoutOpen}
          onClose={() => setIsActiveCheckoutOpen(false)}
          appointment={selectedAppointment}
          patient={currentPatient}
          onComplete={handleCheckoutComplete}
          onPreviewInvoice={handlePreviewInvoice}
          persistKey={selectedAppointment.patient || undefined}
          onClearAll={async () => {
            if (selectedAppointment) {
              await clinicApi.updateAppointment(selectedAppointment.id, {
                procedure: '',
                treatment_notes: '',
                price: 0
              });
              setAppointments(prev => prev.map(a => a.id === selectedAppointment.id ? { ...a, procedure: '', treatment_notes: '', price: 0 } : a));
              setSelectedAppointment(prev => prev ? { ...prev, procedure: '', treatment_notes: '', price: 0 } : null);
            }
          }}
          onRemoveItem={(item, reason) => {
            // Already logged and updated in-place by ActiveCheckoutModal
          }}
        />
      )}

      {/* Paid Invoice Modal matching Screenshot 3 */}
      {isInvoiceModalOpen && selectedAppointment && (
        <PaidInvoiceModal
          isOpen={isInvoiceModalOpen}
          onClose={() => setIsInvoiceModalOpen(false)}
          appointment={selectedAppointment}
          patient={currentPatient}
          items={invoiceData.items}
          paymentMethod={invoiceData.paymentMethod}
          isDebt={invoiceData.isDebt}
          totalAmount={invoiceData.totalAmount}
          paidAmount={invoiceData.paidAmount}
          discountAmount={invoiceData.discountAmount}
        />
      )}

      {/* New / Edit Appointment Modal */}
      <NewAppointmentModal
        isOpen={isNewAptModalOpen}
        onClose={() => {
          setIsNewAptModalOpen(false);
          setAppointmentToEdit(null);
          setWaitingPresetPatient(null);
          setWaitingPresetName('');
          setWaitingPresetPhone('');
          setWaitingPresetNote('');
          setBookingFromWaitingId(null);
        }}
        onSave={handleSaveNewAppointment}
        employees={displayEmployees}
        patients={patients}
        defaultDoctorId={slotDoctorId}
        defaultTime={slotTime}
        defaultDurationMinutes={slotDuration}
        selectedDate={dateParam}
        presetPatient={waitingPresetPatient}
        presetPatientName={waitingPresetName}
        presetPatientPhone={waitingPresetPhone}
        presetNote={waitingPresetNote}
        appointmentToEdit={appointmentToEdit}
        appointments={appointments}
        branchId={currentBranchId || undefined}
        branchName={currentBranch?.name || undefined}
      />

      {/* Block Time Modal matching Screenshot 1:1 */}
      <BlockTimeModal
        isOpen={isBlockTimeModalOpen}
        onClose={() => {
          setIsBlockTimeModalOpen(false);
          setAppointmentToUnblock(null);
        }}
        onSave={handleSaveBlockedTime}
        onDelete={handleDeleteBlockedTime}
        employees={displayEmployees}
        defaultDoctorId={blockDoctorId}
        defaultDate={dateParam}
        defaultStartTime={blockStartTime}
        defaultEndTime={blockEndTime}
        defaultDurationMinutes={blockDurationMinutes}
        existingAppointment={appointmentToUnblock}
      />
    </div>
  );
}
