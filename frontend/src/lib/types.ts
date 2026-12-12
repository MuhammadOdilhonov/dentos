export interface DoctorCertificate {
  id: string;
  title: string;
  issuer: string;
  year: string;
  file_url?: string;
  preview?: string;
}

export interface DoctorDiploma {
  id: string;
  degree: string;
  institution: string;
  year: string;
  specialty: string;
  file_url?: string;
}

export type UserRole = 'superadmin' | 'director' | 'deputy_director' | 'admin' | 'doctor' | 'kassa' | 'nurse' | 'technician';

export interface Branch {
  id: number;
  clinic?: number | null;
  name: string;
  address: string;
  phone: string;
  location_url?: string;
  use_global_telegram: boolean;
  telegram_bot_token?: string;
  telegram_chat_id?: string;
  telegram_phone?: string;
  whatsapp_phone?: string;
  include_location_in_sms: boolean;
  is_active: boolean;
  doctors_count?: number;
  chairs_count?: number;
  created_at?: string;
}

export interface WorkplaceItem {
  id: number | string;
  name: string;
  color: string;
  clinic?: number | null;
  branch?: number | null;
  branch_name?: string;
  defaultDoc?: string;
  is_active?: boolean;
}

export interface SpecialtyItem {
  id: number | string;
  name: string;        // kanonik nom (ruscha) — xodim.specialty shu matnda saqlanadi
  name_ru?: string;
  name_uz?: string;
  name_en?: string;
  is_default?: boolean; // GLOBAL standart — barcha klinikaga ko'rinadi, o'chirib bo'lmaydi
  clinic?: number | null;
  is_active?: boolean;
}

// Mutaxassislik nomini joriy til bo'yicha ko'rsatish (uz→uz, ru→ru, en→en),
// tarjima bo'lmasa kanonik name ga qaytadi.
export function specialtyLabel(s: SpecialtyItem, lang: string): string {
  if (lang === 'uz') return s.name_uz || s.name_ru || s.name;
  if (lang === 'en') return s.name_en || s.name_ru || s.name;
  return s.name_ru || s.name;
}

export interface EmployeeScheduleInterval {
  id?: string;
  start_hour: string;
  start_min: string;
  end_hour: string;
  end_min: string;
  chair?: string;
}

export interface EmployeeScheduleException {
  date: string; // YYYY-MM-DD
  is_workday: boolean;
  intervals?: EmployeeScheduleInterval[];
}

export interface EmployeeDaySchedule {
  day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
  labelUz: string;
  labelRu: string;
  labelEn: string;
  enabled: boolean;
  is_workday?: boolean;
  branch?: number | null;      // shu kuni shifokor ishlaydigan filial (filial almashinuvi uchun)
  branch_name?: string;
  intervals: EmployeeScheduleInterval[];
}

export interface Employee {
  id: number;
  full_name: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  role: UserRole;
  avatar?: string;
  chair: string;
  room?: string;
  specialty: string;
  color: string;
  phone: string;
  phone_extra?: string;
  email?: string;
  gender?: 'male' | 'female';
  salary_rate?: string | number;
  commission_rate?: number;
  experience_years?: number;
  bio?: string;
  address?: string;
  birth_date?: string;
  schedule?: string;
  schedule_details?: EmployeeDaySchedule[];
  schedule_exceptions?: EmployeeScheduleException[];
  working_hours?: string;
  assigned_chairs?: string[];
  certificates?: DoctorCertificate[];
  diplomas?: DoctorDiploma[];
  is_active: boolean;
  status?: 'active' | 'on_leave' | 'inactive';
  can_login?: boolean;
  username?: string;
  password?: string;
  naryad_type?: 'clinic' | 'personal';
  clinic?: number | null;
  branch?: number | null;
  branch_name?: string;
}

export interface TechnicianPriceItem {
  id: string;
  name: string;
  nameUz?: string;
  nameRu?: string;
  nameEn?: string;
  category: string;
  price: number;
  lead_days?: number;
  turnaround_days?: number;
  material?: string;
}

export interface DentalTechnician {
  id: number;
  name: string;
  lab_name: string;
  phone: string;
  username: string;
  password?: string;
  linked_clinics: string[];
  price_list: TechnicianPriceItem[];
  color?: string; // hex color or gradient preset
  avatar?: string; // logo or photo URL / base64
  is_active: boolean;
  created_at?: string;
}

export interface PlatformSetting {
  id?: number;
  clinic_name: string;
  plan_tier: string;
  storage_quota_gb: number;
  storage_used_gb: number;
  cloud_storage_quota_gb?: number;
  server_storage_quota_gb?: number;
  enabled_modules: Record<string, boolean>;
  max_doctors: number;
  updated_at?: string;
}

export interface Patient {
  id: number;
  full_name: string;
  phone: string;
  category_status: string;
  gender?: string;
  birth_date?: string;
  balance: number;
  medical_history?: string;
  notes?: string;
  avatar_color?: string;
  service_lang?: 'uz' | 'ru' | 'en'; // xizmat tili — xabar shu tilda yuboriladi
  default_percent?: number | null;
  source?: 'dentos' | 'excel';
  created_at: string;
  clinic?: number | null;
  branch?: number | null;
  branch_name?: string | null;
  assigned_doctor?: number | null;
  assigned_doctor_name?: string | null;
  photo?: string;
  attachments?: string[];
  has_stale?: boolean;
  total_apts?: number;
}

export interface PatientPageResponse {
  results: Patient[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
  counts: {
    all: number;
    debt: number;
    stale: number;
    incomplete: number;
    good: number;
  };
  source_counts: {
    all: number;
    dentos: number;
    excel: number;
  };
}

export type AppointmentStatus =
  | 'new'
  | 'confirmed'
  | 'unconfirmed'
  | 'late'
  | 'arrived'
  | 'in_progress'
  | 'waiting_bill'
  | 'cancelled'
  | 'no_show'
  | 'completed'
  | 'debt'
  | 'reserved'
  | 'blocked';

export interface Appointment {
  id: number;
  clinic?: number | null;
  patient: number;
  patient_name: string;
  patient_phone: string;
  patient_service_lang?: 'uz' | 'ru' | 'en';
  doctor: number;
  doctor_name: string;
  doctor_color?: string;
  start_time: string; // ISO string
  end_time: string;   // ISO string
  treatment_notes: string;
  procedure?: string;
  sms_sent: boolean;
  status: AppointmentStatus;
  color_code: string;
  price: number;
  paid_amount: number;
  chair_name: string;
  branch?: number | null;
  branch_name?: string;
  branch_address?: string;
  branch_phone?: string;
  branch_location_url?: string;
  created_at?: string;
}

// A single struck service line kept in the persisted checkout draft (per patient).
export interface NaryadDraftItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  doctor: string;
  duration?: string;
}

// Activity log entry (who / when / why) for a naryad added or removed.
export interface NaryadLogEntry {
  doctor_id?: number;
  unitPrice?: number;
  quantity?: number;
  teeth?: string[];
  percent?: number;
  doctor_share?: number;
  clinic_share?: number;
  note?: string;
  created_at?: string;
  id: number;
  naryad_id?: string | number;
  patient_id?: number;
  patient_name?: string;
  action: 'added' | 'removed';
  status?: 'active' | 'cancelled';
  title: string;
  author: string;
  date: string;
  price: number;
  isDebt?: boolean;
  doctor?: string;
  cancelled_by?: string;
  cancelled_date?: string;
  reason?: string;
}

export interface TreatmentProcedureItem {
  id: string | number;
  title: string;
  teeth?: string;
  quantity: number;
  price: number;
  doctor?: string;
  doctor_id?: number | string;
  category?: string;
  date?: string;
  duration?: string;
  is_ordered?: boolean;
  naryad_id?: number | string;
}

export interface TreatmentPlanStage {
  id: number;
  title: string;
  description: string;
  cost: number;
  status: 'Выполнено' | 'В процессе' | 'Запланировано' | 'Отменено';
  doctor: string;
  procedures: TreatmentProcedureItem[];
}

export interface TreatmentPlanVariant {
  id: string | number;
  name: string;
  stages: TreatmentPlanStage[];
}

export interface TreatmentPlan {
  id: string | number;
  patient?: number | string;
  patient_id?: number | string;
  title: string;
  freeze_prices?: boolean;
  status?: 'Согласован' | 'Согласован с пациентом' | 'На согласовании' | 'В процессе' | 'Завершен' | 'Запланировано';
  stages: TreatmentPlanStage[];
  variants?: TreatmentPlanVariant[];
  active_variant_id?: string | number;
  curator?: string;
  doctor_name?: string;
  created_at?: string;
  notes?: string;
}


// Service group / category (32desk «Услуга») — left panel, managed by the Director
export interface ServiceCategory {
  id: string;
  clinic?: number | null;
  branch?: number | null;
  branch_name?: string;
  name: string;
  description?: string;
  show_in_calendar?: boolean;
  item_count?: number;
  created_at?: string;
}

// One package sub-item inside a procedure (32desk «Пакет» tab)
export interface NaryadPackageItem {
  service_id?: string;
  name: string;
  qty: number;
  price: number;
}

// Service / Naryad catalog item managed by the Director
export interface NaryadCatalogItem {
  id: string;
  clinic?: number | null;
  branch?: number | null;
  branch_name?: string;
  name: string;
  category: string;              // legacy text (kept in sync with category_ref name)
  category_ref?: string | null;  // FK → ServiceCategory
  category_name?: string;        // read-only resolved name from server
  code?: string;
  base_price: number;
  default_percent?: number;
  description?: string;
  // 32desk «Основные» metadata
  duration_min?: number | null;
  buffer_min?: number | null;
  price_fixed?: boolean;
  duration_fixed?: boolean;
  show_in_calendar?: boolean;
  // 32desk other tabs
  package_items?: NaryadPackageItem[];
  diagnoses?: { code?: string; name: string }[];
  manipulations?: { name: string; note?: string }[];
  reminder_enabled?: boolean;
  reminder_days?: number | null;
  created_at?: string;
}

// Doctor-specific naryad assignment with custom price and commission percentage
export interface DoctorNaryadAssignment {
  id: string;
  doctor_id: number;
  naryad_id: string;
  name: string;
  category: string;
  custom_price: number;
  commission_percent: number;
  is_custom_price?: boolean; // false = standard catalog price, true = doctor-specific custom price
  notes?: string;
}

export interface FinancialTransaction {
  id: number;
  clinic?: number | null;
  appointment?: number;
  patient?: number;
  patient_name?: string;
  doctor?: number;
  doctor_name?: string;
  technician?: number;
  technician_name?: string;
  amount: number;
  discount_amount?: number;
  type: 'income' | 'expense';
  category: string;
  is_prepayment?: boolean;
  payment_method: string;
  cash_register?: 'cash' | 'terminal' | 'online' | 'bank_transfer' | string;
  operator_name?: string;
  branch?: number | null;
  branch_name?: string;
  date: string;
  notes?: string;
}

export interface ClinicTask {
  id: number;
  clinic?: number | null;
  title: string;
  description?: string;
  assignee?: number;
  assignee_name?: string;
  creator?: number;
  creator_name?: string;
  creator_role?: string;
  completed_by?: number | string;
  completed_by_name?: string;
  completed_at?: string;
  stage?: 'new' | 'in_progress' | 'review' | 'completed';
  patient?: number;
  patient_name?: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'completed';
  due_date?: string;
  start_date?: string;
  task_type?: 'treatment' | 'reminder' | 'call' | 'general';
  service?: string;
  branch?: number | null;
  branch_name?: string;
  created_at?: string;
}

export interface WarehouseItem {
  id: number;
  clinic?: number | null;
  branch?: number | null;
  branch_name?: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  min_quantity: number;
  cost: number;
  updated_at?: string;
}

export interface DentalLabOrder {
  id: number;
  clinic?: number | null;
  order_number?: string;
  patient: number;
  patient_name: string;
  patient_phone?: string;
  doctor: number;
  doctor_name: string;
  technician?: number;
  technician_name: string;
  tooth_numbers: string;
  work_type: string;
  implant_system?: string;
  fixation_type?: string;
  status: string; // biriktirildi | chiqarilvoti | texnik oldi | texnik chiqarvorvoti | klinika oldi
  color_shade: string;
  shade_details?: {
    cervical?: string;
    body?: string;
    incisal?: string;
    notes?: string;
    primary?: string;
    per_tooth?: Record<string, string>;
  };
  teeth_diagnoses?: Record<string, string>;
  attached_items?: {
    slepki?: string;
    lozhka?: string;
    registrator_prikusa?: string;
    transfer_system?: string;
    transfer_count?: number;
    has_analog?: boolean;
    analog_count?: number;
    has_photo?: boolean;
    has_xray?: boolean;
    has_scan?: boolean;
    scan_zip_url?: string;
    scan_files?: Array<{ name: string; size: number }>;
    xray_zip_url?: string;
    xray_files?: Array<{ name: string; size: number }>;
  };
  tech_received_items?: {
    slepki_ok?: boolean;
    lozhka_ok?: boolean;
    registrator_ok?: boolean;
    transfer_ok?: boolean;
    analog_ok?: boolean;
    notes?: string;
    received_at?: string;
  };
  return_items?: {
    work_ready?: boolean;
    lozhka_returned?: boolean;
    transfer_returned?: boolean;
    analog_returned?: boolean;
    notes?: string;
    dispatched_at?: string;
  };
  clinic_received_items?: {
    work_ok?: boolean;
    lozhka_ok?: boolean;
    transfer_ok?: boolean;
    analog_ok?: boolean;
    received_at?: string;
    received_by?: string;
  };
  received_date?: string; // Kelgan sana (Keladi)
  due_date: string; // Ketadigan sana (Ketadi)
  primerka_date?: string;
  zdacha_date?: string;
  dispatch_status?: string; // in_lab, ready_for_dispatch, dispatched
  clinic_name?: string;
  clinic_logo?: string;
  branch?: number | null;
  branch_name?: string;
  destination_branch?: number | null;
  destination_branch_name?: string;
  doctor_branch_id?: number | null;
  doctor_branch_name?: string;
  sent_date?: string;
  completed_date?: string;
  cost: number; // Texnik belgilagan narx
  clinic_price?: number; // Klinikadagi narx
  orthopedist_wishes?: string;
  patient_wishes?: string;
  notes?: string;
  created_at?: string;
}

export interface StorageBreakdownItem {
  label?: string;
  bytes: number;
  mb: number;
  gb: number;
  count: number;
}

export interface StorageCategoryData {
  storage_name: string;
  quota_gb: number;
  used_bytes: number;
  used_mb: number;
  used_gb: number;
  free_gb: number;
  free_mb?: number;
  usage_percent: number;
  warning: boolean;
  warning_threshold_gb: number;
  warning_message: string;
  limit_exceeded: boolean;
  breakdown: Record<string, StorageBreakdownItem>;
}

export interface ClinicStorageDetail {
  clinic_id: number;
  clinic_name: string;
  cloud: StorageCategoryData;
  server: StorageCategoryData;
}

export interface ClinicTenant {
  id: number;
  name: string;
  logo: string;
  branch: string;
  director_name: string;
  phone: string;
  plan_tier: string;
  max_doctors: number | null;
  max_branches?: number | null;
  role_limits?: Record<string, number>;
  patient_sharing_mode?: 'isolated' | 'branch' | 'shared';
  max_technicians?: number | null;
  billing_cycle?: 'monthly' | 'annual';
  subscription_started_at?: string | null;
  subscription_expires_at?: string | null;
  days_remaining?: number | null;
  branches_count?: number;
  role_counts?: Record<string, number>;
  doctors_count?: number;
  patients_count?: number;
  dentos_patients_count?: number;
  excel_patients_count?: number;
  storage_quota_gb: number;
  storage_used_gb: number;
  cloud_storage_quota_gb?: number;
  server_storage_quota_gb?: number;
  cloud_storage_used_gb?: number;
  server_storage_used_gb?: number;
  cloud_warning?: boolean;
  server_warning?: boolean;
  storage_detail?: ClinicStorageDetail;
  enabled_modules: {
    sms?: boolean;
    telegram?: boolean;
    whatsapp?: boolean;
    lab?: boolean;
    foto?: boolean;
    rentgen?: boolean;
    skan?: boolean;
    charts_3d?: boolean;
    chairs?: boolean;
    commissions?: boolean;
    warehouse?: boolean;
    reports?: boolean;
    tasks?: boolean;
    pulse?: boolean;
    auto_reminders?: boolean;
    ai_agent?: boolean;
    branches_create?: boolean;
    [key: string]: boolean | undefined;
  };
  linked_technicians: number[];
  has_auto_reminders?: boolean;
  has_ai_agent?: boolean;
  ai_agent_settings?: any;
  status: 'active' | 'paused';
  director_email?: string;
  director_password?: string;
  credentials?: {
    email: string;
    password: string;
    role: string;
    full_name: string;
    clinic_id: number;
    clinic_name: string;
  };
  created_at?: string;
}

export interface ClinicDossierData {
  clinic: ClinicTenant;
  employees: Employee[];
  patients: Patient[];
  patients_count?: number;
  dentos_patients_count?: number;
  excel_patients_count?: number;
  storage: {
    quota_gb: number;
    used_gb: number;
    free_gb: number;
    usage_percent: number;
    warning?: boolean;
    cloud?: StorageCategoryData;
    server?: StorageCategoryData;
    breakdown: {
      dicom_kt_gb: number;
      photos_gb: number;
      backups_gb: number;
    };
  };
  linked_technicians: DentalTechnician[];
  all_available_technicians: DentalTechnician[];
}

export interface DashboardStats {
  today: string;
  total_appointments_today: number;
  completed_today: number;
  in_progress_today: number;
  income_today: number;
  expense_today: number;
  cash_balance: number;
  total_patients: number;
  pending_tasks: number;
  tasks_badge_count: number;
  doctors: {
    id: number;
    name: string;
    specialty: string;
    avatar?: string;
    chair: string;
    appointments_count: number;
  }[];
}

export interface ClinicNotification {
  id: string;
  kind:
    | 'confirmed'
    | 'late'
    | 'cancelled'
    | 'no_show'
    | 'waiting_bill'
    | 'reschedule'
    | 'new'
    | 'human_requested'
    | 'telegram_reply'
    | 'telegram_reminder'
    | 'sms_sent'
    | string;
  source: 'appointment' | 'telegram' | 'sms' | string;
  patient_id?: number | null;
  appointment_id?: number | null;
  patient_name: string;
  phone?: string;
  doctor_name?: string;
  time_label?: string;
  message?: string;
  status?: string;
  timestamp: string;
}
