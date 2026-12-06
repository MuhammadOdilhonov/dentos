export type PlanTier = 'Solo' | 'Start' | 'Standard' | 'Pro' | 'VIP';

export type PatientSharingMode = 'isolated' | 'branch' | 'shared';

export const ALL_MODULE_KEYS = [
  'foto',
  'rentgen',
  'skan',
  'lab',
  'warehouse',
  'reports',
  'tasks',
  'pulse',
  'chairs',
  'commissions',
  'sms',
  'telegram',
  'whatsapp',
  'auto_reminders',
  'ai_agent',
  'branches_create',
] as const;

export type ClinicModuleKey = (typeof ALL_MODULE_KEYS)[number];

export interface TariffPreset {
  key: PlanTier;
  label: string;
  tagline: string;
  priceMonthly: number;
  priceLabel: string;
  max_doctors: number | null;
  max_branches: number | null;
  role_limits: Record<string, number>;
  patient_sharing_mode: PatientSharingMode;
  server_storage_quota_gb: number;
  cloud_storage_quota_gb: number;
  max_technicians: number | null;
  technicianAddonPrice: number;
  enabled_modules: Record<ClinicModuleKey, boolean>;
}

const ALL_FALSE: Record<ClinicModuleKey, boolean> = {
  foto: false,
  rentgen: false,
  skan: false,
  lab: false,
  warehouse: false,
  reports: false,
  tasks: false,
  pulse: false,
  chairs: false,
  commissions: false,
  sms: false,
  telegram: false,
  whatsapp: false,
  auto_reminders: false,
  ai_agent: false,
  branches_create: false,
};

const ALL_TRUE: Record<ClinicModuleKey, boolean> = {
  foto: true,
  rentgen: true,
  skan: true,
  lab: true,
  warehouse: true,
  reports: true,
  tasks: true,
  pulse: true,
  chairs: true,
  commissions: true,
  sms: true,
  telegram: true,
  whatsapp: true,
  auto_reminders: true,
  ai_agent: true,
  branches_create: true,
};

export const TARIF_PRESETS: Record<PlanTier, TariffPreset> = {
  Solo: {
    key: 'Solo',
    label: '1. Solo',
    tagline: 'Yakka shifokor kabineti',
    priceMonthly: 149000,
    priceLabel: "149 000 so'm",
    max_doctors: 1,
    max_branches: 1,
    role_limits: { director: 0, deputy_director: 0, admin: 0, kassa: 0, doctor: 1 },
    patient_sharing_mode: 'isolated',
    server_storage_quota_gb: 0.5,
    cloud_storage_quota_gb: 0,
    max_technicians: 0,
    technicianAddonPrice: 100000,
    enabled_modules: { ...ALL_FALSE },
  },
  Start: {
    key: 'Start',
    label: '2. Start',
    tagline: 'Kichik klinika (3 doktor)',
    priceMonthly: 390000,
    priceLabel: "390 000 so'm",
    max_doctors: 3,
    max_branches: 1,
    role_limits: { director: 1, deputy_director: 0, admin: 1, kassa: 1, doctor: 3 },
    patient_sharing_mode: 'isolated',
    server_storage_quota_gb: 2,
    cloud_storage_quota_gb: 0,
    max_technicians: 0,
    technicianAddonPrice: 100000,
    enabled_modules: {
      ...ALL_FALSE,
      reports: true,
      tasks: true,
      warehouse: true,
      chairs: true,
      commissions: true,
    },
  },
  Standard: {
    key: 'Standard',
    label: '3. Standard',
    tagline: "O'rta klinika + Foto & Telegram",
    priceMonthly: 790000,
    priceLabel: "790 000 so'm",
    max_doctors: 7,
    max_branches: 1,
    role_limits: { director: 1, deputy_director: 1, admin: 2, kassa: 2, doctor: 7 },
    patient_sharing_mode: 'isolated',
    server_storage_quota_gb: 3,
    cloud_storage_quota_gb: 300,
    max_technicians: 0,
    technicianAddonPrice: 100000,
    enabled_modules: {
      ...ALL_FALSE,
      reports: true,
      tasks: true,
      warehouse: true,
      chairs: true,
      commissions: true,
      foto: true,
      pulse: true,
      sms: true,
      telegram: true,
      auto_reminders: true,
    },
  },
  Pro: {
    key: 'Pro',
    label: '4. Pro',
    tagline: 'Tarmoq klinika (3 filialgacha, 1 TB)',
    priceMonthly: 1590000,
    priceLabel: "1 590 000 so'm",
    max_doctors: 15,
    max_branches: 3,
    role_limits: {},
    patient_sharing_mode: 'shared',
    server_storage_quota_gb: 5,
    cloud_storage_quota_gb: 1024,
    max_technicians: null,
    technicianAddonPrice: 0,
    enabled_modules: { ...ALL_TRUE },
  },
  VIP: {
    key: 'VIP',
    label: '5. VIP',
    tagline: 'Cheksiz tarmoq + 2 TB Cloupard',
    priceMonthly: 3000000,
    priceLabel: "3 000 000 so'm",
    max_doctors: null,
    max_branches: null,
    role_limits: {},
    patient_sharing_mode: 'shared',
    server_storage_quota_gb: 10,
    cloud_storage_quota_gb: 2048,
    max_technicians: null,
    technicianAddonPrice: 0,
    enabled_modules: { ...ALL_TRUE },
  },
};

export const PLAN_ORDER: PlanTier[] = ['Solo', 'Start', 'Standard', 'Pro', 'VIP'];

export function normalizePlanTier(plan?: string | null): PlanTier {
  const raw = String(plan || '').trim().toLowerCase();
  if (raw === 'solo') return 'Solo';
  if (raw === 'start' || raw === 'basic') return 'Start';
  if (raw === 'standard') return 'Standard';
  if (raw === 'vip' || raw === 'enterprise') return 'VIP';
  return 'Pro';
}

export function getPlanPreset(plan?: string | null): TariffPreset {
  return TARIF_PRESETS[normalizePlanTier(plan)];
}

export const SUPPORT_PHONE = '+998 71 200-00-32';
export const TECHNICIAN_ADDON_PRICE_UZS = 100000;
export const EXTRA_SERVER_GB_PRICE_UZS = 35000; // 1 GB Server SSD qo'shimcha
export const EXTRA_CLOUD_100GB_PRICE_UZS = 50000; // +100 GB Cloupard paket
export const AUTO_REMINDER_ADDON_PRICE_UZS = 300000; // Solo / Start uchun Avto-eslatma add-on
export const AI_AGENT_ADDON_PRICE_UZS = 700000; // Solo / Start / Standard uchun AI Administrator add-on

export interface TariffPriceBreakdown {
  planTier: PlanTier;
  basePrice: number;
  paidTechnicians: number;
  technicianPrice: number;
  extraServerGb: number;
  serverAddonPrice: number;
  includedCloudGb: number;
  totalCloudGb: number;
  extraCloudGb: number;
  extraCloud100GbPacks: number;
  cloudAddonPrice: number;
  autoRemindersAddonPrice: number;
  aiAgentAddonPrice: number;
  totalPrice: number;
  annualPrice: number;
  billingCycle: 'monthly' | 'annual';
  periodTotalPrice: number;
}

export function calculateMonthlyTariffPrice(params: {
  planTier?: string | null;
  maxTechnicians?: number | null;
  serverQuotaGb?: number | null;
  cloudQuotaGb?: number | null;
  hasAutoReminders?: boolean;
  hasAiAgent?: boolean;
  billingCycle?: 'monthly' | 'annual';
  paidTechniciansOverride?: number;
  extraServerGbOverride?: number;
  extraCloudGbOverride?: number;
}): TariffPriceBreakdown {
  const preset = getPlanPreset(params.planTier);
  const basePrice = preset.priceMonthly;
  const isFreeTech = preset.key === 'Pro' || preset.key === 'VIP';

  const paidTechnicians = isFreeTech
    ? 0
    : Math.max(0, Number(params.paidTechniciansOverride ?? params.maxTechnicians ?? 0) || 0);
  const technicianPrice = paidTechnicians * TECHNICIAN_ADDON_PRICE_UZS;

  const extraServerGb =
    params.extraServerGbOverride !== undefined
      ? Math.max(0, Number(params.extraServerGbOverride) || 0)
      : Math.max(0, (Number(params.serverQuotaGb ?? preset.server_storage_quota_gb) || 0) - preset.server_storage_quota_gb);
  const serverAddonPrice = Math.round(extraServerGb * EXTRA_SERVER_GB_PRICE_UZS);

  const includedCloudGb = preset.cloud_storage_quota_gb;
  const totalCloudGb = Math.max(0, Number(params.cloudQuotaGb ?? includedCloudGb) || 0);
  const extraCloudGb =
    params.extraCloudGbOverride !== undefined
      ? Math.max(0, Number(params.extraCloudGbOverride) || 0)
      : Math.max(0, totalCloudGb - includedCloudGb);
  const extraCloud100GbPacks = extraCloudGb > 0 ? Math.ceil(extraCloudGb / 100) : 0;
  const cloudAddonPrice = extraCloud100GbPacks * EXTRA_CLOUD_100GB_PRICE_UZS;

  const autoRemindersAddonPrice =
    !preset.enabled_modules.auto_reminders && params.hasAutoReminders ? AUTO_REMINDER_ADDON_PRICE_UZS : 0;
  const aiAgentAddonPrice =
    !preset.enabled_modules.ai_agent && params.hasAiAgent ? AI_AGENT_ADDON_PRICE_UZS : 0;

  const totalPrice =
    basePrice +
    technicianPrice +
    serverAddonPrice +
    cloudAddonPrice +
    autoRemindersAddonPrice +
    aiAgentAddonPrice;
  const billingCycle = params.billingCycle === 'annual' ? 'annual' : 'monthly';
  const annualPrice = totalPrice * 12;

  return {
    planTier: preset.key,
    basePrice,
    paidTechnicians,
    technicianPrice,
    extraServerGb,
    serverAddonPrice,
    includedCloudGb,
    totalCloudGb,
    extraCloudGb,
    extraCloud100GbPacks,
    cloudAddonPrice,
    autoRemindersAddonPrice,
    aiAgentAddonPrice,
    totalPrice,
    annualPrice,
    billingCycle,
    periodTotalPrice: billingCycle === 'annual' ? annualPrice : totalPrice,
  };
}
