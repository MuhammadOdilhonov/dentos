'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Appointment, Employee, NaryadCatalogItem, Patient } from '../lib/types';
import { clinicApi } from '../lib/api';
import { buildPatientMatcher } from '../lib/patientSearch';
import { softenCalendarColor } from '../lib/appointmentOverlap';
import { useI18n } from '../lib/i18n';
import {
  X,
  Search,
  ChevronDown,
  Users,
  Plus,
  Pencil,
  XCircle,
  Phone,
  Calendar as CalendarIcon,
  Check
} from 'lucide-react';

export interface WaitingListItem {
  id: number;
  patientId?: number;
  patientName: string;
  patientPhone?: string;
  note: string;
  doctorId?: number;
  doctorName?: string;
  preferredDate?: string; // YYYY-MM-DD
  serviceName?: string;
  createdAt: string; // ISO
}

export type WaitingSortMode = 'oldest' | 'custom' | 'visit_date' | 'newest';

interface CalendarWaitingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: WaitingListItem[];
  onChangeItems: (next: WaitingListItem[]) => void;
  onlineAppointments: Appointment[];
  employees: Employee[];
  patients: Patient[];
  onBookFromWaiting: (item: WaitingListItem) => void;
  onOpenOnlineAppointment: (apt: Appointment) => void;
}

export default function CalendarWaitingDrawer({
  isOpen,
  onClose,
  items,
  onChangeItems,
  onlineAppointments,
  employees,
  patients,
  onBookFromWaiting,
  onOpenOnlineAppointment
}: CalendarWaitingDrawerProps) {
  const { language } = useI18n();
  const L = (uz: string, ru: string, en: string) =>
    language === 'ru' ? ru : language === 'en' ? en : uz;

  const [activeTab, setActiveTab] = useState<'waiting' | 'online'>('waiting');
  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [sortMode, setSortMode] = useState<WaitingSortMode>('oldest');
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [filterDocId, setFilterDocId] = useState<number | 'all'>('all');
  const [isDocFilterOpen, setIsDocFilterOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Form fields
  const [patientQuery, setPatientQuery] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [formPhone, setFormPhone] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formDoctorId, setFormDoctorId] = useState<number | 'any'>('any');
  const [formDate, setFormDate] = useState('');
  const [formService, setFormService] = useState('');
  const [catalogServices, setCatalogServices] = useState<NaryadCatalogItem[]>([]);

  const sortRef = useRef<HTMLDivElement>(null);
  const docFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    clinicApi.getNaryadCatalog().then((s) => setCatalogServices(s || [])).catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setIsSortOpen(false);
      if (docFilterRef.current && !docFilterRef.current.contains(e.target as Node)) setIsDocFilterOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const doctors = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.role === 'doctor' ||
          ((e.role === 'deputy_director' || e.role === 'director') && Boolean(e.chair || e.specialty))
      ),
    [employees]
  );

  const patientSuggestions = useMemo(() => {
    if (!showForm || !patientQuery.trim() || selectedPatient) return [];
    const matcher = buildPatientMatcher(patientQuery);
    const out: Patient[] = [];
    for (let i = 0; i < patients.length; i++) {
      if (matcher(patients[i])) {
        out.push(patients[i]);
        if (out.length >= 12) break;
      }
    }
    return out;
  }, [showForm, patientQuery, patients, selectedPatient]);

  const resetForm = () => {
    setEditingId(null);
    setPatientQuery('');
    setSelectedPatient(null);
    setFormPhone('');
    setFormNote('');
    setFormDoctorId('any');
    setFormDate('');
    setFormService('');
  };

  const handleOpenAdd = () => {
    if (showForm) {
      setShowForm(false);
      resetForm();
    } else {
      resetForm();
      setShowForm(true);
    }
  };

  const handleEditItem = (item: WaitingListItem) => {
    const pat = item.patientId ? patients.find((p) => p.id === item.patientId) || null : null;
    setEditingId(item.id);
    setSelectedPatient(pat);
    setPatientQuery(item.patientName);
    setFormPhone(item.patientPhone || pat?.phone || '');
    setFormNote(item.note || '');
    setFormDoctorId(item.doctorId ?? 'any');
    setFormDate(item.preferredDate || '');
    setFormService(item.serviceName || '');
    setShowForm(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const pName = (selectedPatient?.full_name || patientQuery).trim();
    if (!pName) return;
    const docObj = formDoctorId !== 'any' ? doctors.find((d) => d.id === formDoctorId) : undefined;
    const phone = (selectedPatient?.phone || formPhone).trim();

    if (editingId !== null) {
      const next = items.map((it) =>
        it.id === editingId
          ? {
              ...it,
              patientId: selectedPatient?.id ?? it.patientId,
              patientName: pName,
              patientPhone: phone || undefined,
              note: formNote.trim(),
              doctorId: docObj?.id,
              doctorName: docObj?.full_name,
              preferredDate: formDate || undefined,
              serviceName: formService || undefined,
            }
          : it
      );
      onChangeItems(next);
    } else {
      const newItem: WaitingListItem = {
        id: Date.now(),
        patientId: selectedPatient?.id,
        patientName: pName,
        patientPhone: phone || undefined,
        note: formNote.trim(),
        doctorId: docObj?.id,
        doctorName: docObj?.full_name,
        preferredDate: formDate || undefined,
        serviceName: formService || undefined,
        createdAt: new Date().toISOString(),
      };
      onChangeItems([...items, newItem]);
    }
    setShowForm(false);
    resetForm();
  };

  const handleDeleteItem = (id: number) => {
    onChangeItems(items.filter((it) => it.id !== id));
  };

  const sortLabels: Record<WaitingSortMode, string> = {
    oldest: L('Eskilari oldin', 'Сначала старые', 'Oldest first'),
    custom: L('O‘z tartibim', 'Свой порядок', 'Custom order'),
    visit_date: L('Tashrif sanasi bo‘yicha', 'По дате визита', 'By visit date'),
    newest: L('Yangilari oldin', 'Сначала новые', 'Newest first'),
  };

  const filteredItems = useMemo(() => {
    let list = [...items];
    if (filterDocId !== 'all') {
      list = list.filter((it) => it.doctorId === filterDocId);
    }
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      list = list.filter(
        (it) =>
          it.patientName.toLowerCase().includes(q) ||
          (it.patientPhone || '').toLowerCase().includes(q) ||
          (it.note || '').toLowerCase().includes(q) ||
          (it.doctorName || '').toLowerCase().includes(q)
      );
    }
    if (sortMode === 'oldest') {
      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (sortMode === 'newest') {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortMode === 'visit_date') {
      list.sort((a, b) => (a.preferredDate || '9999-99-99').localeCompare(b.preferredDate || '9999-99-99'));
    }
    return list;
  }, [items, filterDocId, searchText, sortMode]);

  const dateLocale = language === 'ru' ? 'ru-RU' : language === 'en' ? 'en-US' : 'uz-UZ';
  const fmtShortDate = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' });
  };

  if (!isOpen) return null;

  return (
    <aside className="w-full sm:w-[375px] shrink-0 h-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg flex flex-col overflow-hidden select-none animate-in fade-in slide-in-from-right-4 duration-150">
      {/* 1. Top Tabs Bar: Kutish ro'yxati / Onlayn yozuvlar + Close */}
      <div className="px-4 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('waiting')}
            className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'waiting'
                ? 'border-blue-600 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>{L('Kutish ro‘yxati', 'Лист ожидания', 'Waiting list')}</span>
            <span className="text-[11px] font-mono text-slate-400">{items.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('online')}
            className={`pb-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'online'
                ? 'border-blue-600 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>{L('Onlayn yozuvlar', 'Онлайн записи', 'Online bookings')}</span>
            <span className="text-[11px] font-mono text-slate-400">{onlineAppointments.length}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 -mt-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {activeTab === 'waiting' ? (
        <>
          {/* 2. Filter / Sort / Add Bar */}
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 relative z-20">
            <button
              type="button"
              onClick={() => setShowSearch((prev) => !prev)}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                showSearch || searchText
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-sky-400'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title={L('Qidirish', 'Поиск', 'Search')}
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Sort Dropdown (Image 8) */}
            <div className="relative flex-1 min-w-0" ref={sortRef}>
              <button
                type="button"
                onClick={() => setIsSortOpen((prev) => !prev)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between gap-1 transition cursor-pointer"
              >
                <span className="truncate">{sortLabels[sortMode]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              {isSortOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-52 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-1 z-30">
                  {(['oldest', 'custom', 'visit_date', 'newest'] as WaitingSortMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setSortMode(mode);
                        setIsSortOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2 text-xs transition flex items-center justify-between cursor-pointer ${
                        sortMode === mode
                          ? 'font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-700/60'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                      }`}
                    >
                      <span>{sortLabels[mode]}</span>
                      {sortMode === mode && <Check className="w-3.5 h-3.5 text-blue-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Doctor Filter Dropdown */}
            <div className="relative" ref={docFilterRef}>
              <button
                type="button"
                onClick={() => setIsDocFilterOpen((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                  filterDocId !== 'all'
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700 text-blue-600 dark:text-sky-400'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[82px]">
                  {filterDocId === 'all'
                    ? L('Xodim', 'Сотрудник', 'Staff')
                    : (doctors.find((d) => d.id === filterDocId)?.full_name.split(' ')[0] || L('Xodim', 'Сотрудник', 'Staff'))}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
              </button>
              {isDocFilterOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-1 z-30 max-h-64 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterDocId('all');
                      setIsDocFilterOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between cursor-pointer ${
                      filterDocId === 'all' ? 'font-bold text-blue-600 bg-blue-50/50 dark:bg-blue-950/30' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                    }`}
                  >
                    <span>{L('Barcha xodimlar', 'Все сотрудники', 'All doctors')}</span>
                    {filterDocId === 'all' && <Check className="w-3.5 h-3.5" />}
                  </button>
                  {doctors.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setFilterDocId(d.id);
                        setIsDocFilterOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        filterDocId === d.id ? 'font-bold text-blue-600 bg-blue-50/50 dark:bg-blue-950/30' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: softenCalendarColor(d.color) }} />
                        <span className="truncate">{d.full_name}</span>
                      </span>
                      {filterDocId === d.id && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Blue + / x Toggle Button */}
            <button
              type="button"
              onClick={handleOpenAdd}
              className="w-8 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-xs transition shrink-0 cursor-pointer"
              title={showForm ? L('Yopish', 'Закрыть', 'Close') : L('Ro‘yxatga qo‘shish', 'Добавить в лист', 'Add to list')}
            >
              {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </button>
          </div>

          {showSearch && (
            <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <input
                type="text"
                autoFocus
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={L('Bemor, telefon yoki eslatma...', 'Пациент, телефон или заметка...', 'Patient, phone or note...')}
                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:border-blue-500"
              />
            </div>
          )}

          {/* 3. Scrollable Body: Inline Add/Edit Form + Waiting Cards */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {showForm && (
              <form
                onSubmit={handleSaveForm}
                className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
              >
                <div className="relative">
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                    {L('Bemor', 'Пациент', 'Patient')}
                  </label>
                  <input
                    type="text"
                    required
                    value={patientQuery}
                    onChange={(e) => {
                      setPatientQuery(e.target.value);
                      if (selectedPatient) setSelectedPatient(null);
                    }}
                    placeholder={L('F.I.O yoki telefon raqam', 'Имя Фамилия Отчество или Телефон', 'Full name or phone')}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
                  />
                  {patientSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-30 max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {patientSuggestions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedPatient(p);
                            setPatientQuery(p.full_name);
                            setFormPhone(p.phone || '');
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{p.full_name}</span>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">{p.phone}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!selectedPatient && (
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                      {L('Telefon (ixtiyoriy)', 'Телефон (необязательно)', 'Phone (optional)')}
                    </label>
                    <input
                      type="text"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="+998 90 123 45 67"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                    {L('Eslatma', 'Заметка', 'Note')}
                  </label>
                  <textarea
                    rows={3}
                    value={formNote}
                    onChange={(e) => setFormNote(e.target.value)}
                    placeholder={L('Muolaja yoki izoh yozing...', 'Комментарий или процедура...', 'Treatment or note...')}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-y"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                      {L('Xodim', 'Сотрудник', 'Doctor')}
                    </label>
                    <select
                      value={formDoctorId}
                      onChange={(e) => setFormDoctorId(e.target.value === 'any' ? 'any' : Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                    >
                      <option value="any">{L('Istalgan', 'Любой', 'Any')}</option>
                      {doctors.map((d) => (
                        <option key={d.id} value={d.id}>{d.full_name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                      {L('Qachon', 'Когда', 'When')}
                    </label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                    {L('Xizmat', 'Услуга', 'Service')}
                  </label>
                  <select
                    value={formService}
                    onChange={(e) => setFormService(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                  >
                    <option value="">{L('Tanlanmagan', 'Не выбрано', 'Not selected')}</option>
                    {catalogServices.map((srv) => (
                      <option key={srv.id} value={srv.name}>{srv.name}</option>
                    ))}
                  </select>
                </div>

                <p className="text-[11px] text-slate-400 leading-snug">
                  {L(
                    'Xodim, xizmat va sana — ixtiyoriy, ularni yozish paytida ham tanlash mumkin.',
                    'Сотрудник, услуга и дата — по желанию, их можно выбрать при записи.',
                    'Doctor, service and date are optional — you can pick them when booking.'
                  )}
                </p>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      resetForm();
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                  >
                    {L('Bekor qilish', 'Отмена', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    {editingId !== null
                      ? L('Saqlash', 'Сохранить', 'Save')
                      : L('Ro‘yxatga qo‘shish', 'Добавить в лист', 'Add to list')}
                  </button>
                </div>
              </form>
            )}

            {/* Cards List */}
            {filteredItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 space-y-2">
                <CalendarIcon className="w-8 h-8 mx-auto opacity-40" />
                <p>{L('Kutish ro‘yxati hozircha bo‘sh', 'Лист ожидания пуст', 'Waiting list is empty')}</p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const doc = item.doctorId ? doctors.find((d) => d.id === item.doctorId) : undefined;
                const tint = doc ? softenCalendarColor(doc.color || '#0EA5E9') : '#64748B';
                const parts = item.patientName.trim().split(/\s+/);
                const initials =
                  parts.length >= 2
                    ? `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase()
                    : (item.patientName.slice(0, 2) || 'B').toUpperCase();
                return (
                  <div
                    key={item.id}
                    style={{
                      backgroundColor: `${tint}26`,
                      borderColor: `${tint}55`,
                    }}
                    className="rounded-2xl border p-3.5 space-y-2 transition hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-black shrink-0 shadow-2xs"
                          style={{ backgroundColor: tint }}
                        >
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.patientName}</p>
                          {item.patientPhone && (
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">{item.patientPhone}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onBookFromWaiting(item)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold shadow-2xs transition cursor-pointer"
                        >
                          {L('Yozish', 'Записать', 'Book')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditItem(item)}
                          className="p-1 text-slate-500 hover:text-blue-600 rounded-md hover:bg-white/60 transition cursor-pointer"
                          title={L('Tahrirlash', 'Редактировать', 'Edit')}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1 text-slate-500 hover:text-rose-600 rounded-md hover:bg-white/60 transition cursor-pointer"
                          title={L('O‘chirish', 'Удалить', 'Remove')}
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                        {item.patientPhone && (
                          <a
                            href={`tel:${item.patientPhone.replace(/\s+/g, '')}`}
                            className="p-1 text-slate-500 hover:text-emerald-600 rounded-md hover:bg-white/60 transition"
                            title={item.patientPhone}
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {(doc?.full_name || item.doctorName || item.serviceName) && (
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {doc?.full_name || item.doctorName}
                        {(doc?.full_name || item.doctorName) && item.serviceName ? ' · ' : ''}
                        {item.serviceName}
                      </p>
                    )}

                    {item.note && (
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-pre-line leading-snug">
                        {item.note}
                      </p>
                    )}

                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {L('Ro‘yxatda', 'В листе с', 'Listed since')} {fmtShortDate(item.createdAt)}
                      {item.preferredDate ? ` • ${L('sanaga:', 'на', 'for')} ${fmtShortDate(item.preferredDate)}` : ''}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        /* Online / Telegram Bookings Tab */
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {onlineAppointments.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 space-y-2">
              <CalendarIcon className="w-8 h-8 mx-auto opacity-40" />
              <p>{L('Onlayn yozuvlar yo‘q', 'Нет онлайн записей', 'No online bookings')}</p>
            </div>
          ) : (
            onlineAppointments.map((apt) => {
              const dt = new Date(apt.start_time);
              const tStr = !isNaN(dt.getTime()) ? dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
              return (
                <div
                  key={apt.id}
                  className="rounded-2xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/50 dark:bg-sky-950/25 p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">{apt.patient_name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {apt.doctor_name} · {fmtShortDate(apt.start_time)} {tStr}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenOnlineAppointment(apt)}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {L('Ko‘rish', 'Открыть', 'Open')}
                    </button>
                  </div>
                  {apt.treatment_notes && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">{apt.treatment_notes}</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
