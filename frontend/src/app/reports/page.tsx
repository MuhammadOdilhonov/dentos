'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { isModuleEnabled } from '../../lib/modules';
import { clinicApi, bustApiCache } from '../../lib/api';
import { useRealtimeSync } from '../../lib/realtime';
import {
  FinancialTransaction,
  Employee,
  DentalTechnician,
  DentalLabOrder,
  Patient,
  Appointment,
  Branch
} from '../../lib/types';
import { useBranch } from '../../lib/branchContext';
import {
  DollarSign,
  TrendingUp,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  CreditCard,
  Users,
  Printer,
  FileSpreadsheet,
  AlertCircle,
  Building2,
  Stethoscope,
  PieChart,
  CheckCircle2,
  Download,
  Filter,
  Plus,
  Minus,
  Search,
  Trash2,
  Tag,
  Wallet,
  Landmark,
  Smartphone,
  Banknote,
  ShieldCheck,
  Clock,
  Receipt,
  X,
  ArrowRight,
  RefreshCw
} from 'lucide-react';

export default function ReportsPage() {
  const { language, tr } = useI18n();
  const L = (uz: string, ru: string, en: string) => (language === 'ru' ? ru : language === 'en' ? en : uz);
  const { user, isInitialized } = useAuth();

  // Multi-language helper

  // Main data state
  const { currentBranchId } = useBranch();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<number | 'all'>('all');

  useEffect(() => {
    if (currentBranchId) setSelectedBranchFilter(currentBranchId);
  }, [currentBranchId]);

  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [technicians, setTechnicians] = useState<DentalTechnician[]>([]);
  const [labOrders, setLabOrders] = useState<DentalLabOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters & Tabs
  const [period, setPeriod] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year'>('month');
  const [activeReportTab, setActiveReportTab] = useState<'transactions' | 'doctors' | 'technicians' | 'expenses' | 'branches' | 'funnel'>('transactions');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'refund' | 'discount'>('all');
  const canDeleteTransaction = user?.role === 'director' || user?.role === 'superadmin';
  const [filterRegister, setFilterRegister] = useState<string>('all');

  // Modal forms state
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);

  // Helper to format raw ISO timestamps into readable Date & Time
  const formatTxDate = (dateStr: string | undefined) => {
    if (!dateStr) return '—';
    try {
      const iso = dateStr.includes(' ') && !dateStr.includes('T') ? dateStr.replace(' ', 'T') : dateStr;
      const d = new Date(iso);
      if (isNaN(d.getTime())) return dateStr;
      const day = d.getDate().toString().padStart(2, '0');
      const month = (d.getMonth() + 1).toString().padStart(2, '0');
      const year = d.getFullYear();
      const hours = d.getHours().toString().padStart(2, '0');
      const minutes = d.getMinutes().toString().padStart(2, '0');
      return `${day}.${month}.${year} ${hours}:${minutes}`;
    } catch {
      return dateStr;
    }
  };

  // Quick Income Form State
  const [incomeForm, setIncomeForm] = useState({
    patientId: 0,
    patientName: '',
    doctorId: 0,
    doctorName: '',
    branchId: 1,
    amount: '',
    category: 'Оплата приема',
    paymentMethod: 'Наличные',
    cashRegister: 'cash',
    operatorName: user?.name || 'Kassir',
    notes: ''
  });

  // Quick Expense Form State
  const [expenseForm, setExpenseForm] = useState({
    expenseType: 'doctor_advance', // 'doctor_advance' | 'technician_payment' | 'assistant_payment' | 'clinic_expense'
    doctorId: 0,
    technicianId: 0,
    assistantName: '',
    branchId: 1,
    category: 'Аванс врачу',
    amount: '',
    paymentMethod: 'Наличные',
    cashRegister: 'cash',
    operatorName: user?.name || 'Kassir / Rahbariyat',
    notes: ''
  });

  // Load all real data from clinicApi
  const loadAllData = async () => {
    if (!isInitialized) return;
    setLoading(true);
    try {
      const canLab = isModuleEnabled(user, 'lab');
      const [txs, emps, pats, apts, techs, labs, brs] = await Promise.all([
        clinicApi.getTransactions(),
        clinicApi.getEmployees(),
        clinicApi.getPatients(),
        clinicApi.getAppointments(),
        canLab ? clinicApi.getTechnicians() : Promise.resolve([]),
        canLab ? clinicApi.getLabOrders() : Promise.resolve([]),
        clinicApi.getBranches()
      ]);
      setTransactions(txs || []);
      setEmployees(emps || []);
      setPatients(pats || []);
      setAppointments(apts || []);
      setTechnicians(techs || []);
      setLabOrders(labs || []);
      setBranches(brs || []);
    } catch (err) {
      console.error('Error loading reports data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInitialized, user?.clinicId]);

  useRealtimeSync(['finance', 'appointments', 'patients', 'lab', 'employees'], () => {
    bustApiCache();
    void loadAllData();
  });

  // Helper to resolve transaction branch (explicit branch -> doctor branch -> appointment branch)
  const getTxBranch = (t: FinancialTransaction): number | null => {
    if (t.branch) return t.branch;
    if (t.doctor) {
      const doc = employees.find(e => e.id === t.doctor);
      if (doc?.branch) return doc.branch;
    }
    if (t.appointment) {
      const apt = appointments.find(a => a.id === t.appointment);
      if (apt?.branch) return apt.branch;
    }
    return null;
  };

  // Filter transactions by selected period ONLY (for overall branch comparison table)
  const transactionsFilteredByPeriodOnly = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    const now = new Date();
    const todayStr = toLocalDateStr(now);

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = toLocalDateStr(yesterday);

    // Start of week (Monday)
    const dayOfWeek = (now.getDay() + 6) % 7;
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - dayOfWeek);
    startOfWeek.setHours(0, 0, 0, 0);

    // Start of month
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    // Start of year
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    return transactions.filter(t => {
      const rawDate = String(t.date || '');
      const tDate = new Date(rawDate.includes(' ') && !rawDate.includes('T') ? rawDate.replace(' ', 'T') : rawDate);
      const tDateStr = !isNaN(tDate.getTime()) ? toLocalDateStr(tDate) : rawDate.split(/[T ]/)[0];

      if (period === 'today') return tDateStr === todayStr;
      if (period === 'yesterday') return tDateStr === yesterdayStr;
      if (period === 'week') return !isNaN(tDate.getTime()) ? tDate >= startOfWeek : tDateStr >= toLocalDateStr(startOfWeek);
      if (period === 'month') return !isNaN(tDate.getTime()) ? tDate >= startOfMonth : tDateStr >= toLocalDateStr(startOfMonth);
      if (period === 'year') return !isNaN(tDate.getTime()) ? tDate >= startOfYear : tDateStr >= toLocalDateStr(startOfYear);
      return true; // 'all'
    });
  }, [transactions, period]);

  // Filter transactions by period AND selected branch (for Kassa KPI cards & transactions list)
  const filteredTransactionsByPeriod = useMemo(() => {
    if (selectedBranchFilter === 'all') {
      return transactionsFilteredByPeriodOnly;
    }
    return transactionsFilteredByPeriodOnly.filter(t => {
      const bId = getTxBranch(t);
      return bId === selectedBranchFilter;
    });
  }, [transactionsFilteredByPeriodOnly, selectedBranchFilter, employees, appointments]);

  // Refund / reversal ("atkaz", "qaytarish") transactions cancel income & register balances, never clinic expenses
  const isRefundTx = (t: FinancialTransaction): boolean => {
    if (t.type !== 'expense') return false;
    const cat = (t.category || '').toLowerCase();
    const notes = (t.notes || '').toLowerCase();
    return cat.includes('возврат') || notes.includes("qaytarilgan to'lov") || notes.includes('qaytarilgan to‘lov');
  };

  // Comprehensive Branch Financials Calculation (Compares all branches side by side for the period)
  const branchesFinancialList = useMemo(() => {
    const periodTxs = transactionsFilteredByPeriodOnly;
    const totalNetAllIncome = Math.max(
      1,
      periodTxs.filter(t => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0) -
        periodTxs.filter(isRefundTx).reduce((s, t) => s + (Number(t.amount) || 0), 0)
    );

    return branches.map(b => {
      const bTxs = periodTxs.filter(t => getTxBranch(t) === b.id);
      const grossInc = bTxs.filter(t => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const refundAmt = bTxs.filter(isRefundTx).reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const income = Math.max(0, grossInc - refundAmt);
      const expense = bTxs.filter(t => t.type === 'expense' && !isRefundTx(t)).reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const netProfit = income - expense;
      const margin = income > 0 ? Math.round((netProfit / income) * 100) : 0;

      const bApts = appointments.filter(a => (a.branch || employees.find(e => e.id === a.doctor)?.branch) === b.id);
      const completedApts = bApts.filter(a => a.status === 'completed' || a.status === 'debt');
      const avgCheck = completedApts.length > 0 ? Math.round(income / completedApts.length) : 0;
      const doctorsCount = employees.filter(e => e.role === 'doctor' && e.branch === b.id).length;
      const percentOfTotal = Math.round((income / totalNetAllIncome) * 100);

      return {
        id: b.id,
        name: b.name,
        address: b.address,
        phone: b.phone,
        doctorsCount,
        appointmentsCount: bApts.length,
        completedCount: completedApts.length,
        income,
        expense,
        netProfit,
        margin,
        avgCheck,
        percentOfTotal
      };
    });
  }, [branches, transactionsFilteredByPeriodOnly, appointments, employees]);

  // Overall Financial Calculations (Real Data: refunds reduce income/discount & registers, NEVER counted as expenses)
  const financialSummary = useMemo(() => {
    let grossIncome = 0;
    let totalExpense = 0;

    let cashGrossIncome = 0;
    let cashRefund = 0;
    let cashExpense = 0;

    let terminalGrossIncome = 0;
    let terminalRefund = 0;
    let terminalExpense = 0;

    let onlineGrossIncome = 0;
    let onlineRefund = 0;
    let onlineExpense = 0;

    let bankGrossIncome = 0;
    let bankRefund = 0;
    let bankExpense = 0;

    let grossDiscount = 0;
    let grossDiscountCount = 0;
    let reversedDiscount = 0;
    let reversedDiscountCount = 0;
    let totalRefund = 0;
    let refundCount = 0;

    filteredTransactionsByPeriod.forEach(t => {
      const amt = Number(t.amount) || 0;
      const disc = Number(t.discount_amount) || 0;
      const pm = (t.payment_method || '').toLowerCase();
      const reg =
        pm.includes('перевод') || pm.includes('перечисл') || pm.includes('счет') || pm.includes('hisob') || pm.includes('bank')
          ? 'bank_transfer'
          : pm.includes('click') || pm.includes('payme') || pm.includes('онлайн') || pm.includes('onlayn')
          ? 'online'
          : pm.includes('карт') || pm.includes('терминал') || pm.includes('humo') || pm.includes('uzcard') || pm.includes('karta')
          ? 'terminal'
          : (t.cash_register || 'cash');

      if (t.type === 'income') {
        grossIncome += amt;
        if (disc > 0) {
          grossDiscount += disc;
          grossDiscountCount += 1;
        }
        if (reg === 'cash') cashGrossIncome += amt;
        else if (reg === 'terminal') terminalGrossIncome += amt;
        else if (reg === 'online') onlineGrossIncome += amt;
        else if (reg === 'bank_transfer') bankGrossIncome += amt;
      } else if (isRefundTx(t)) {
        // Reversal / Atkaz: reduces gross income, discount & register balance — NOT counted as clinic expense
        totalRefund += amt;
        refundCount += 1;
        if (disc > 0) {
          reversedDiscount += disc;
          reversedDiscountCount += 1;
        }
        if (reg === 'cash') cashRefund += amt;
        else if (reg === 'terminal') terminalRefund += amt;
        else if (reg === 'online') onlineRefund += amt;
        else if (reg === 'bank_transfer') bankRefund += amt;
      } else {
        totalExpense += amt;
        if (reg === 'cash') cashExpense += amt;
        else if (reg === 'terminal') terminalExpense += amt;
        else if (reg === 'online') onlineExpense += amt;
        else if (reg === 'bank_transfer') bankExpense += amt;
      }
    });

    const totalIncome = Math.max(0, grossIncome - totalRefund);
    const totalDiscount = Math.max(0, grossDiscount - reversedDiscount);
    const discountCount = Math.max(0, grossDiscountCount - reversedDiscountCount);
    const netProfit = totalIncome - totalExpense;
    const totalExpected = totalIncome + totalDiscount;
    const otherExpense = totalExpense;

    const cashIncome = Math.max(0, cashGrossIncome - cashRefund);
    const terminalIncome = Math.max(0, terminalGrossIncome - terminalRefund);
    const onlineIncome = Math.max(0, onlineGrossIncome - onlineRefund);
    const bankIncome = Math.max(0, bankGrossIncome - bankRefund);

    const cashBalance = cashIncome - cashExpense;
    const terminalBalance = terminalIncome - terminalExpense;
    const onlineBalance = onlineIncome - onlineExpense;
    const bankBalance = bankIncome - bankExpense;

    // Total Patient Debts from Patients with negative balance
    const totalPatientDebt = patients.reduce((acc, p) => acc + (p.balance < 0 ? Math.abs(p.balance) : 0), 0);

    return {
      grossIncome,
      totalIncome,
      totalExpense,
      totalExpected,
      otherExpense,
      netProfit,
      cashIncome,
      cashExpense,
      cashBalance,
      terminalIncome,
      terminalExpense,
      terminalBalance,
      onlineIncome,
      onlineExpense,
      onlineBalance,
      bankIncome,
      bankExpense,
      bankBalance,
      totalPatientDebt,
      totalDiscount,
      discountCount,
      totalRefund,
      refundCount,
    };
  }, [filteredTransactionsByPeriod, patients]);

  // Doctor Financials Calculation (Gross production, 35% rate, advances/paid, due)
  const doctorsFinancialList = useMemo(() => {
    const doctors = employees.filter(e => e.role === 'doctor');

    return doctors.map(doc => {
      // Appointments completed for this doctor
      const docAppointments = appointments.filter(a =>
        // FAQAT aniq shifokor (id) — nom bo'yicha "includes" boshqa shifokorga ham tegib ketardi
        (a.doctor === doc.id || (!a.doctor && (a.doctor_name || '').toLowerCase().trim() === doc.full_name.toLowerCase().trim())) &&
        (a.status === 'completed' || a.status === 'debt')
      );

      // Gross Production (Tushum)
      const grossRevenue = docAppointments.reduce((sum, a) => sum + (Number(a.price) || 0), 0);

      // Commission Rate (default 35% or doc.commission_rate)
      const commRate = Number(doc.commission_rate ?? 0);
      const earnedSalary = Math.round((grossRevenue * commRate) / 100);

      // Payouts & Advances given to this doctor from Transactions
      const paidExpenses = transactions
        .filter(t =>
          t.type === 'expense' &&
          // FAQAT aniq shifokor (id) — bitta shifokorga bergan avans boshqasiga tegmasin
          (t.doctor === doc.id || (!t.doctor && (t.doctor_name || '').toLowerCase().trim() === doc.full_name.toLowerCase().trim()))
        )
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      // Net Balance Due (Berish kerak bo'lgan summa)
      const balanceDue = earnedSalary - paidExpenses;

      return {
        id: doc.id,
        name: doc.full_name,
        specialty: doc.specialty || 'Stomatolog',
        avatar: doc.avatar,
        color: doc.color || '#3B82F6',
        visitsCount: docAppointments.length,
        grossRevenue,
        commRate,
        earnedSalary,
        paidExpenses,
        balanceDue
      };
    });
  }, [employees, appointments, transactions]);

  // Dental Technicians Financials Calculation (Lab orders cost, paid to tech, debt)
  const techniciansFinancialList = useMemo(() => {
    return technicians.map(tech => {
      // Lab orders assigned to this technician
      const orders = labOrders.filter(o => o.technician === tech.id || o.technician_name?.toLowerCase().includes(tech.name.toLowerCase()));
      const totalOrdersCost = orders.reduce((sum, o) => sum + (Number(o.cost) || 0), 0);

      // Payouts made to this technician
      const paidToTech = transactions
        .filter(t =>
          t.type === 'expense' &&
          (t.technician === tech.id || (t.technician_name && t.technician_name.toLowerCase().includes(tech.name.toLowerCase())))
        )
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      const balanceDue = totalOrdersCost - paidToTech;

      return {
        id: tech.id,
        name: tech.name,
        labName: tech.lab_name || 'Dental Lab',
        phone: tech.phone,
        ordersCount: orders.length,
        totalOrdersCost,
        paidToTech,
        balanceDue
      };
    });
  }, [technicians, labOrders, transactions]);

  // Expenses Category Breakdown (excludes payment refunds so real expenses are clear)
  const expensesBreakdownList = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = {};
    const expenseTxs = filteredTransactionsByPeriod.filter(
      t => t.type === 'expense' && t.category !== 'Возврат оплаты' && !(t.notes || '').toLowerCase().includes("qaytarilgan to'lov") && !(t.notes || '').toLowerCase().includes('qaytarilgan to‘lov')
    );

    expenseTxs.forEach(t => {
      const cat = t.category || L('Boshqa xarajatlar', 'Прочие расходы', 'Other expenses');
      if (!map[cat]) map[cat] = { amount: 0, count: 0 };
      map[cat].amount += Number(t.amount) || 0;
      map[cat].count += 1;
    });

    const totalExp = financialSummary.otherExpense || 1;
    return Object.entries(map).map(([category, data]) => ({
      category,
      amount: data.amount,
      count: data.count,
      percent: Math.round((data.amount / totalExp) * 100)
    })).sort((a, b) => b.amount - a.amount);
  }, [filteredTransactionsByPeriod, financialSummary.otherExpense]);

  // Funnel & Daily Dynamics data
  const funnelAndDynamics = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date();
    const todayStr = toLocalDateStr(now);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = toLocalDateStr(yesterday);
    const dayOfWeek = (now.getDay() + 6) % 7;
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - dayOfWeek);
    startOfWeek.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const periodApts = appointments.filter((a) => {
      if (selectedBranchFilter !== 'all') {
        const bId = a.branch || employees.find((e) => e.id === a.doctor)?.branch || null;
        if (bId !== selectedBranchFilter) return false;
      }
      if (a.status === 'blocked') return false;
      const d = new Date(a.start_time);
      const dStr = !isNaN(d.getTime()) ? toLocalDateStr(d) : String(a.start_time || '').split(/[T ]/)[0];
      if (period === 'today') return dStr === todayStr;
      if (period === 'yesterday') return dStr === yesterdayStr;
      if (period === 'week') return !isNaN(d.getTime()) ? d >= startOfWeek : dStr >= toLocalDateStr(startOfWeek);
      if (period === 'month') return !isNaN(d.getTime()) ? d >= startOfMonth : dStr >= toLocalDateStr(startOfMonth);
      if (period === 'year') return !isNaN(d.getTime()) ? d >= startOfYear : dStr >= toLocalDateStr(startOfYear);
      return true;
    });

    const totalApts = periodApts.length;
    const confirmedOrArrived = periodApts.filter((a) =>
      ['confirmed', 'arrived', 'in_progress', 'waiting_bill', 'completed', 'debt'].includes(a.status)
    ).length;
    const completedOrDebt = periodApts.filter((a) => a.status === 'completed' || a.status === 'debt').length;
    const paidCompleted = periodApts.filter((a) => a.status === 'completed').length;
    const debtCount = periodApts.filter((a) => a.status === 'debt').length;
    const noShowCount = periodApts.filter((a) => a.status === 'no_show').length;
    const cancelledCount = periodApts.filter((a) => a.status === 'cancelled').length;

    const dailyMap: Record<string, { date: string; income: number; expense: number; refund: number; discount: number }> = {};
    filteredTransactionsByPeriod.forEach((t) => {
      const raw = String(t.date || '');
      const d = new Date(raw.includes(' ') && !raw.includes('T') ? raw.replace(' ', 'T') : raw);
      const key = !isNaN(d.getTime()) ? toLocalDateStr(d) : raw.split(/[T ]/)[0];
      if (!key) return;
      if (!dailyMap[key]) dailyMap[key] = { date: key, income: 0, expense: 0, refund: 0, discount: 0 };
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') {
        dailyMap[key].income += amt;
        dailyMap[key].discount += Number(t.discount_amount) || 0;
      } else {
        const isRefund = t.category === 'Возврат оплаты' || (t.notes || '').toLowerCase().includes("qaytarilgan to'lov") || (t.notes || '').toLowerCase().includes('qaytarilgan to‘lov');
        if (isRefund) dailyMap[key].refund += amt;
        else dailyMap[key].expense += amt;
      }
    });
    const dailySeries = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
    const maxDaily = Math.max(1, ...dailySeries.map((d) => Math.max(d.income, d.expense + d.refund)));

    // Buxgalter P&L breakdown by expense category
    let doctorPayrollTotal = 0;
    let technicianPayoutTotal = 0;
    let assistantPayoutTotal = 0;
    let clinicOpsExpenseTotal = 0;
    filteredTransactionsByPeriod.forEach((t) => {
      if (t.type !== 'expense') return;
      const amt = Number(t.amount) || 0;
      const cat = (t.category || '').toLowerCase();
      const notes = (t.notes || '').toLowerCase();
      if (cat.includes('возврат') || notes.includes("qaytarilgan to'lov") || notes.includes('qaytarilgan to‘lov')) return;
      if (cat.includes('ассистент') || notes.includes('(assistent)')) assistantPayoutTotal += amt;
      else if (t.doctor || cat.includes('врач')) doctorPayrollTotal += amt;
      else if (t.technician || cat.includes('техник')) technicianPayoutTotal += amt;
      else clinicOpsExpenseTotal += amt;
    });

    const avgCheck = paidCompleted > 0 ? Math.round(financialSummary.totalIncome / paidCompleted) : 0;

    return {
      totalApts,
      confirmedOrArrived,
      completedOrDebt,
      paidCompleted,
      debtCount,
      noShowCount,
      cancelledCount,
      dailySeries,
      maxDaily,
      doctorPayrollTotal,
      technicianPayoutTotal,
      assistantPayoutTotal,
      clinicOpsExpenseTotal,
      avgCheck,
    };
  }, [appointments, employees, selectedBranchFilter, period, filteredTransactionsByPeriod, financialSummary.totalIncome]);

  // Filtered transactions for the Table view
  const displayTransactions = useMemo(() => {
    return filteredTransactionsByPeriod.filter(t => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNotes = (t.notes || '').toLowerCase().includes(q);
        const matchCategory = (t.category || '').toLowerCase().includes(q);
        const matchPatient = (t.patient_name || '').toLowerCase().includes(q);
        const matchDoctor = (t.doctor_name || '').toLowerCase().includes(q);
        const matchTech = (t.technician_name || '').toLowerCase().includes(q);
        const matchOperator = (t.operator_name || '').toLowerCase().includes(q);
        if (!matchNotes && !matchCategory && !matchPatient && !matchDoctor && !matchTech && !matchOperator) {
          return false;
        }
      }

      // Type filter
      if (filterType === 'income' && t.type !== 'income') return false;
      if (filterType === 'expense' && t.type !== 'expense') return false;
      if (filterType === 'refund') {
        const isRefund = t.type === 'expense' && (t.category === 'Возврат оплаты' || (t.notes || '').toLowerCase().includes("qaytarilgan to'lov") || (t.notes || '').toLowerCase().includes('qaytarilgan to‘lov'));
        if (!isRefund) return false;
      }
      if (filterType === 'discount' && (Number(t.discount_amount) || 0) <= 0) return false;

      // Register filter
      if (filterRegister !== 'all') {
        const reg = t.cash_register || 'cash';
        if (reg !== filterRegister) return false;
      }

      return true;
    });
  }, [filteredTransactionsByPeriod, searchQuery, filterType, filterRegister]);

  // Handlers for Quick Income & Expense
  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(incomeForm.amount);
    if (!amountNum || amountNum <= 0) return;

    const targetBranchId = incomeForm.branchId || (selectedBranchFilter !== 'all' ? selectedBranchFilter : currentBranchId) || branches[0]?.id;
    const targetBranchObj = branches.find(b => b.id === targetBranchId);

    await clinicApi.createTransaction({
      patient: incomeForm.patientId || undefined,
      patient_name: incomeForm.patientName || 'Bemor',
      doctor: incomeForm.doctorId || undefined,
      doctor_name: incomeForm.doctorName || 'Shifokor',
      branch: targetBranchId ?? undefined,
      branch_name: targetBranchObj?.name || undefined,
      amount: amountNum,
      type: 'income',
      category: incomeForm.category,
      payment_method: incomeForm.paymentMethod,
      cash_register: incomeForm.cashRegister,
      operator_name: incomeForm.operatorName,
      date: new Date().toISOString().replace('T', ' ').substring(0, 16),
      notes: incomeForm.notes || tr('reports.cashIncome')
    });

    setIsIncomeModalOpen(false);
    setIncomeForm({
      patientId: 0,
      patientName: '',
      doctorId: 0,
      doctorName: '',
      branchId: Number((selectedBranchFilter !== 'all' ? selectedBranchFilter : currentBranchId) || 1),
      amount: '',
      category: 'Оплата приема',
      paymentMethod: 'Наличные',
      cashRegister: 'cash',
      operatorName: user?.name || 'Kassir',
      notes: ''
    });
    await loadAllData();
  };

  const handleOpenDoctorAdvanceModal = (doc: Employee) => {
    const defaultBranch = (selectedBranchFilter !== 'all' ? selectedBranchFilter : doc.branch) || currentBranchId || 1;
    setExpenseForm({
      expenseType: 'doctor_advance',
      doctorId: doc.id,
      technicianId: 0,
      assistantName: '',
      branchId: Number(defaultBranch),
      category: 'Аванс врачу',
      amount: '',
      paymentMethod: 'Наличные',
      cashRegister: 'cash',
      operatorName: user?.name || 'Kassir / Rahbariyat',
      notes: `${doc.full_name} ga avans`
    });
    setIsExpenseModalOpen(true);
  };

  const handleOpenTechnicianPayoutModal = (tech: DentalTechnician) => {
    const defaultBranch = (selectedBranchFilter !== 'all' ? selectedBranchFilter : currentBranchId) || 1;
    setExpenseForm({
      expenseType: 'technician_payment',
      doctorId: 0,
      technicianId: tech.id,
      assistantName: '',
      branchId: Number(defaultBranch),
      category: 'Оплата технику',
      amount: '',
      paymentMethod: 'Перечисление (Расчетный счет)',
      cashRegister: 'bank_transfer',
      operatorName: user?.name || 'Buxgalteriya',
      notes: `${tech.name} (${tech.lab_name}) laboratoriyasiga to‘lov`
    });
    setIsExpenseModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(expenseForm.amount);
    if (!amountNum || amountNum <= 0) return;

    let docName = '';
    let techName = '';

    if (expenseForm.doctorId) {
      const doc = employees.find(e => e.id === expenseForm.doctorId);
      docName = doc ? doc.full_name : '';
    }

    if (expenseForm.technicianId) {
      const tech = technicians.find(t => t.id === expenseForm.technicianId);
      techName = tech ? tech.name : '';
    }

    const targetBranchId = expenseForm.branchId || (selectedBranchFilter !== 'all' ? selectedBranchFilter : currentBranchId) || branches[0]?.id;
    const targetBranchObj = branches.find(b => b.id === targetBranchId);

    await clinicApi.createTransaction({
      doctor: expenseForm.expenseType === 'doctor_advance' ? (expenseForm.doctorId || undefined) : undefined,
      doctor_name: expenseForm.expenseType === 'doctor_advance' ? (docName || undefined) : undefined,
      technician: expenseForm.technicianId || undefined,
      technician_name: techName || undefined,
      branch: targetBranchId ?? undefined,
      branch_name: targetBranchObj?.name || undefined,
      amount: amountNum,
      type: 'expense',
      category: expenseForm.category,
      payment_method: expenseForm.paymentMethod,
      cash_register: expenseForm.cashRegister,
      operator_name: expenseForm.operatorName,
      date: new Date().toISOString().replace('T', ' ').substring(0, 16),
      notes: expenseForm.expenseType === 'assistant_payment'
        ? `${(expenseForm.assistantName || docName || 'Assistent').trim()} (Assistent) — ${expenseForm.notes || 'Oylik / to‘lov'}`
        : (expenseForm.notes || tr('reports.expenseOutflow'))
    });

    setIsExpenseModalOpen(false);
    setExpenseForm({
      expenseType: 'clinic_expense',
      doctorId: 0,
      technicianId: 0,
      assistantName: '',
      branchId: Number((selectedBranchFilter !== 'all' ? selectedBranchFilter : currentBranchId) || 1),
      category: 'Расходные материалы',
      amount: '',
      paymentMethod: 'Наличные',
      cashRegister: 'cash',
      operatorName: user?.name || 'Kassir',
      notes: ''
    });
    await loadAllData();
  };

  const handleDeleteTx = async (tx: FinancialTransaction) => {
    if (!canDeleteTransaction) return;
    if (confirm(tr('reports.deleteThisTransaction'))) {
      await clinicApi.deleteTransaction(tx.id);
      if (tx.patient) {
        try {
          await clinicApi.hydratePatient(tx.patient);
          const curPayments = clinicApi.getPatientPayments(tx.patient) || [];
          const nextPayments = curPayments.filter((p: any) => p.finance_tx_id !== tx.id);
          if (nextPayments.length !== curPayments.length) {
            clinicApi.savePatientPayments(tx.patient, nextPayments);
          }
        } catch (err) {
          console.warn('Patient payment sync on tx delete:', err);
        }
      }
      await loadAllData();
    }
  };

  const exportCSV = () => {
    let csvContent = L(
      '\uFEFFID;Sana;Turi;Summa;Chegirma;Kategoriya;Toluv_usuli;Kassa;Shifokor_Bemor;Izoh\n',
      '\uFEFFID;Дата;Тип;Сумма;Скидка;Категория;Способ_оплаты;Касса;Врач_Пациент;Примечание\n',
      '\uFEFFID;Date;Type;Amount;Discount;Category;Payment_Method;Register;Doctor_Patient;Notes\n'
    );
    displayTransactions.forEach(t => {
      csvContent += `${t.id};${t.date};${t.type};${t.amount};${t.discount_amount || 0};${t.category};${t.payment_method};${t.cash_register};${t.doctor_name || t.patient_name || t.technician_name || '-'};${(t.notes || '-').replace(/;/g, ',')}\n`;
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `${L('kassa_hisoboti', 'kassa_otchet', 'cash_report')}_${period}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-150 select-none pb-12">
      {/* ── 1. CLEAN 2-ROW HEADER & CONTROL BAR ── */}
      <div className="bg-white dark:bg-[#0F172A] p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        {/* Top row: Title + Primary Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                {tr('reports.cashFinancialManagement')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {tr('reports.realCashInflowOutflowDoctorPayroll')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsIncomeModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('reports.addIncome')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setExpenseForm({
                  expenseType: 'clinic_expense',
                  doctorId: 0,
                  technicianId: 0,
                  assistantName: '',
                  branchId: 0,
                  category: 'Стоматологические материалы',
                  amount: '',
                  paymentMethod: 'Наличные',
                  cashRegister: 'cash',
                  operatorName: user?.name || 'Kassir',
                  notes: ''
                });
                setIsExpenseModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>{tr('reports.addExpense')}</span>
            </button>

            <button
              type="button"
              onClick={exportCSV}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              title={tr('reports.exportToExcel')}
            >
              <FileSpreadsheet className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              title={tr('reports.print')}
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Second row: Branch + Period controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700">
            <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
            <select
              value={selectedBranchFilter}
              onChange={e => setSelectedBranchFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer"
            >
              <option value="all" className="dark:bg-slate-900">
                {tr('reports.allBranches')}
              </option>
              {branches.map(b => (
                <option key={b.id} value={b.id} className="dark:bg-slate-900">
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold gap-0.5">
            {(['today', 'yesterday', 'week', 'month', 'year', 'all'] as const).map(pKey => {
              const labelMap = {
                today: tr('reports.today'),
                yesterday: tr('reports.yesterday'),
                week: tr('reports.week'),
                month: tr('reports.month'),
                year: tr('reports.year'),
                all: tr('reports.all')
              };
              return (
                <button
                  key={pKey}
                  type="button"
                  onClick={() => setPeriod(pKey)}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    period === pKey
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {labelMap[pKey]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── 2. EXECUTIVE 5-CARD SUMMARY + CLICKABLE KASSA BALANCES ── */}
      {(() => {
        const marginPct = financialSummary.totalIncome > 0
          ? Math.round((financialSummary.netProfit / financialSummary.totalIncome) * 100)
          : 0;
        const discountPct = financialSummary.totalExpected > 0
          ? Math.round((financialSummary.totalDiscount / financialSummary.totalExpected) * 100)
          : 0;
        const cashlessTotal = financialSummary.terminalBalance + financialSummary.onlineBalance + financialSummary.bankBalance;
        const unitQty = L('ta', 'шт', '');
        const payrollTotal = funnelAndDynamics.doctorPayrollTotal + funnelAndDynamics.technicianPayoutTotal + funnelAndDynamics.assistantPayoutTotal;
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {/* 1. Umumiy hisob (skidkasiz) */}
              <div className="bg-white dark:bg-[#0F172A] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>{L('Umumiy hisob', 'Общий счёт', 'Gross Total')}</span>
                  <span className="text-[10px] font-semibold text-slate-400">{L('Skidkasiz', 'Без скидки', 'Pre-discount')}</span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-slate-900 dark:text-white mt-2">
                  {financialSummary.totalExpected.toLocaleString()} <span className="text-[11px] font-bold text-slate-400">UZS</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{L('O‘rtacha chek', 'Средний чек', 'Avg check')}</span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                    {funnelAndDynamics.avgCheck.toLocaleString()} UZS
                  </span>
                </div>
              </div>

              {/* 2. Berilgan Skidka (Chegirma) */}
              <div className="bg-white dark:bg-[#0F172A] p-4 rounded-2xl border border-teal-200/80 dark:border-teal-900/50 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold text-teal-700 dark:text-teal-300">
                  <span>{L('Berilgan skidka', 'Выданная скидка', 'Discounts Given')}</span>
                  <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-[10px]">
                    {financialSummary.discountCount}{unitQty ? ` ${unitQty}` : ''}
                  </span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-teal-600 dark:text-teal-400 mt-2">
                  −{financialSummary.totalDiscount.toLocaleString()} <span className="text-[11px] font-bold opacity-75">UZS</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{L('Chegirma ulushi', 'Доля скидок', 'Discount rate')}</span>
                  <span className="font-mono font-bold text-teal-600 dark:text-teal-400">{discountPct}%</span>
                </div>
              </div>

              {/* 3. Sof Tushum (Kirim — qaytarilgan/atkaz ayrilgan) */}
              <div className="bg-white dark:bg-[#0F172A] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>{L('Sof tushum (Kirim)', 'Чистый приход', 'Net Income')}</span>
                  <span className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                  </span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-2">
                  +{financialSummary.totalIncome.toLocaleString()} <span className="text-[11px] font-bold opacity-70">UZS</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">{L('Qaytarilgan (Atkaz)', 'Возвраты (отказ)', 'Refunds')}</span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    {financialSummary.totalRefund > 0 ? `−${financialSummary.totalRefund.toLocaleString()}` : '0'} ({financialSummary.refundCount})
                  </span>
                </div>
              </div>

              {/* 4. Haqiqiy Chiqim (Qaytarish hisoblanmaydi!) */}
              <div className="bg-white dark:bg-[#0F172A] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>{L('Chiqim (Xarajatlar)', 'Расходы', 'Expenses')}</span>
                  <span className="w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-rose-600 dark:text-rose-400 mt-2">
                  −{financialSummary.totalExpense.toLocaleString()} <span className="text-[11px] font-bold opacity-70">UZS</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-slate-500 dark:text-slate-400">
                    {L('Oylik/Lab', 'ЗП/Лаб', 'Payroll/Lab')}: <b className="text-slate-700 dark:text-slate-200">{payrollTotal.toLocaleString()}</b>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {L('Rasxod', 'Хоз.расх', 'Ops')}: <b className="text-rose-600">{funnelAndDynamics.clinicOpsExpenseTotal.toLocaleString()}</b>
                  </span>
                </div>
              </div>

              {/* 5. Jami Kassa Qoldig'i (Sof Balans) */}
              <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-4 rounded-2xl shadow-md shadow-blue-600/15 text-white flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold text-blue-100">
                  <span>{tr('reports.netCashBalance')}</span>
                  <span className="px-2 py-0.5 rounded-md bg-white/15 text-white text-[10px] font-black">
                    {marginPct}% {L('marja', 'маржа', 'margin')}
                  </span>
                </div>
                <div className="text-lg sm:text-xl font-black font-mono text-white mt-2">
                  {financialSummary.netProfit.toLocaleString()} <span className="text-[11px] font-bold text-blue-200">UZS</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between text-[11px] font-semibold text-blue-100">
                  <span>{L('Naqd', 'Нал', 'Cash')}: <b className="text-white">{financialSummary.cashBalance.toLocaleString()}</b></span>
                  <span>{L('Karta/Bank', 'Карта/Банк', 'Card/Bank')}: <b className="text-white">{cashlessTotal.toLocaleString()}</b></span>
                </div>
              </div>
            </div>

            {/* Slim Register Balances Strip (click any register to filter Kassa jurnali) */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {[
                { key: 'cash', label: tr('reports.cashDrawer'), val: financialSummary.cashBalance, icon: Banknote, cls: 'text-emerald-600' },
                { key: 'terminal', label: tr('reports.cardTerminal'), val: financialSummary.terminalBalance, icon: CreditCard, cls: 'text-sky-600' },
                { key: 'online', label: tr('reports.onlinePayments'), val: financialSummary.onlineBalance, icon: Smartphone, cls: 'text-purple-600' },
                { key: 'bank_transfer', label: tr('reports.bankAccount'), val: financialSummary.bankBalance, icon: Landmark, cls: 'text-amber-600' },
              ].map((reg) => {
                const Icon = reg.icon;
                const active = activeReportTab === 'transactions' && filterRegister === reg.key;
                return (
                  <button
                    key={reg.key}
                    type="button"
                    onClick={() => {
                      setActiveReportTab('transactions');
                      setFilterRegister(filterRegister === reg.key ? 'all' : reg.key);
                    }}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-700'
                        : 'bg-white dark:bg-[#0F172A] border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${reg.cls}`} />
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">{reg.label}</span>
                    </div>
                    <span className="text-xs font-black font-mono text-slate-900 dark:text-white ml-2 shrink-0">
                      {reg.val.toLocaleString()}
                    </span>
                  </button>
                );
              })}

              <div className="col-span-2 sm:col-span-1 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50">
                <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 truncate">{L('Bemorlar qarzi', 'Долги пациентов', 'Patient Debts')}</span>
                <span className="text-xs font-black font-mono text-rose-700 dark:text-rose-300 ml-2 shrink-0">
                  {financialSummary.totalPatientDebt.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── 3. CLEAN SEGMENTED NAVIGATION TABS ── */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-[#0F172A] p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
        {[
          { id: 'transactions' as const, label: tr('reports.cashTransactionLog'), count: displayTransactions.length, icon: Receipt },
          { id: 'funnel' as const, label: L('Varonka & Dinamika', 'Воронка и Динамика', 'Funnel & Dynamics'), count: null, icon: TrendingUp },
          { id: 'doctors' as const, label: tr('reports.doctorProductionAdvances'), count: doctorsFinancialList.length, icon: Stethoscope },
          { id: 'technicians' as const, label: tr('reports.dentalTechniciansSettlement'), count: techniciansFinancialList.length, icon: Building2 },
          { id: 'expenses' as const, label: tr('reports.clinicOperationalExpenses'), count: expensesBreakdownList.length, icon: PieChart },
          { id: 'branches' as const, label: tr('reports.branchFinancialAnalysis'), count: branches.length, icon: Building2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeReportTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReportTab(tab.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── 4. TAB 1: KASSA & TRANZAKSIYALAR JURNALI ── */}
      {activeReportTab === 'transactions' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0F172A] p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={tr('reports.searchByPatientDoctorNotes')}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 font-medium"
                />
              </div>

              {/* Type filter */}
              <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold gap-0.5">
                <button
                  type="button"
                  onClick={() => setFilterType('all')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterType === 'all' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-400 shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  {tr('reports.all')}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('income')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterType === 'income' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  {tr('reports.income')}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('expense')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterType === 'expense' ? 'bg-rose-600 text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  {tr('reports.expenses')}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('refund')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterType === 'refund' ? 'bg-amber-600 text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  {L('Qaytarilgan', 'Возвраты', 'Refunds')} ({financialSummary.refundCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('discount')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterType === 'discount' ? 'bg-teal-600 text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  {L('Chegirmali', 'Со скидкой', 'Discounted')} ({financialSummary.discountCount})
                </button>
              </div>

              {/* Register filter */}
              <select
                value={filterRegister}
                onChange={e => setFilterRegister(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none"
              >
                <option value="all">{tr('reports.allRegisters')}</option>
                <option value="cash">{tr('reports.cash')}</option>
                <option value="terminal">{tr('reports.terminal')}</option>
                <option value="online">{tr('reports.online')}</option>
                <option value="bank_transfer">{tr('reports.bankTransfer')}</option>
              </select>
            </div>

            <span className="text-xs font-bold text-slate-400 px-1">
              {displayTransactions.length} {tr('reports.operations')}
            </span>
          </div>

          {/* Table Container */}
          <div className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="p-3.5 pl-5">{tr('reports.dateTime')}</th>
                    <th className="p-3.5">{tr('reports.type')}</th>
                    <th className="p-3.5">{tr('reports.amount')}</th>
                    <th className="p-3.5">{tr('reports.categoryNotes')}</th>
                    <th className="p-3.5">{tr('reports.patientDoctorTech')}</th>
                    <th className="p-3.5">{tr('reports.methodRegister')}</th>
                    <th className="p-3.5">{tr('reports.cashier')}</th>
                    <th className="p-3.5 pr-5 text-right">{tr('reports.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {displayTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400 font-semibold text-xs">
                        {tr('reports.noTransactionsFoundForThisPeriod')}
                      </td>
                    </tr>
                  ) : (
                    displayTransactions.map(tx => {
                      const isInc = tx.type === 'income';
                      const isRef = isRefundTx(tx);
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                          <td className="p-3.5 pl-5 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap text-xs">
                            <Clock className="w-3.5 h-3.5 inline mr-1.5 text-slate-400" />
                            {formatTxDate(tx.date)}
                          </td>
                          <td className="p-3.5 whitespace-nowrap">
                            {isInc ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-black text-[11px] bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                                {tr('reports.income2')}
                              </span>
                            ) : isRef ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-black text-[11px] bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                <RefreshCw className="w-3 h-3 text-amber-600" />
                                {L('Qaytarish (Atkaz)', 'Возврат (отказ)', 'Refund')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-black text-[11px] bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                <ArrowUpRight className="w-3 h-3 text-rose-600" />
                                {tr('reports.expense')}
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 font-mono font-black text-sm whitespace-nowrap">
                            <span className={isInc ? 'text-emerald-600 dark:text-emerald-400' : isRef ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}>
                              {isInc ? '+' : '-'}{Number(tx.amount).toLocaleString()} {L('so‘m', 'сум', 'UZS')}
                            </span>
                            {(Number(tx.discount_amount) || 0) > 0 && (
                              <div className="text-[10px] font-bold text-teal-600 dark:text-teal-400 mt-0.5">
                                {L('Chegirma', 'Скидка', 'Discount')}: −{Number(tx.discount_amount).toLocaleString()} {L('so‘m', 'сум', 'UZS')}
                              </div>
                            )}
                          </td>
                          <td className="p-3.5 max-w-[220px]">
                            <p className="font-bold text-slate-900 dark:text-white truncate">{tx.category}</p>
                            <p className="text-[11px] text-slate-400 truncate">{tx.notes || '—'}</p>
                          </td>
                          <td className="p-3.5">
                            {tx.patient_name && (
                              <p className="font-bold text-blue-600 dark:text-sky-400">
                                👤 {tx.patient_name}
                              </p>
                            )}
                            {tx.doctor_name && (
                              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                👨‍⚕️ {tx.doctor_name}
                              </p>
                            )}
                            {tx.technician_name && (
                              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                🏢 {tx.technician_name}
                              </p>
                            )}
                            {!tx.patient_name && !tx.doctor_name && !tx.technician_name && (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="p-3.5 whitespace-nowrap">
                            <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                              {tx.payment_method}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {tx.cash_register === 'cash' ? `💵 ${tr('reports.cashDrawer')}` :
                               tx.cash_register === 'terminal' ? `💳 ${tr('reports.cardTerminal')}` :
                               tx.cash_register === 'online' ? `📱 ${tr('reports.onlinePayments')}` : `🏦 ${tr('reports.bankAccount')}`}
                            </span>
                          </td>
                          <td className="p-3.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
                            {tx.operator_name || 'Kassir'}
                          </td>
                          <td className="p-3.5 pr-5 text-right whitespace-nowrap">
                            {canDeleteTransaction && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTx(tx)}
                                className="p-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-500 transition"
                                title={tr('reports.deleteTransaction')}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── 5. TAB 2: SHIFOKORLAR HISOBI (AVANS & OYLIK) ── */}
      {activeReportTab === 'doctors' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white dark:bg-[#0F172A] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                {tr('reports.doctorProductionAdvancesPayroll')}
              </h3>
              <p className="text-xs text-slate-400">
                {tr('reports.grossProductionEarnedCommissionAdv')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (employees.length > 0) {
                  handleOpenDoctorAdvanceModal(employees.find(e => e.role === 'doctor') || employees[0]);
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-black shadow-md shadow-blue-500/20 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('reports.disburseDoctorAdvance')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {doctorsFinancialList.map(doc => (
              <div key={doc.id} className="bg-white dark:bg-[#0F172A] p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-black text-sm shadow-xs" style={{ backgroundColor: doc.color }}>
                        {doc.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h4 className="font-black text-sm text-slate-900 dark:text-white leading-tight">{doc.name}</h4>
                        <p className="text-[11px] text-slate-400">{doc.specialty}</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-600 font-mono">
                      {doc.commRate}% {L('stavka', 'ставка', 'rate')}
                    </span>
                  </div>

                  <div className="space-y-2 pt-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{tr('reports.visits')}</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{doc.visitsCount} {L('ta', 'шт', '')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{tr('reports.production')}</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{doc.grossRevenue.toLocaleString()} {L('so‘m', 'сум', 'UZS')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{tr('reports.earned')}</span>
                      <span className="font-mono font-bold text-blue-600 dark:text-sky-400">+{doc.earnedSalary.toLocaleString()} {L('so‘m', 'сум', 'UZS')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{tr('reports.paidAdvances')}</span>
                      {/* Avans/to'lov — shifokorga BERILGAN (qarz emas). Shuning uchun amber, qizil emas. */}
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{doc.paidExpenses.toLocaleString()} {L('so‘m', 'сум', 'UZS')}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      {doc.balanceDue >= 0 ? tr('reports.netDue') : L('Avans (ortiqcha berilgan)', 'Аванс (выдано сверх)', 'Advance (overpaid)')}
                    </span>
                    <span className={`text-base font-black font-mono ${doc.balanceDue >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {Math.abs(doc.balanceDue).toLocaleString()} UZS
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const emp = employees.find(e => e.id === doc.id);
                      if (emp) handleOpenDoctorAdvanceModal(emp);
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr('reports.advance')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 6. TAB 3: TISH TEXNIKLARI HISOBI (LABORATORIYA) ── */}
      {activeReportTab === 'technicians' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white dark:bg-[#0F172A] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                {tr('reports.dentalTechnicianLabInvoicesSettlem')}
              </h3>
              <p className="text-xs text-slate-400">
                {tr('reports.ordersValuePaymentsMadeAndRemainin')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (technicians.length > 0) handleOpenTechnicianPayoutModal(technicians[0]);
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-black shadow-md shadow-blue-500/20 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('reports.payTechnician')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {techniciansFinancialList.map(tech => (
              <div key={tech.id} className="bg-white dark:bg-[#0F172A] p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-black text-sm">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-black text-sm text-slate-900 dark:text-white leading-tight">{tech.name}</h4>
                        <p className="text-[11px] text-slate-400">{tech.labName} • {tech.phone || '—'}</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 font-mono">
                      {tech.ordersCount} {L('naryad', 'нарядов', 'orders')}
                    </span>
                  </div>

                  <div className="space-y-2 pt-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{tr('reports.totalOrdersCost')}</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{tech.totalOrdersCost.toLocaleString()} {L('so‘m', 'сум', 'UZS')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{tr('reports.paidByClinic')}</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">-{tech.paidToTech.toLocaleString()} {L('so‘m', 'сум', 'UZS')}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">{tr('reports.debtDueToLab')}</span>
                    <span className={`text-base font-black font-mono ${tech.balanceDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}`}>
                      {tech.balanceDue.toLocaleString()} UZS
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const tObj = technicians.find(t => t.id === tech.id);
                      if (tObj) handleOpenTechnicianPayoutModal(tObj);
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{tr('reports.pay')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 7. TAB 4: KLINIKA RASXODLARI (OPERATIONAL EXPENSES P&L) ── */}
      {activeReportTab === 'expenses' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white dark:bg-[#0F172A] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                {tr('reports.clinicOperationalExpensesPL')}
              </h3>
              <p className="text-xs text-slate-400">
                {tr('reports.expenseBreakdownByCategoryAndTotal')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setExpenseForm({
                  expenseType: 'clinic_expense',
                  doctorId: 0,
                  technicianId: 0,
                  assistantName: '',
                  branchId: 0,
                  category: 'Стоматологические материалы',
                  amount: '',
                  paymentMethod: 'Наличные',
                  cashRegister: 'cash',
                  operatorName: user?.name || 'Kassir',
                  notes: ''
                });
                setIsExpenseModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs font-black shadow-md shadow-rose-500/20 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('reports.addExpense2')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {expensesBreakdownList.map((item, idx) => (
              <div key={idx} className="bg-white dark:bg-[#0F172A] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm text-slate-900 dark:text-white">
                    {item.category}
                  </span>
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400 font-mono">
                    {item.amount.toLocaleString()} {L('so‘m', 'сум', 'UZS')} ({item.percent}%)
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-rose-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(item.percent, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 font-medium">
                  <span>{item.count} {L('ta to‘lov operatsiyasi', 'операций выплат', 'expense transactions')}</span>
                  <span>{tr('reports.shareOfExpenses')}: {item.percent}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 7.5. TAB 5: FILIALLAR HISOBOTI & TAHLILI (BRANCH COMPARATIVE ANALYSIS) ── */}
      {activeReportTab === 'branches' && (
        <div className="space-y-6 animate-in fade-in">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#0F172A] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-600" />
                <span>{tr('reports.branchFinancialOperationalAnalysis')}</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {tr('reports.revenueExpensesNetProfitProfitabil')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-sky-300 font-bold text-xs border border-blue-200 dark:border-blue-800">
                {branches.length} {tr('reports.branches')}
              </span>
            </div>
          </div>

          {/* Branch Comparison Table */}
          <div className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-4 px-5">{tr('reports.branch')}</th>
                    <th className="py-4 px-4 text-center">{tr('reports.doctors')}</th>
                    <th className="py-4 px-4 text-center">{tr('reports.appointments')}</th>
                    <th className="py-4 px-4 text-right">{tr('reports.revenueUzs')}</th>
                    <th className="py-4 px-4 text-right">{tr('reports.expensesUzs')}</th>
                    <th className="py-4 px-4 text-right">{tr('reports.netProfit')}</th>
                    <th className="py-4 px-4 text-center">{tr('reports.margin')}</th>
                    <th className="py-4 px-4 text-right">{tr('reports.avgCheck')}</th>
                    <th className="py-4 px-5 text-right">{tr('reports.share')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {branchesFinancialList.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-sky-400 flex items-center justify-center font-bold">
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-bold text-sm text-slate-900 dark:text-white block">{b.name}</span>
                            <span className="text-[11px] text-slate-400">{b.address || '—'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 text-center font-bold text-slate-700 dark:text-slate-300">
                        {b.doctorsCount} nafar
                      </td>
                      <td className="py-4 px-4 text-center font-bold text-slate-700 dark:text-slate-300">
                        {b.completedCount} / {b.appointmentsCount}
                      </td>
                      <td className="py-4 px-4 text-right font-black font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                        {b.income.toLocaleString()}
                      </td>
                      <td className="py-4 px-4 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                        {b.expense.toLocaleString()}
                      </td>
                      <td className="py-4 px-4 text-right font-black font-mono text-sm">
                        <span className={b.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}>
                          {b.netProfit.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.margin >= 30 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>
                          {b.margin}%
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right font-mono text-slate-700 dark:text-slate-300">
                        {b.avgCheck.toLocaleString()}
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div className="bg-blue-600 h-full rounded-full" style={{ width: `${Math.min(b.percentOfTotal, 100)}%` }} />
                          </div>
                          <span className="font-bold font-mono text-xs">{b.percentOfTotal}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cards for each branch */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {branchesFinancialList.map((b) => (
              <div
                key={b.id}
                className="bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4 hover:border-blue-400 transition"
              >
                <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-sky-400 flex items-center justify-center font-black">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-black text-sm text-slate-900 dark:text-white">{b.name}</h4>
                      <p className="text-[11px] text-slate-400">{b.phone || '—'}</p>
                    </div>
                  </div>
                  <span className="text-xs font-black font-mono px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-sky-300">
                    {b.percentOfTotal}% {tr('reports.share2')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <span className="text-[10px] text-slate-400 block font-bold">{tr('reports.revenue')}</span>
                    <span className="font-black font-mono text-emerald-600 text-sm">{b.income.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <span className="text-[10px] text-slate-400 block font-bold">{tr('reports.expense2')}</span>
                    <span className="font-black font-mono text-rose-600 text-sm">{b.expense.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <span className="text-[10px] text-slate-400 block font-bold">{tr('reports.netProfit')}</span>
                    <span className="font-black font-mono text-slate-900 dark:text-white text-sm">{b.netProfit.toLocaleString()}</span>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
                    <span className="text-[10px] text-slate-400 block font-bold">{tr('reports.avgTicket')}</span>
                    <span className="font-black font-mono text-blue-600 text-sm">{b.avgCheck.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 7.6. TAB 6: VARONKA, DINAMIKA VA BUXGALTER P&L HISOBOTI ── */}
      {activeReportTab === 'funnel' && (() => {
        const marginPct = financialSummary.totalIncome > 0
          ? Math.round((financialSummary.netProfit / financialSummary.totalIncome) * 100)
          : 0;
        const funnelSteps = [
          { label: L('Yozilgan qabullar', 'Записанные приёмы', 'Booked appointments'), count: funnelAndDynamics.totalApts, dotCls: 'bg-blue-500', barCls: 'bg-blue-600 dark:bg-blue-500', widthPct: 100 },
          { label: L('Tasdiqlangan / Kelgan', 'Подтверждённые / Пришли', 'Confirmed / Arrived'), count: funnelAndDynamics.confirmedOrArrived, dotCls: 'bg-sky-500', barCls: 'bg-sky-600 dark:bg-sky-500', widthPct: 86 },
          { label: L('Yakunlangan qabullar', 'Завершённые приёмы', 'Completed visits'), count: funnelAndDynamics.completedOrDebt, dotCls: 'bg-indigo-500', barCls: 'bg-indigo-600 dark:bg-indigo-500', widthPct: 72 },
          { label: L('To‘liq to‘langan', 'Полностью оплачено', 'Fully paid'), count: funnelAndDynamics.paidCompleted, dotCls: 'bg-emerald-500', barCls: 'bg-emerald-600 dark:bg-emerald-500', widthPct: 58 },
        ];
        const fmtAxis = (v: number) =>
          v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : `${v}`;
        return (
        <div className="space-y-5 animate-in fade-in">
          {/* 1. Interactive Vertical Column Chart + Tapered Conversion Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Vertical Grouped Column Chart (7 cols) */}
            <div className="lg:col-span-7 bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col justify-between">
              <div className="flex items-start justify-between flex-wrap gap-3 mb-5">
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white tracking-tight">
                    {L('Kirim va Chiqim Dinamikasi', 'Динамика прихода и расхода', 'Income & Expense Dynamics')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {L('Tanlangan davr bo‘yicha kunlik pul oqimi', 'Ежедневный денежный поток за выбранный период', 'Daily cashflow for selected period')}
                  </p>
                </div>
                <div className="flex items-center gap-3.5 text-[11px] font-semibold bg-slate-50 dark:bg-slate-900/60 px-3 py-1.5 rounded-xl border border-slate-100 dark:border-slate-800">
                  <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> {L('Kirim', 'Приход', 'Income')}</span>
                  <span className="flex items-center gap-1.5 text-rose-700 dark:text-rose-400"><span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> {L('Chiqim', 'Расход', 'Expense')}</span>
                  <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> {L('Qaytarilgan', 'Возврат', 'Refund')}</span>
                </div>
              </div>

              {funnelAndDynamics.dailySeries.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400">
                  {L('Tanlangan davr uchun grafik ma’lumotlari yo‘q', 'Нет данных графика за выбранный период', 'No chart data for the selected period')}
                </div>
              ) : (
                <div className="relative pt-2">
                  <div className="flex items-stretch gap-2">
                    {/* Y-Axis Labels */}
                    <div className="h-56 flex flex-col justify-between text-[10px] font-mono text-slate-400 text-right pr-1 select-none shrink-0 w-10">
                      <span>{fmtAxis(funnelAndDynamics.maxDaily)}</span>
                      <span>{fmtAxis(Math.round(funnelAndDynamics.maxDaily * 0.75))}</span>
                      <span>{fmtAxis(Math.round(funnelAndDynamics.maxDaily * 0.5))}</span>
                      <span>{fmtAxis(Math.round(funnelAndDynamics.maxDaily * 0.25))}</span>
                      <span>0</span>
                    </div>

                    {/* Bars Area */}
                    <div className="flex-1 min-w-0">
                      <div className="h-56 flex items-end justify-between gap-1.5 border-b border-l border-slate-200 dark:border-slate-700/80 px-2 pb-0 relative">
                        {[0.25, 0.5, 0.75, 1].map((g) => (
                          <div
                            key={g}
                            style={{ bottom: `${g * 100}%` }}
                            className="absolute left-0 right-0 border-t border-dashed border-slate-100 dark:border-slate-800/80 pointer-events-none"
                          />
                        ))}
                        {funnelAndDynamics.dailySeries.map((day) => {
                          const incH = day.income > 0 ? Math.max(5, Math.round((day.income / funnelAndDynamics.maxDaily) * 100)) : 0;
                          const expH = day.expense > 0 ? Math.max(5, Math.round((day.expense / funnelAndDynamics.maxDaily) * 100)) : 0;
                          const refH = day.refund > 0 ? Math.max(5, Math.round((day.refund / funnelAndDynamics.maxDaily) * 100)) : 0;
                          const dayNet = day.income - day.expense - day.refund;
                          return (
                            <div key={day.date} className="flex-1 h-full flex flex-col items-center justify-end group relative min-w-[16px]">
                              {/* Hover tooltip */}
                              <div className="hidden group-hover:block absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 bg-slate-900 dark:bg-slate-800 text-white text-[11px] rounded-xl px-3 py-2 shadow-xl border border-slate-700 whitespace-nowrap pointer-events-none space-y-0.5">
                                <p className="font-bold text-slate-300 border-b border-slate-700 pb-1 mb-1">{day.date}</p>
                                <p className="text-emerald-400 font-mono font-bold">{L('Kirim', 'Приход', 'Income')}: +{day.income.toLocaleString()}</p>
                                {day.expense > 0 && <p className="text-rose-400 font-mono font-bold">{L('Chiqim', 'Расход', 'Expense')}: −{day.expense.toLocaleString()}</p>}
                                {day.refund > 0 && <p className="text-amber-400 font-mono font-bold">{L('Atkaz', 'Возврат', 'Refund')}: −{day.refund.toLocaleString()}</p>}
                                {day.discount > 0 && <p className="text-teal-300 font-mono">{L('Skidka', 'Скидка', 'Discount')}: {day.discount.toLocaleString()}</p>}
                                <p className={`font-mono font-bold pt-1 border-t border-slate-700 ${dayNet >= 0 ? 'text-sky-300' : 'text-rose-300'}`}>
                                  {L('Sof qoldiq', 'Чистый остаток', 'Net cashflow')}: {dayNet >= 0 ? '+' : ''}{dayNet.toLocaleString()}
                                </p>
                              </div>
                              <div className="w-full h-full flex items-end justify-center gap-0.5">
                                {incH > 0 && <div className="w-2 sm:w-3 bg-emerald-500 hover:bg-emerald-400 rounded-t-sm transition-all" style={{ height: `${incH}%` }} />}
                                {expH > 0 && <div className="w-2 sm:w-3 bg-rose-500 hover:bg-rose-400 rounded-t-sm transition-all" style={{ height: `${expH}%` }} />}
                                {refH > 0 && <div className="w-2 sm:w-3 bg-amber-500 hover:bg-amber-400 rounded-t-sm transition-all" style={{ height: `${refH}%` }} />}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between px-2 pt-2 text-[10px] font-mono text-slate-400 overflow-x-auto gap-1.5">
                        {funnelAndDynamics.dailySeries.map((day) => (
                          <span key={day.date} className="flex-1 text-center truncate">{day.date.slice(5)}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Visual Tapered Conversion Funnel (5 cols) */}
            <div className="lg:col-span-5 bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col justify-between space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white tracking-tight">
                    {L('Qabullar Varonkasi', 'Воронка приёмов', 'Appointment Funnel')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {L('Yozilishdan yakuniy to‘lovgacha konversiya', 'Конверсия от записи до полной оплаты', 'Conversion from booking to full payment')}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 font-mono font-bold text-xs shrink-0">
                  {funnelAndDynamics.totalApts > 0 ? Math.round((funnelAndDynamics.paidCompleted / funnelAndDynamics.totalApts) * 100) : 0}% {L('yakun', 'итог', 'paid')}
                </span>
              </div>

              <div className="space-y-2.5 py-1">
                {funnelSteps.map((st, idx) => {
                  const pct = funnelAndDynamics.totalApts > 0 ? Math.round((st.count / funnelAndDynamics.totalApts) * 100) : 0;
                  const prevCount = idx > 0 ? funnelSteps[idx - 1].count : st.count;
                  const stepPct = idx > 0 && prevCount > 0 ? Math.round((st.count / prevCount) * 100) : null;
                  return (
                    <div key={st.label} className="flex flex-col items-center">
                      <div
                        style={{ width: `${st.widthPct}%` }}
                        className={`${st.barCls} text-white rounded-xl px-3.5 py-2.5 shadow-xs flex items-center justify-between text-xs transition-all`}
                      >
                        <span className="font-semibold truncate pr-2 flex items-center gap-1.5">
                          <span className="opacity-75 font-mono text-[11px]">{idx + 1}.</span>
                          {st.label}
                        </span>
                        <span className="font-mono font-bold shrink-0 flex items-center gap-1.5">
                          <span>{st.count}</span>
                          <span className="text-[10px] bg-white/15 px-1.5 py-0.5 rounded-md">
                            {pct}%{stepPct !== null ? ` · ↑${stepPct}%` : ''}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/60 dark:border-amber-900/40 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">{L('Qarzda', 'В долг', 'Debt')}</span>
                  <span className="text-sm font-black font-mono text-amber-700 dark:text-amber-300">{funnelAndDynamics.debtCount}</span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/60 dark:border-rose-900/40 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">{L('Kelmadi', 'Не явился', 'No-show')}</span>
                  <span className="text-sm font-black font-mono text-rose-700 dark:text-rose-300">{funnelAndDynamics.noShowCount}</span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{L('Bekor', 'Отменено', 'Cancelled')}</span>
                  <span className="text-sm font-black font-mono text-slate-700 dark:text-slate-200">{funnelAndDynamics.cancelledCount}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Buxgalteriya P&L va Kassa Xulosasi (Excel o'rniga tayyor hisobot) */}
          <div className="bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white tracking-tight">
                  {L('Buxgalteriya P&L va Kassa Xulosasi', 'Бухгалтерский P&L и Сводка кассы', 'Accounting P&L & Cash Summary')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {L('Direktor va buxgalter uchun tayyor kirim-chiqim jadvali', 'Готовая сводка приходов и расходов для директора и бухгалтера', 'Ready income & expense ledger for director and accountant')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpenseForm({
                      expenseType: 'assistant_payment',
                      doctorId: 0,
                      technicianId: 0,
                      assistantName: '',
                      branchId: Number((selectedBranchFilter !== 'all' ? selectedBranchFilter : currentBranchId) || branches[0]?.id || 0),
                      category: 'Оплата ассистенту',
                      amount: '',
                      paymentMethod: 'Наличные',
                      cashRegister: 'cash',
                      operatorName: user?.name || L('Buxgalter', 'Бухгалтер', 'Accountant'),
                      notes: ''
                    });
                    setIsExpenseModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{L('Assistentga to‘lov', 'Выплата ассистенту', 'Pay assistant')}</span>
                </button>
                <button
                  type="button"
                  onClick={exportCSV}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{L('Chop etish', 'Печать', 'Print')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 text-xs">
              {/* Left: Kirimlar */}
              <div className="p-5 space-y-2">
                <p className="font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider text-[11px] mb-2.5">
                  {L('Kirimlar (Sof tushum manbalari)', 'Приходы (Источники чистой выручки)', 'Income (Net Revenue Sources)')}
                </p>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Banknote className="w-3.5 h-3.5 text-emerald-500" /> {tr('reports.cashDrawer')}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">+{financialSummary.cashIncome.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><CreditCard className="w-3.5 h-3.5 text-blue-500" /> {tr('reports.cardTerminal')}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">+{financialSummary.terminalIncome.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Smartphone className="w-3.5 h-3.5 text-purple-500" /> {tr('reports.onlinePayments')}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">+{financialSummary.onlineIncome.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Landmark className="w-3.5 h-3.5 text-indigo-500" /> {tr('reports.bankAccount')}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">+{financialSummary.bankIncome.toLocaleString()} UZS</span>
                </div>
                {financialSummary.totalRefund > 0 && (
                  <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                    <span className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                      <RefreshCw className="w-3.5 h-3.5 text-amber-500" />
                      {L('Qaytarilgan / Atkaz (tushumdan ayrilgan)', 'Возвраты / отказ (вычтено из прихода)', 'Refunds (deducted from revenue)')}
                    </span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400">−{financialSummary.totalRefund.toLocaleString()} UZS</span>
                  </div>
                )}
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-teal-700 dark:text-teal-300">
                    <Tag className="w-3.5 h-3.5 text-teal-500" />
                    {L('Berilgan skidkalar', 'Выданные скидки', 'Discounts given')} ({financialSummary.discountCount})
                  </span>
                  <span className="font-mono font-bold text-teal-600 dark:text-teal-400">−{financialSummary.totalDiscount.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between pt-2.5 font-bold text-sm text-emerald-600 dark:text-emerald-400">
                  <span>{L('Jami Sof Kirim', 'Итого чистый приход', 'Total Net Income')}</span>
                  <span className="font-mono">+{financialSummary.totalIncome.toLocaleString()} UZS</span>
                </div>
              </div>

              {/* Right: Chiqimlar (Qaytarish chiqim hisoblanmaydi!) */}
              <div className="p-5 space-y-2">
                <p className="font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider text-[11px] mb-2.5">
                  {L('Chiqimlar (Faqat xarajatlar)', 'Расходы (Только затраты)', 'Expenses (Operating Only)')}
                </p>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Stethoscope className="w-3.5 h-3.5 text-rose-500" /> {L('Doktorlar oyligi / avansi', 'Зарплата / аванс врачей', 'Doctors salary / advances')}</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">−{funnelAndDynamics.doctorPayrollTotal.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Building2 className="w-3.5 h-3.5 text-orange-500" /> {L('Texniklar (Laboratoriya)', 'Зубные техники (Лаб)', 'Dental Technicians (Lab)')}</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">−{funnelAndDynamics.technicianPayoutTotal.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Users className="w-3.5 h-3.5 text-teal-500" /> {L('Assistentlar oyligi / to‘lovi', 'Выплаты ассистентам', 'Assistants payroll / payouts')}</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">−{funnelAndDynamics.assistantPayoutTotal.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/60">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><TrendingUp className="w-3.5 h-3.5 text-slate-400 rotate-180" /> {L('Klinika rasxodlari', 'Расходы клиники', 'Clinic operating expenses')}</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">−{funnelAndDynamics.clinicOpsExpenseTotal.toLocaleString()} UZS</span>
                </div>
                <div className="flex items-center justify-between pt-2.5 font-bold text-sm text-rose-600 dark:text-rose-400">
                  <span>{L('Jami Chiqim', 'Итого расходов', 'Total Expenses')}</span>
                  <span className="font-mono">−{financialSummary.totalExpense.toLocaleString()} UZS</span>
                </div>
              </div>
            </div>

            {/* Net Profit Footer Bar */}
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-slate-500 dark:text-slate-400">
                <span>{L('Skidka', 'Скидка', 'Discount')}: <strong className="font-mono text-teal-600 dark:text-teal-400">−{financialSummary.totalDiscount.toLocaleString()} UZS</strong></span>
                <span>{L('Bemorlar qarzi', 'Долги пациентов', 'Patient debts')}: <strong className="font-mono text-amber-600 dark:text-amber-400">{financialSummary.totalPatientDebt.toLocaleString()} UZS</strong></span>
                <span>{L('Marja', 'Маржа', 'Margin')}: <strong className="font-mono text-slate-700 dark:text-slate-200">{marginPct}%</strong></span>
              </div>
              <div className="flex items-center gap-2 text-sm font-black">
                <span className="text-slate-600 dark:text-slate-300">{L('Sof Kassa Qoldig‘i', 'Чистый остаток кассы', 'Net Cash Balance')}:</span>
                <span className={`font-mono ${financialSummary.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {financialSummary.netProfit >= 0 ? '+' : ''}{financialSummary.netProfit.toLocaleString()} UZS
                </span>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── 8. MODAL 1: + KIRIM QILISH (QUICK INCOME) ── */}
      {isIncomeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-emerald-600">
                <ArrowDownLeft className="w-5 h-5" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {tr('reports.addCashIncome')}
                </h3>
              </div>
              <button onClick={() => setIsIncomeModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveIncome} className="space-y-3">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.patient')}
                </label>
                <select
                  value={incomeForm.patientId}
                  onChange={e => {
                    const pid = Number(e.target.value);
                    const pat = patients.find(p => p.id === pid);
                    setIncomeForm({
                      ...incomeForm,
                      patientId: pid,
                      patientName: pat ? pat.full_name : ''
                    });
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none"
                >
                  <option value={0}>{tr('reports.selectPatient')}</option>
                  {patients.map(p => (
                    <option key={p.id} value={p.id}>{p.full_name} ({p.phone})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.doctor')}
                </label>
                <select
                  value={incomeForm.doctorId}
                  onChange={e => {
                    const did = Number(e.target.value);
                    const doc = employees.find(d => d.id === did);
                    setIncomeForm({
                      ...incomeForm,
                      doctorId: did,
                      doctorName: doc ? doc.full_name : ''
                    });
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none"
                >
                  <option value={0}>{tr('reports.selectDoctor')}</option>
                  {employees.filter(e => e.role === 'doctor').map(d => (
                    <option key={d.id} value={d.id}>{d.full_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.incomeAmountUzs')}
                </label>
                <input
                  type="number"
                  required
                  step="10000"
                  min="1000"
                  placeholder={L('masalan: 500000', 'например: 500000', 'e.g. 500000')}
                  value={incomeForm.amount}
                  onChange={e => setIncomeForm({ ...incomeForm, amount: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-black font-mono text-emerald-600 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {tr('reports.paymentMethod')}
                  </label>
                  <select
                    value={incomeForm.paymentMethod}
                    onChange={e => {
                      const pm = e.target.value;
                      let cr = 'cash';
                      if (pm.includes('Карта')) cr = 'terminal';
                      else if (pm.includes('Click') || pm.includes('Payme')) cr = 'online';
                      else if (pm.includes('Перечисление')) cr = 'bank_transfer';
                      setIncomeForm({ ...incomeForm, paymentMethod: pm, cashRegister: cr });
                    }}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold outline-none"
                  >
                    <option value="Наличные">{tr('reports.cash2')}</option>
                    <option value="Карта / Терминал">{tr('reports.cardTerminal2')}</option>
                    <option value="Click / Payme">{tr('reports.clickPayme')}</option>
                    <option value="Перечисление (Расчетный счет)">{tr('reports.bankTransfer2')}</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {tr('reports.category')}
                  </label>
                  <select
                    value={incomeForm.category}
                    onChange={e => setIncomeForm({ ...incomeForm, category: e.target.value })}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold outline-none"
                  >
                    <option value="Оплата приема">{tr('reports.appointmentPayment')}</option>
                    <option value="Предоплата">{tr('reports.prepayment')}</option>
                    <option value="Погашение долга">{tr('reports.debtSettlement')}</option>
                    <option value="Прочие доходы">{tr('reports.otherIncome')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.notes')}
                </label>
                <input
                  type="text"
                  placeholder={L('masalan: Qabul to‘lovi yoki kassa kirimi', 'например: Оплата приёма или приход в кассу', 'e.g. Visit payment or cash income')}
                  value={incomeForm.notes}
                  onChange={e => setIncomeForm({ ...incomeForm, notes: e.target.value })}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsIncomeModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 text-xs font-bold">
                  {tr('reports.cancel')}
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm">
                  {tr('reports.saveIncome')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 9. MODAL 2: - CHIQIM QILISH (AVANS, TEXNIK TO‘LOVI, RASXOD) ── */}
      {isExpenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-rose-600">
                <ArrowUpRight className="w-5 h-5" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {expenseForm.expenseType === 'doctor_advance'
                    ? tr('reports.disburseDoctorAdvance2')
                    : expenseForm.expenseType === 'technician_payment'
                    ? tr('reports.payDentalTechnician')
                    : tr('reports.addClinicExpense')}
                </h3>
              </div>
              <button onClick={() => setIsExpenseModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-3">
              {/* Type Switcher */}
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.expenseType')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl font-bold text-[10px]">
                  <button
                    type="button"
                    onClick={() => setExpenseForm({ ...expenseForm, expenseType: 'doctor_advance', category: 'Аванс врачу', doctorId: 0 })}
                    className={`py-1.5 rounded-lg transition ${expenseForm.expenseType === 'doctor_advance' ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-xs' : 'text-slate-500'}`}
                  >
                    👨‍⚕️ {tr('reports.doctor2')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpenseForm({ ...expenseForm, expenseType: 'technician_payment', category: 'Оплата технику', technicianId: 0 })}
                    className={`py-1.5 rounded-lg transition ${expenseForm.expenseType === 'technician_payment' ? 'bg-white dark:bg-slate-700 text-amber-600 shadow-xs' : 'text-slate-500'}`}
                  >
                    🏢 {tr('reports.technician')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpenseForm({ ...expenseForm, expenseType: 'assistant_payment', category: 'Оплата ассистенту', doctorId: 0 })}
                    className={`py-1.5 rounded-lg transition ${expenseForm.expenseType === 'assistant_payment' ? 'bg-white dark:bg-slate-700 text-teal-600 shadow-xs' : 'text-slate-500'}`}
                  >
                    🩺 {L('Assistent', 'Ассистент', 'Assistant')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpenseForm({ ...expenseForm, expenseType: 'clinic_expense', category: 'Стоматологические материалы' })}
                    className={`py-1.5 rounded-lg transition ${expenseForm.expenseType === 'clinic_expense' ? 'bg-white dark:bg-slate-700 text-rose-600 shadow-xs' : 'text-slate-500'}`}
                  >
                    📉 {tr('reports.expense3')}
                  </button>
                </div>
              </div>

              {/* Conditional: Doctor select */}
              {expenseForm.expenseType === 'doctor_advance' && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {tr('reports.doctorRecipient')}
                  </label>
                  <select
                    value={expenseForm.doctorId}
                    required
                    onChange={e => setExpenseForm({ ...expenseForm, doctorId: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none"
                  >
                    <option value={0}>{tr('reports.selectDoctor2')}</option>
                    {employees.filter(e => e.role === 'doctor').map(d => (
                      <option key={d.id} value={d.id}>{d.full_name} ({d.specialty})</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditional: Assistant / Staff free-text name + quick picks */}
              {expenseForm.expenseType === 'assistant_payment' && (
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300 block">
                    {L('Assistent ismi', 'Имя ассистента', 'Assistant name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={expenseForm.assistantName}
                    onChange={e => setExpenseForm({ ...expenseForm, assistantName: e.target.value })}
                    placeholder={L('Masalan: Madina / Dilnoza', 'Например: Мадина / Дилноза', 'e.g. Madina / Dilnoza')}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500"
                  />
                  {employees.filter(e => e.role !== 'doctor' && e.role !== 'technician').length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {employees.filter(e => e.role !== 'doctor' && e.role !== 'technician').slice(0, 6).map((emp) => (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => setExpenseForm({ ...expenseForm, assistantName: emp.full_name })}
                          className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-[10px] font-bold hover:bg-teal-100"
                        >
                          {emp.full_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Conditional: Technician select */}
              {expenseForm.expenseType === 'technician_payment' && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {tr('reports.technicianLab')}
                  </label>
                  <select
                    value={expenseForm.technicianId}
                    required
                    onChange={e => setExpenseForm({ ...expenseForm, technicianId: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none"
                  >
                    <option value={0}>{tr('reports.selectTechnician')}</option>
                    {technicians.map(tech => (
                      <option key={tech.id} value={tech.id}>{tech.name} ({tech.lab_name})</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditional: Clinic Expense Category */}
              {expenseForm.expenseType === 'clinic_expense' && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {tr('reports.expenseCategory')}
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={e => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold outline-none"
                  >
                    <option value="Стоматологические материалы">{tr('reports.dentalMaterials')}</option>
                    <option value="Аренда помещений и коммунальные">{tr('reports.facilityRentUtilities')}</option>
                    <option value="Маркетинг, реклама и CRM">{tr('reports.marketingAds')}</option>
                    <option value="Зарплатный фонд персонала">{tr('reports.staffPayroll')}</option>
                    <option value="Хозяйственные расходы">{tr('reports.officeHousehold')}</option>
                    <option value="Прочие расходы">{tr('reports.otherExpenses')}</option>
                  </select>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.expenseAmountUzs')}
                </label>
                <input
                  type="number"
                  required
                  step="10000"
                  min="1000"
                  placeholder={L('masalan: 1000000', 'например: 1000000', 'e.g. 1000000')}
                  value={expenseForm.amount}
                  onChange={e => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-black font-mono text-rose-600 outline-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.fromWhichCashRegister')}
                </label>
                <select
                  value={expenseForm.cashRegister}
                  onChange={e => {
                    const cr = e.target.value;
                    let pm = 'Наличные';
                    if (cr === 'terminal') pm = 'Карта / Терминал';
                    else if (cr === 'bank_transfer') pm = 'Перечисление (Расчетный счет)';
                    else if (cr === 'online') pm = 'Click / Payme';
                    setExpenseForm({ ...expenseForm, cashRegister: cr, paymentMethod: pm });
                  }}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold outline-none"
                >
                  <option value="cash">{tr('reports.cashRegisterOption').replace('{bal}', financialSummary.cashBalance.toLocaleString())}</option>
                  <option value="bank_transfer">{tr('reports.bankTransfer')}</option>
                  <option value="terminal">{tr('reports.terminal2')}</option>
                  <option value="online">{tr('reports.online2')}</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {tr('reports.notesPurpose')}
                </label>
                <input
                  type="text"
                  placeholder="masalan: 1-yarm oylik avansi yoki hisob to‘lovi"
                  value={expenseForm.notes}
                  onChange={e => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setIsExpenseModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 text-xs font-bold">
                  {tr('reports.cancel')}
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm">
                  {tr('reports.confirmExpense')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
