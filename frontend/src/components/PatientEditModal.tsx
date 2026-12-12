'use client';

import React, { useState, useEffect } from 'react';
import { Patient } from '../lib/types';
import { clinicApi } from '../lib/api';
import { useI18n } from '../lib/i18n';
import PhoneInput from './PhoneInput';
import {
  X,
  Trash2,
  Calendar,
  Plus,
  Search,
  Check,
  Camera,
  ChevronDown
} from 'lucide-react';

interface PatientEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient?: Patient | null;
  mode?: 'edit' | 'create';
  onSave: (updated: Patient, profileRecord?: Record<string, any>) => void | Promise<void>;
  onDelete?: () => void;
}

export default function PatientEditModal({
  isOpen,
  onClose,
  patient = null,
  mode,
  onSave,
  onDelete
}: PatientEditModalProps) {
  const { language, tk } = useI18n();
  const isCreateMode = mode === 'create' || !patient?.id;

  const [activeTab, setActiveTab] = useState<'Основные' | 'Дополнительно' | 'Детали' | 'Объединение'>('Основные');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [clinicDoctors, setClinicDoctors] = useState<string[]>([]);
  const [showDoctorPicker, setShowDoctorPicker] = useState(false);

  // TAB 1: Основные
  const nameParts = (patient?.full_name || '').trim().split(/\s+/).filter(Boolean);
  const [lastName, setLastName] = useState(nameParts[0] || '');
  const [firstName, setFirstName] = useState(nameParts[1] || '');
  const [patronymic, setPatronymic] = useState(nameParts.slice(2).join(' ') || '');
  const [phone, setPhone] = useState(patient?.phone || '+998 ');
  const [extraPhone, setExtraPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState(patient?.notes || '');
  const [serviceLang, setServiceLang] = useState<'English' | 'Русский' | 'Узбекский'>(
    patient?.service_lang === 'ru' ? 'Русский' : patient?.service_lang === 'en' ? 'English' : 'Узбекский'
  );

  const [notifySms, setNotifySms] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyTg, setNotifyTg] = useState(true);
  const [notifyWa, setNotifyWa] = useState(false);

  const [doctors, setDoctors] = useState<string[]>([]);
  const [birthDate, setBirthDate] = useState(patient?.birth_date || '');
  const [source, setSource] = useState('');
  const [gender, setGender] = useState<'Мужчина' | 'Женщина'>(
    patient?.gender === 'Женщина' || patient?.gender === 'Ж' ? 'Женщина' : 'Мужчина'
  );
  const [selectedColor, setSelectedColor] = useState<string>(patient?.avatar_color || '#0f172a');

  // Palette matching media_1788615652463.png
  const colorPalette = [
    '#f472b6', '#d946ef', '#38bdf8', '#818cf8', '#a855f7', '#fb923c', '#fef08a', '#fecdd3', '#0f172a', '#312e81', '#ea580c', '#e11d48',
    '#2dd4bf', '#db2777', '#eab308', '#bae6fd', '#c4b5fd', '#854d0e', '#86efac', '#10b981', '#0d9488', '#84cc16', '#0284c7', '#06b6d4'
  ];

  // TAB 2: Дополнительно
  const [discount, setDiscount] = useState<string>(patient?.default_percent ? `${patient.default_percent}` : '');
  const [tags, setTags] = useState<string[]>(patient?.category_status ? [patient.category_status] : []);
  const [passportNumber, setPassportNumber] = useState('');
  const [passportIssued, setPassportIssued] = useState('');
  const [referredBy, setReferredBy] = useState('');
  const [isBlacklist, setIsBlacklist] = useState(false);
  const [enableGeneralSms, setEnableGeneralSms] = useState(false);
  const [enablePromo, setEnablePromo] = useState(false);

  // TAB 3: Детали (Questionnaire)
  const [hiv, setHiv] = useState<'положительный' | 'отрицательный' | 'Не проводилось'>('Не проводилось');
  const [hepC, setHepC] = useState<'положительный' | 'отрицательный' | 'Не проводилось'>('Не проводилось');
  const [pressure, setPressure] = useState<'Да' | 'Нет'>('Нет');
  const [asthma, setAsthma] = useState<'Да' | 'Нет'>('Нет');
  const [oncology, setOncology] = useState<'Да' | 'Нет'>('Нет');
  const [bloodClot, setBloodClot] = useState<'Да' | 'Нет'>('Нет');
  const [dizziness, setDizziness] = useState<'Да' | 'Нет'>('Нет');
  const [constantMeds, setConstantMeds] = useState('');
  const [dispensary, setDispensary] = useState('');
  const [stomaAllergy, setStomaAllergy] = useState<'Да' | 'Нет'>('Нет');
  const [stomaBleeding, setStomaBleeding] = useState<'Да' | 'Нет'>('Нет');
  const [stomaOther, setStomaOther] = useState('');
  const [jawClick, setJawClick] = useState<'Да' | 'Нет'>('Нет');

  // Allergies
  const [allAnesthetic, setAllAnesthetic] = useState<'Есть' | 'Нет'>('Нет');
  const [allAntibiotics, setAllAntibiotics] = useState<'Есть' | 'Нет'>('Нет');
  const [allIodine, setAllIodine] = useState<'Есть' | 'Нет'>('Нет');
  const [allPainkillers, setAllPainkillers] = useState<'Есть' | 'Нет'>('Нет');
  const [allPollen, setAllPollen] = useState<'Есть' | 'Нет'>('Нет');
  const [allFood, setAllFood] = useState<'Есть' | 'Нет'>('Нет');
  const [allFur, setAllFur] = useState<'Есть' | 'Нет'>('Нет');
  const [allOtherMeds, setAllOtherMeds] = useState('');
  const [allOtherSubstances, setAllOtherSubstances] = useState('');
  const [allAdditional, setAllAdditional] = useState('');

  // Somatic
  const [infarct, setInfarct] = useState<'Да, инсульт' | 'Да, инфаркт' | 'Нет'>('Нет');
  const [myocardium, setMyocardium] = useState<'Стоит' | 'Нет'>('Нет');
  const [diabetes, setDiabetes] = useState<'Да' | 'Нет'>('Нет');
  const [ent, setEnt] = useState<'Да' | 'Нет'>('Нет');
  const [tuberculosis, setTuberculosis] = useState<'Да' | 'Нет'>('Нет');
  const [pacemaker, setPacemaker] = useState<'Установлен' | 'Нет'>('Нет');
  const [bloodGroup, setBloodGroup] = useState('');
  const [healthComplaints, setHealthComplaints] = useState<'Да' | 'Нет'>('Нет');
  const [healthNotes, setHealthNotes] = useState('');

  // Women's block
  const [womenDate, setWomenDate] = useState('');
  const [womenCycle, setWomenCycle] = useState<'Да' | 'Нет'>('Нет');
  const [womenContraception, setWomenContraception] = useState<'Да' | 'Нет'>('Нет');
  const [womenPregnant, setWomenPregnant] = useState<'Да' | 'Нет'>('Нет');
  const [womenFeeding, setWomenFeeding] = useState<'Да' | 'Нет'>('Нет');
  const [womenNotes, setWomenNotes] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('Основные');
    setSaveError(null);
    setShowDoctorPicker(false);

    clinicApi.getEmployees().then((emps) => {
      const names = (emps || [])
        .filter((e) => e.role === 'doctor' || e.role === 'director' || e.role === 'deputy_director')
        .map((e) => e.full_name)
        .filter(Boolean);
      setClinicDoctors(names);
    }).catch(() => {});

    if (isCreateMode || !patient) {
      setLastName('');
      setFirstName('');
      setPatronymic('');
      setPhone('+998 ');
      setExtraPhone('');
      setEmail('');
      setAddress('');
      setServiceLang('Узбекский');
      setNotifySms(false);
      setNotifyEmail(true);
      setNotifyTg(true);
      setNotifyWa(false);
      setDoctors([]);
      setBirthDate('');
      setSource('');
      setGender('Мужчина');
      setSelectedColor('#0f172a');
      setDiscount('');
      setTags([]);
      setPassportNumber('');
      setPassportIssued('');
      setReferredBy('');
      setIsBlacklist(false);
      setEnableGeneralSms(false);
      setEnablePromo(false);
      setHiv('Не проводилось');
      setHepC('Не проводилось');
      setPressure('Нет');
      setAsthma('Нет');
      setOncology('Нет');
      setBloodClot('Нет');
      setDizziness('Нет');
      setConstantMeds('');
      setDispensary('');
      setStomaAllergy('Нет');
      setStomaBleeding('Нет');
      setStomaOther('');
      setJawClick('Нет');
      setAllAnesthetic('Нет');
      setAllAntibiotics('Нет');
      setAllIodine('Нет');
      setAllPainkillers('Нет');
      setAllPollen('Нет');
      setAllFood('Нет');
      setAllFur('Нет');
      setAllOtherMeds('');
      setAllOtherSubstances('');
      setAllAdditional('');
      setInfarct('Нет');
      setMyocardium('Нет');
      setDiabetes('Нет');
      setEnt('Нет');
      setTuberculosis('Нет');
      setPacemaker('Нет');
      setBloodGroup('');
      setHealthComplaints('Нет');
      setHealthNotes('');
      setWomenDate('');
      setWomenCycle('Нет');
      setWomenContraception('Нет');
      setWomenPregnant('Нет');
      setWomenFeeding('Нет');
      setWomenNotes('');
      return;
    }

    const parts = (patient.full_name || '').trim().split(/\s+/).filter(Boolean);
    setLastName(parts[0] || '');
    setFirstName(parts[1] || '');
    setPatronymic(parts.slice(2).join(' ') || '');
    setPhone(patient.phone || '+998 ');
    setExtraPhone('');
    setEmail('');
    setDoctors([]);
    setSource('');
    setNotifySms(false);
    setNotifyEmail(true);
    setNotifyTg(true);
    setNotifyWa(false);
    setBirthDate(patient.birth_date || '');
    setGender(patient.gender === 'Женщина' || patient.gender === 'Ж' ? 'Женщина' : 'Мужчина');
    setSelectedColor(patient.avatar_color || '#0f172a');
    setServiceLang(
      patient.service_lang === 'ru' ? 'Русский' : patient.service_lang === 'en' ? 'English' : 'Узбекский'
    );
    setDiscount(patient.default_percent ? `${patient.default_percent}` : '');
    setTags(patient.category_status ? [patient.category_status] : []);
    setAddress(patient.notes || '');
    setPassportNumber('');
    setPassportIssued('');
    setReferredBy('');
    setIsBlacklist(false);
    setEnableGeneralSms(false);
    setEnablePromo(false);

    let cancelled = false;
    clinicApi.getPatientProfileRecord(patient.id).then((rec) => {
      if (cancelled || !rec) return;
      if (typeof rec.lastName === 'string') setLastName(rec.lastName);
      if (typeof rec.firstName === 'string') setFirstName(rec.firstName);
      if (typeof rec.patronymic === 'string') setPatronymic(rec.patronymic);
      if (typeof rec.extraPhone === 'string') setExtraPhone(rec.extraPhone);
      if (typeof rec.email === 'string') setEmail(rec.email);
      if (typeof rec.address === 'string') setAddress(rec.address);
      if (Array.isArray(rec.doctors)) setDoctors(rec.doctors);
      if (typeof rec.source === 'string') setSource(rec.source);
      if (typeof rec.avatarColor === 'string') setSelectedColor(rec.avatarColor);
      if (typeof rec.notifySms === 'boolean') setNotifySms(rec.notifySms);
      if (typeof rec.notifyEmail === 'boolean') setNotifyEmail(rec.notifyEmail);
      if (typeof rec.notifyTg === 'boolean') setNotifyTg(rec.notifyTg);
      if (typeof rec.notifyWa === 'boolean') setNotifyWa(rec.notifyWa);
      if (typeof rec.discount === 'string') setDiscount(rec.discount);
      if (Array.isArray(rec.tags)) setTags(rec.tags);
      if (typeof rec.passportNumber === 'string') setPassportNumber(rec.passportNumber);
      if (typeof rec.passportIssued === 'string') setPassportIssued(rec.passportIssued);
      if (typeof rec.referredBy === 'string') setReferredBy(rec.referredBy);
      if (typeof rec.isBlacklist === 'boolean') setIsBlacklist(rec.isBlacklist);
      if (typeof rec.enableGeneralSms === 'boolean') setEnableGeneralSms(rec.enableGeneralSms);
      if (typeof rec.enablePromo === 'boolean') setEnablePromo(rec.enablePromo);

      const q = rec.questionnaire;
      if (q && typeof q === 'object') {
        if (q.hiv) setHiv(q.hiv);
        if (q.hepC) setHepC(q.hepC);
        if (q.pressure) setPressure(q.pressure);
        if (q.asthma) setAsthma(q.asthma);
        if (q.oncology) setOncology(q.oncology);
        if (q.bloodClot) setBloodClot(q.bloodClot);
        if (q.dizziness) setDizziness(q.dizziness);
        if (typeof q.constantMeds === 'string') setConstantMeds(q.constantMeds);
        if (typeof q.dispensary === 'string') setDispensary(q.dispensary);
        if (q.stomaAllergy) setStomaAllergy(q.stomaAllergy);
        if (q.stomaBleeding) setStomaBleeding(q.stomaBleeding);
        if (typeof q.stomaOther === 'string') setStomaOther(q.stomaOther);
        if (q.jawClick) setJawClick(q.jawClick);
        if (q.allAnesthetic) setAllAnesthetic(q.allAnesthetic);
        if (q.allAntibiotics) setAllAntibiotics(q.allAntibiotics);
        if (q.allIodine) setAllIodine(q.allIodine);
        if (q.allPainkillers) setAllPainkillers(q.allPainkillers);
        if (q.allPollen) setAllPollen(q.allPollen);
        if (q.allFood) setAllFood(q.allFood);
        if (q.allFur) setAllFur(q.allFur);
        if (typeof q.allOtherMeds === 'string') setAllOtherMeds(q.allOtherMeds);
        if (typeof q.allOtherSubstances === 'string') setAllOtherSubstances(q.allOtherSubstances);
        if (typeof q.allAdditional === 'string') setAllAdditional(q.allAdditional);
        if (q.infarct) setInfarct(q.infarct);
        if (q.myocardium) setMyocardium(q.myocardium);
        if (q.diabetes) setDiabetes(q.diabetes);
        if (q.ent) setEnt(q.ent);
        if (q.tuberculosis) setTuberculosis(q.tuberculosis);
        if (q.pacemaker) setPacemaker(q.pacemaker);
        if (typeof q.bloodGroup === 'string') setBloodGroup(q.bloodGroup);
        if (q.healthComplaints) setHealthComplaints(q.healthComplaints);
        if (typeof q.healthNotes === 'string') setHealthNotes(q.healthNotes);
        if (typeof q.womenDate === 'string') setWomenDate(q.womenDate);
        if (q.womenCycle) setWomenCycle(q.womenCycle);
        if (q.womenContraception) setWomenContraception(q.womenContraception);
        if (q.womenPregnant) setWomenPregnant(q.womenPregnant);
        if (q.womenFeeding) setWomenFeeding(q.womenFeeding);
        if (typeof q.womenNotes === 'string') setWomenNotes(q.womenNotes);
      }
    }).catch(() => {});

    return () => { cancelled = true; };
  }, [isOpen, patient, isCreateMode]);

  // TAB 4: Объединение (birlashtirish) — HAQIQIY: backenddan dublikatlarni oladi
  const [searchMerge, setSearchMerge] = useState('');
  const [mergeCandidates, setMergeCandidates] = useState<{ id: number; name: string; phone: string; balance: number; birth_date: string; source: string; ledger_count: number; match: 'phone' | 'name' }[]>([]);
  // Belgilangan dublikatlar (checkbox — bir nechta tanlanadi, hammasi birlashtiriladi)
  const [selectedMergeIds, setSelectedMergeIds] = useState<number[]>([]);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeBusy, setMergeBusy] = useState(false);

  // Birlashtirish tabi ochilganda nomzodlarni yuklaymiz
  useEffect(() => {
    if (!isOpen || activeTab !== 'Объединение' || !patient?.id) return;
    setMergeLoading(true);
    clinicApi.getMergeCandidates(patient.id)
      .then((res) => { setMergeCandidates(res?.candidates || []); })
      .catch(() => { setMergeCandidates([]); })
      .finally(() => setMergeLoading(false));
  }, [isOpen, activeTab, patient?.id]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setSaveError(null);
    const lName = lastName.trim();
    const fName = firstName.trim();
    const patName = patronymic.trim();
    if (!lName && !fName) {
      setSaveError(language === 'ru' ? 'Введите фамилию и имя пациента.' : 'Familiya va ismni kiriting.');
      setActiveTab('Основные');
      return;
    }
    const cleanPhoneDigits = (phone || '').replace(/\D/g, '');
    if (cleanPhoneDigits.length < 7) {
      setSaveError(language === 'ru' ? 'Введите корректный номер телефона.' : 'To‘g‘ri telefon raqamini kiriting.');
      setActiveTab('Основные');
      return;
    }

    const fullName = [lName, fName, patName].filter(Boolean).join(' ');
    const svcLang: 'uz' | 'ru' | 'en' = serviceLang === 'Узбекский' ? 'uz' : serviceLang === 'English' ? 'en' : 'ru';
    const parsedPercent = discount ? (parseInt(discount.replace(/[^0-9]/g, ''), 10) || null) : null;
    const validBirthDate = birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? birthDate : undefined;

    const dossierPayload = {
      lastName: lName,
      firstName: fName,
      patronymic: patName,
      extraPhone: extraPhone.trim(),
      email: email.trim(),
      address: address.trim(),
      doctors,
      source: source.trim(),
      avatarColor: selectedColor,
      notifySms,
      notifyEmail,
      notifyTg,
      notifyWa,
      discount: discount.trim(),
      tags,
      passportNumber: passportNumber.trim(),
      passportIssued: passportIssued.trim(),
      referredBy: referredBy.trim(),
      isBlacklist,
      enableGeneralSms,
      enablePromo,
      questionnaire: {
        hiv,
        hepC,
        pressure,
        asthma,
        oncology,
        bloodClot,
        dizziness,
        constantMeds,
        dispensary,
        stomaAllergy,
        stomaBleeding,
        stomaOther,
        jawClick,
        allAnesthetic,
        allAntibiotics,
        allIodine,
        allPainkillers,
        allPollen,
        allFood,
        allFur,
        allOtherMeds,
        allOtherSubstances,
        allAdditional,
        infarct,
        myocardium,
        diabetes,
        ent,
        tuberculosis,
        pacemaker,
        bloodGroup,
        healthComplaints,
        healthNotes,
        womenDate,
        womenCycle,
        womenContraception,
        womenPregnant,
        womenFeeding,
        womenNotes,
      },
    };

    const patientPayload: Partial<Patient> = {
      full_name: fullName,
      phone: phone.trim(),
      gender,
      ...(validBirthDate ? { birth_date: validBirthDate } : {}),
      notes: address.trim(),
      category_status: tags[0] || patient?.category_status || 'Первичный',
      avatar_color: selectedColor,
      service_lang: svcLang,
      default_percent: parsedPercent,
    };

    setIsSaving(true);
    try {
      if (isCreateMode || !patient?.id) {
        await onSave(patientPayload as Patient, dossierPayload);
        onClose();
        return;
      }

      const updatedData: Patient = {
        ...patient,
        ...patientPayload,
        full_name: fullName || patient.full_name,
        phone: phone.trim() || patient.phone,
      };
      await clinicApi.updatePatient(patient.id, patientPayload);
      clinicApi.savePatientProfileRecord(patient.id, dossierPayload);
      await onSave(updatedData, dossierPayload);
      onClose();
    } catch (e: any) {
      setSaveError(e?.message || (language === 'ru' ? 'Не удалось сохранить изменения.' : 'Ma’lumotlarni saqlab bo‘lmadi.'));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleMergeId = (id: number) => {
    setSelectedMergeIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const handleMergeAction = async () => {
    if (!patient || selectedMergeIds.length === 0) return;
    const names = mergeCandidates.filter((c) => selectedMergeIds.includes(c.id)).map((c) => c.name).join(', ');
    const sumBalance = mergeCandidates.filter((c) => selectedMergeIds.includes(c.id)).reduce((s, c) => s + c.balance, 0) + Number(patient.balance || 0);
    if (!confirm(
      `${selectedMergeIds.length} ta yozuv "${patient.full_name}" bilan BIRLASHTIRILADI (qaytarib bo'lmaydi):\n\n${names}\n\n` +
      `Barcha tarix (qabullar, to'lovlar, Excel-tarix) shu bemorга ko'chadi.\nYangi balans: ${sumBalance.toLocaleString()} so'm.\n\nDavom etamizmi?`
    )) return;
    setMergeBusy(true);
    try {
      const res = await clinicApi.mergePatients(patient.id, selectedMergeIds);
      alert(`✅ ${res.merged_count} ta yozuv birlashtirildi. Yangi balans: ${res.new_balance.toLocaleString()} so'm.`);
      // Birlashtirilgan yozuvlarni ro'yxatdan olib tashlaymiz
      setMergeCandidates((prev) => prev.filter((c) => !selectedMergeIds.includes(c.id)));
      setSelectedMergeIds([]);
      // Yangilangan balansni ota komponentga yetkazamiz
      onSave({ ...patient, balance: res.new_balance } as Patient);
    } catch (e: any) {
      alert(e?.message || 'Birlashtirishda xatolik.');
    } finally {
      setMergeBusy(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-5xl my-auto shadow-2xl flex flex-col max-h-[92vh] overflow-hidden border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 transition-colors"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850">
          <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">{tk('patient')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Tabs Bar */}
        <div className="flex items-center space-x-6 px-6 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold bg-white dark:bg-slate-900">
          {(isCreateMode
            ? (['Основные', 'Дополнительно', 'Детали'] as const)
            : (['Основные', 'Дополнительно', 'Детали', 'Объединение'] as const)
          ).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`py-3 transition border-b-2 cursor-pointer ${
                activeTab === tab
                  ? 'border-blue-600 text-blue-600 dark:text-sky-400 font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              {tab === 'Основные'
                ? tk('general')
                : tab === 'Дополнительно'
                ? tk('additional')
                : tab === 'Детали'
                ? tk('details')
                : tk('merge')}
            </button>
          ))}
        </div>

        {/* Modal Body (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: ОСНОВНЫЕ (media_1788615652463.png) */}
          {activeTab === 'Основные' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('last_name')}</label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-blue-400 rounded-xl outline-none focus:ring-2 focus:ring-blue-400/20"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('patronymic')}</label>
                  <input
                    type="text"
                    placeholder="Прим.: Андреевич"
                    value={patronymic}
                    onChange={(e) => setPatronymic(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('additional_2')}</label>
                  <PhoneInput
                    value={extraPhone}
                    onChange={setExtraPhone}
                    className="w-full border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('address')}</label>
                  <textarea
                    rows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none focus:border-blue-500 resize-none"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('service_language')}</label>
                  <div className="flex items-center space-x-4 pt-1">
                    {(['English', 'Русский', 'Узбекский'] as const).map((lang) => (
                      <label key={lang} className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                        <input
                          type="radio"
                          name="serviceLang"
                          checked={serviceLang === lang}
                          onChange={() => setServiceLang(lang)}
                          className="text-blue-600 focus:ring-blue-500"
                        />
                        <span>{lang}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('notification_channels')}</label>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={notifySms}
                        onChange={(e) => setNotifySms(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>SMS сообщения</span>
                    </label>

                    <label className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={notifyEmail}
                        onChange={(e) => setNotifyEmail(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>Email</span>
                    </label>

                    <label className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={notifyTg}
                        onChange={(e) => setNotifyTg(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>Telegram</span>
                    </label>

                    <label className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={notifyWa}
                        onChange={(e) => setNotifyWa(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>Whatsapp</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('first_name')}</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('phone')}</label>
                  <PhoneInput
                    required
                    value={phone}
                    onChange={setPhone}
                    className="w-full border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800 font-semibold"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    {tk('staff_3').replace('*', '')}
                  </label>
                  <div className="relative p-2 bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-wrap items-center gap-1.5 min-h-[42px]">
                    {doctors.map((doc) => (
                      <span
                        key={doc}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 text-[11px] font-medium"
                      >
                        <span>{doc}</span>
                        <button
                          type="button"
                          onClick={() => setDoctors(doctors.filter((d) => d !== doc))}
                          className="hover:text-sky-950"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowDoctorPicker((prev) => !prev)}
                      className="text-slate-500 hover:text-blue-600 text-xs px-1 cursor-pointer font-semibold"
                    >
                      + {language === 'ru' ? 'Добавить' : 'Qo‘shish'}
                    </button>
                    {showDoctorPicker && (
                      <div className="absolute left-0 top-full mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-20 p-1.5 max-h-44 overflow-y-auto">
                        {clinicDoctors.filter((d) => !doctors.includes(d)).length === 0 ? (
                          <p className="text-[11px] text-slate-400 px-2 py-1.5">
                            {language === 'ru' ? 'Нет доступных врачей' : 'Boshqa shifokor yo‘q'}
                          </p>
                        ) : (
                          clinicDoctors
                            .filter((d) => !doctors.includes(d))
                            .map((d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => {
                                  setDoctors([...doctors, d]);
                                  setShowDoctorPicker(false);
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                              >
                                {d}
                              </button>
                            ))
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('birth_date')}</label>
                    <div className="relative">
                      <input
                        type="date"
                        value={birthDate}
                        onChange={(e) => setBirthDate(e.target.value)}
                        className="w-full p-2 bg-slate-50/50 border border-slate-200 rounded-xl outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('source')}</label>
                    <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50">
                      <select
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                        className="flex-1 p-2 bg-transparent outline-none"
                      >
                        <option value="">{tk('not_specified')}</option>
                        <option value="Instagram">Instagram</option>
                        <option value="Рекомендация">Рекомендация</option>
                        <option value="Telegram">Telegram</option>
                        <option value="Вывеска">Вывеска / Проходил мимо</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const s = prompt('Новый источник:');
                          if (s) setSource(s);
                        }}
                        className="px-2 py-2 text-slate-400 hover:text-slate-600 border-l"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">{tk('gender')}</label>
                    <div className="flex items-center space-x-3 pt-2">
                      <label className="flex items-center space-x-1 cursor-pointer font-medium text-slate-700">
                        <input
                          type="radio"
                          name="gender"
                          checked={gender === 'Мужчина'}
                          onChange={() => setGender('Мужчина')}
                          className="text-blue-600"
                        />
                        <span>{tk('male')}</span>
                      </label>
                      <label className="flex items-center space-x-1 cursor-pointer font-medium text-slate-700">
                        <input
                          type="radio"
                          name="gender"
                          checked={gender === 'Женщина'}
                          onChange={() => setGender('Женщина')}
                          className="text-blue-600"
                        />
                        <span>{tk('female')}</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-2">{tk('patient_card_colour_logo')}</label>
                  <div className="grid grid-cols-12 gap-1.5 p-2 bg-slate-50/50 border border-slate-200 rounded-xl">
                    {colorPalette.map((clr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedColor(clr)}
                        style={{ backgroundColor: clr }}
                        className="w-6 h-6 rounded-md transition hover:scale-110 flex items-center justify-center shadow-2xs"
                      >
                        {selectedColor === clr && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ДОПОЛНИТЕЛЬНО (media_1788615654934.png) */}
          {activeTab === 'Дополнительно' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Скидка</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none"
                    />
                    <span className="absolute right-3 top-2.5 text-slate-400 font-bold">%</span>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Тэги</label>
                  <div className="relative">
                    <select
                      value={tags[0] || ''}
                      onChange={(e) => setTags(e.target.value ? [e.target.value] : [])}
                      className="w-full p-2.5 bg-slate-50/50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none"
                    >
                      <option value="">Tanlanmagan</option>
                      <option value="Первичный">Первичный</option>
                      <option value="Постоянный">Постоянный</option>
                      <option value="VIP">VIP клиент</option>
                      <option value="Имплантация">Имплантация</option>
                      <option value="Брекеты / Ортодонтия">Брекеты / Ортодонтия</option>
                      <option value="Сложный случай">Сложный случай</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Номер паспорта</label>
                  <input
                    type="text"
                    placeholder="AA 1234567"
                    value={passportNumber}
                    onChange={(e) => setPassportNumber(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Паспорт выдан</label>
                  <input
                    type="text"
                    placeholder="Кем и когда выдан документ..."
                    value={passportIssued}
                    onChange={(e) => setPassportIssued(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => alert('Загрузить фото пациента')}
                    className="px-4 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl font-bold text-slate-700 flex items-center space-x-1.5 transition"
                  >
                    <Camera className="w-4 h-4 text-slate-400" />
                    <span>Указать фото</span>
                  </button>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Пришел от:</label>
                  <input
                    type="text"
                    placeholder="Прим.: Валентин"
                    value={referredBy}
                    onChange={(e) => setReferredBy(e.target.value)}
                    className="w-full p-2.5 bg-slate-50/50 border border-slate-200 rounded-xl outline-none"
                  />
                </div>

                {/* Switch 1: В черный список */}
                <div className="p-3 bg-slate-50/50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900">В черный список</h4>
                    <p className="text-[11px] text-slate-500">
                      Добавьте в черный список сомнительных или пациентов часто пропускающих процедуры
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBlacklist}
                      onChange={(e) => setIsBlacklist(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-500"></div>
                  </label>
                </div>

                {/* Switch 2: Включить общие СМС уведомления */}
                <div className="p-3 bg-slate-50/50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900">Включить общие СМС уведомления</h4>
                    <p className="text-[11px] text-slate-500">Пациент будет получать уведомления о записях</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableGeneralSms}
                      onChange={(e) => setEnableGeneralSms(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>

                {/* Switch 3: Включить промо нотификации */}
                <div className="p-3 bg-slate-50/50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900">Включить промо нотификации</h4>
                    <p className="text-[11px] text-slate-500">
                      Пациент будет получать сообщения о промо акциях и других событиях
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enablePromo}
                      onChange={(e) => setEnablePromo(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ДЕТАЛИ (media_1788615660851.png - Medical Questionnaire) */}
          {activeTab === 'Детали' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-[11px]">
              {/* Left Column: General Medical History */}
              <div className="space-y-4">
                <h4 className="font-bold text-xs text-slate-900 pb-1 border-b">Ответьте на вопросы:</h4>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Проводилось ли исследование на ВИЧ (СПИД)?</p>
                  <div className="flex items-center space-x-3 text-slate-600">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="hiv" checked={hiv === 'положительный'} onChange={() => setHiv('положительный')} />
                      <span>Проводилось: положительный</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="hiv" checked={hiv === 'отрицательный'} onChange={() => setHiv('отрицательный')} />
                      <span>Проводилось: отрицательный</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="hiv" checked={hiv === 'Не проводилось'} onChange={() => setHiv('Не проводилось')} />
                      <span>Не проводилось</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Проводилось ли исследование на Гепатит C?</p>
                  <div className="flex items-center space-x-3 text-slate-600">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="hepC" checked={hepC === 'положительный'} onChange={() => setHepC('положительный')} />
                      <span>Проводилось: положительный</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="hepC" checked={hepC === 'отрицательный'} onChange={() => setHepC('отрицательный')} />
                      <span>Проводилось: отрицательный</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="hepC" checked={hepC === 'Не проводилось'} onChange={() => setHepC('Не проводилось')} />
                      <span>Не проводилось</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Бывает ли у Вас повышенное или пониженное артериальное давление?</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="pressure" checked={pressure === 'Да'} onChange={() => setPressure('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="pressure" checked={pressure === 'Нет'} onChange={() => setPressure('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Бронхиальная астма:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="asthma" checked={asthma === 'Да'} onChange={() => setAsthma('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="asthma" checked={asthma === 'Нет'} onChange={() => setAsthma('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Онкология и др. заболевания нервной системы:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="oncology" checked={oncology === 'Да'} onChange={() => setOncology('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="oncology" checked={oncology === 'Нет'} onChange={() => setOncology('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Нарушения свертываемости крови:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="bloodClot" checked={bloodClot === 'Да'} onChange={() => setBloodClot('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="bloodClot" checked={bloodClot === 'Нет'} onChange={() => setBloodClot('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Постоянно или периодически принимаете лекарственные средства:</p>
                  <input
                    type="text"
                    placeholder="Enter field label"
                    value={constantMeds}
                    onChange={(e) => setConstantMeds(e.target.value)}
                    className="w-full p-2 bg-slate-50 border rounded-lg outline-none"
                  />
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Состоите на учете в лечебных учреждениях по поводу:</p>
                  <input
                    type="text"
                    placeholder="Enter field label"
                    value={dispensary}
                    onChange={(e) => setDispensary(e.target.value)}
                    className="w-full p-2 bg-slate-50 border rounded-lg outline-none"
                  />
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">При прохождении лечения в прошлом были аллергические реакции:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="stomaAllergy" checked={stomaAllergy === 'Да'} onChange={() => setStomaAllergy('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="stomaAllergy" checked={stomaAllergy === 'Нет'} onChange={() => setStomaAllergy('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Наличие болей и щелканья в нижнечелюстном суставе:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="jawClick" checked={jawClick === 'Да'} onChange={() => setJawClick('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="jawClick" checked={jawClick === 'Нет'} onChange={() => setJawClick('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Column: Allergies & Women */}
              <div className="space-y-4">
                <h4 className="font-bold text-xs text-slate-900 pb-1 border-b">Аллергические реакции:</h4>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Аллергические реакции на местные анестетики:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allAnesthetic" checked={allAnesthetic === 'Есть'} onChange={() => setAllAnesthetic('Есть')} />
                      <span>Есть</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allAnesthetic" checked={allAnesthetic === 'Нет'} onChange={() => setAllAnesthetic('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Аллергические реакции на антибиотики:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allAntibiotics" checked={allAntibiotics === 'Есть'} onChange={() => setAllAntibiotics('Есть')} />
                      <span>Есть</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allAntibiotics" checked={allAntibiotics === 'Нет'} onChange={() => setAllAntibiotics('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Аллергические реакции на препараты йода:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allIodine" checked={allIodine === 'Есть'} onChange={() => setAllIodine('Есть')} />
                      <span>Есть</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allIodine" checked={allIodine === 'Нет'} onChange={() => setAllIodine('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Аллергические реакции на обезболивающие препараты:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allPainkillers" checked={allPainkillers === 'Есть'} onChange={() => setAllPainkillers('Есть')} />
                      <span>Есть</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="allPainkillers" checked={allPainkillers === 'Нет'} onChange={() => setAllPainkillers('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Аллергические реакции на другие лекарства (указать):</p>
                  <input
                    type="text"
                    placeholder="Enter field label"
                    value={allOtherMeds}
                    onChange={(e) => setAllOtherMeds(e.target.value)}
                    className="w-full p-2 bg-slate-50 border rounded-lg outline-none"
                  />
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Дополнительно хочу указать следующее:</p>
                  <textarea
                    rows={2}
                    placeholder="Enter field label"
                    value={allAdditional}
                    onChange={(e) => setAllAdditional(e.target.value)}
                    className="w-full p-2 bg-slate-50 border rounded-lg outline-none resize-none"
                  />
                </div>

                {/* For women block */}
                <h4 className="font-bold text-xs text-slate-900 pt-3 pb-1 border-b">Для женщин:</h4>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Дата начала (или если климактерический период):</p>
                  <input
                    type="text"
                    placeholder="Enter field label"
                    value={womenDate}
                    onChange={(e) => setWomenDate(e.target.value)}
                    className="w-full p-2 bg-slate-50 border rounded-lg outline-none"
                  />
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Беременны ли Вы:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="womenPregnant" checked={womenPregnant === 'Да'} onChange={() => setWomenPregnant('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="womenPregnant" checked={womenPregnant === 'Нет'} onChange={() => setWomenPregnant('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-slate-700 mb-1">Кормите ли Вы грудью:</p>
                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="womenFeeding" checked={womenFeeding === 'Да'} onChange={() => setWomenFeeding('Да')} />
                      <span>Да</span>
                    </label>
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="womenFeeding" checked={womenFeeding === 'Нет'} onChange={() => setWomenFeeding('Нет')} />
                      <span>Нет</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ОБЪЕДИНЕНИЕ (media_1788615685779.png) */}
          {!isCreateMode && patient && activeTab === 'Объединение' && (() => {
            const filtered = mergeCandidates.filter((c) => !searchMerge || c.name.toLowerCase().includes(searchMerge.toLowerCase()) || c.phone.includes(searchMerge));
            const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
            const selectedCands = mergeCandidates.filter((c) => selectedMergeIds.includes(c.id));
            const newBalance = selectedCands.reduce((s, c) => s + c.balance, 0) + Number(patient.balance || 0);
            // Nechta yozuv = joriy (1) + hammasi topilgan
            const totalAccounts = mergeCandidates.length + 1;
            return (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Bir xil shaxsга tegishli alohida yozuvlarni (dublikat) <b>bittaga birlashtiring</b>. Barcha tarix —
                qabullar, to'lovlar, Excel'dan yuklangan qarz tarixi — shu bemorга ko'chadi, balanslar qo'shiladi.
                Bu amalni <b>qaytarib bo'lmaydi</b>.
              </p>

              {/* Nechta yozuv ochilgani haqida ogohlantirish */}
              {totalAccounts > 1 && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-xs">
                  <span className="text-base leading-none">⚠️</span>
                  <span>Bu shaxs uchun <b>{totalAccounts} ta alohida yozuv</b> topildi (1 ta shu sahifa + {mergeCandidates.length} ta boshqa). Ehtimol bir odam bir necha marta kiritilgan — birlashtiring.</span>
                </div>
              )}

              {/* Joriy (saqlanadigan) yozuv */}
              <div className="p-3 rounded-xl border-2 border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs">{initialsOf(patient.full_name)}</div>
                    <div>
                      <h4 className="font-bold text-xs text-slate-900 dark:text-white">{patient.full_name} <span className="text-emerald-600 dark:text-emerald-400">(saqlanadi)</span></h4>
                      <p className="text-[10px] text-slate-400">{patient.phone || '—'}</p>
                    </div>
                  </div>
                  <div className={`font-mono font-bold text-xs ${Number(patient.balance) < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-300'}`}>
                    {Number(patient.balance || 0).toLocaleString()} so'm
                  </div>
                </div>
              </div>

              {/* Search row */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder="Dublikatlarни qidirish (ism yoki telefon)"
                  value={searchMerge}
                  onChange={(e) => setSearchMerge(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-slate-900 dark:text-white"
                />
              </div>

              {/* Candidates list — multi-select (checkbox) */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                {mergeLoading ? (
                  <div className="p-6 text-center text-slate-400 text-xs">Yuklanmoqda…</div>
                ) : filtered.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-xs">Dublikat topilmadi — bu bemorga o'xshash boshqa yozuv yo'q.</div>
                ) : filtered.map((cand) => {
                    const isSelected = selectedMergeIds.includes(cand.id);
                    return (
                      <div
                        key={cand.id}
                        onClick={() => toggleMergeId(cand.id)}
                        className={`p-3.5 flex items-center justify-between cursor-pointer transition ${
                          isSelected ? 'bg-blue-50 dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${isSelected ? 'bg-blue-600 border-blue-600' : 'border-slate-300 dark:border-slate-600'}`}>
                            {isSelected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
                          </div>
                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center font-bold text-xs">{initialsOf(cand.name)}</div>
                          <div>
                            <h4 className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                              {cand.name}
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${cand.match === 'phone' ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300' : 'bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300'}`}>
                                {cand.match === 'phone' ? 'Bir xil telefon' : 'O\'xshash ism'}
                              </span>
                            </h4>
                            <p className="text-[10px] text-slate-400">{cand.phone || '—'}{cand.ledger_count > 0 ? ` · ${cand.ledger_count} ta tarix yozuvi` : ''}</p>
                          </div>
                        </div>
                        <div className={`font-mono font-bold text-xs ${cand.balance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {cand.balance.toLocaleString()} so'm
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Birlashtirish natijasi oldindan ko'rsatiladi */}
              {selectedMergeIds.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300"><b>{selectedMergeIds.length} ta</b> yozuv birlashtiriladi</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">Yangi balans: <span className={newBalance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>{newBalance.toLocaleString()} so'm</span></span>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleMergeAction}
                  disabled={selectedMergeIds.length === 0 || mergeBusy}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-xs transition"
                >
                  {mergeBusy ? 'Birlashtirilmoqda…' : `Birlashtirish${selectedMergeIds.length > 0 ? ` (${selectedMergeIds.length})` : ''}`}
                </button>
              </div>
            </div>
            );
          })()}
        </div>

        {/* Save error banner */}
        {saveError && (
          <div className="mx-6 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {saveError}
          </div>
        )}

        {/* Modal Footer matching screenshots */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
          {/* Delete Icon on Bottom-Left (ONLY in edit mode, never on create) */}
          <div>
            {!isCreateMode && patient?.id && onDelete && (
              <button
                type="button"
                onClick={async () => {
                  if (confirm('Вы действительно хотите удалить данного пациента?')) {
                    try {
                      await clinicApi.deletePatient(patient.id);
                    } catch (e) {
                      console.warn('Backend deletePatient failed:', e);
                    }
                    onDelete();
                    onClose();
                  }
                }}
                className="p-2.5 bg-rose-500 hover:bg-rose-600 text-white rounded-xl shadow-xs transition cursor-pointer"
                title="Удалить пациента"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Cancel and Save on Bottom-Right */}
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold rounded-xl transition text-xs disabled:opacity-50 cursor-pointer"
            >
              {tk('cancel')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs transition text-xs disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? '...' : tk('save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
