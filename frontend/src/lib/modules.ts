import type { AuthUser } from './auth';
import { getPlanPreset, normalizePlanTier, type ClinicModuleKey } from './tariffs';

export interface ClinicModuleDef {
  key: ClinicModuleKey | string;
  label: string;
  desc: string;
  navKeys: string[];
  routes: string[];
  group: 'core' | 'comms' | 'ai';
  requiredPlan?: string;
}

export const CLINIC_MODULES: ClinicModuleDef[] = [
  {
    key: 'foto',
    label: 'Foto & Foto-protokol',
    desc: 'Bemor fotosuratlari va professional foto-protokol',
    navKeys: ['patients_foto'],
    routes: ['/photo-protocol'],
    group: 'core',
    requiredPlan: 'Standard',
  },
  {
    key: 'rentgen',
    label: 'Rentgen / KT',
    desc: 'Raqamli rentgen, OPG va KT tasvirlar bazasi',
    navKeys: ['patients_rentgen'],
    routes: [],
    group: 'core',
    requiredPlan: 'Pro',
  },
  {
    key: 'skan',
    label: '3D Skan (STL)',
    desc: '3D skaner fayllari va STL modellar',
    navKeys: ['patients_skan'],
    routes: [],
    group: 'core',
    requiredPlan: 'Pro',
  },
  {
    key: 'lab',
    label: 'Zubnoy texnik va Laboratoriya',
    desc: 'Texniklar bilan buyurtmalar, naryadlar va holat nazorati',
    navKeys: ['lab'],
    routes: ['/lab'],
    group: 'core',
    requiredPlan: 'Pro (yoki +100k add-on)',
  },
  {
    key: 'warehouse',
    label: 'Omborxona',
    desc: 'Materiallar kirimi, chiqimi va zaxira nazorati',
    navKeys: ['warehouse'],
    routes: ['/warehouse'],
    group: 'core',
    requiredPlan: 'Start',
  },
  {
    key: 'reports',
    label: 'Hisobotlar & Kassa',
    desc: 'Klinika moliya, kassa, xizmatlar va daromad hisobotlari',
    navKeys: ['reports'],
    routes: ['/reports'],
    group: 'core',
    requiredPlan: 'Start',
  },
  {
    key: 'tasks',
    label: 'Vazifalar (Tasks)',
    desc: 'Jamoa uchun topshiriqlar va bajarilish nazorati',
    navKeys: ['tasks'],
    routes: ['/tasks'],
    group: 'core',
    requiredPlan: 'Start',
  },
  {
    key: 'pulse',
    label: 'Klinika pulsi',
    desc: 'Jonli klinik ko‘rsatkichlar va monitoring paneli',
    navKeys: ['pulse'],
    routes: ['/pulse'],
    group: 'core',
    requiredPlan: 'Standard',
  },
  {
    key: 'chairs',
    label: 'Kreslolar jadvali',
    desc: 'Kabinet va kreslolar bandligini boshqarish',
    navKeys: ['chairs'],
    routes: [],
    group: 'core',
    requiredPlan: 'Start',
  },
  {
    key: 'commissions',
    label: 'Shifokor komissiyasi va Maosh',
    desc: 'Foiz stavkalari va shifokor maoshi hisob-kitobi',
    navKeys: [],
    routes: [],
    group: 'core',
    requiredPlan: 'Start',
  },
  {
    key: 'branches_create',
    label: 'Yangi filial yaratish',
    desc: 'Bir nechta filial ochish va filiallararo boshqaruv',
    navKeys: [],
    routes: [],
    group: 'core',
    requiredPlan: 'Pro',
  },
  {
    key: 'sms',
    label: 'SMS xabarnomalar',
    desc: 'Bemorlarga SMS eslatmalar va tasdiqlashlar',
    navKeys: [],
    routes: [],
    group: 'comms',
    requiredPlan: 'Standard',
  },
  {
    key: 'telegram',
    label: 'Telegram integratsiya',
    desc: 'Klinika Telegram akkaunti orqali chat va eslatmalar',
    navKeys: ['telegram'],
    routes: ['/settings/telegram'],
    group: 'comms',
    requiredPlan: 'Standard',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp integratsiya',
    desc: 'WhatsApp Business orqali bemorlar bilan yozishma',
    navKeys: ['whatsapp'],
    routes: ['/settings/whatsapp'],
    group: 'comms',
    requiredPlan: 'Pro',
  },
  {
    key: 'auto_reminders',
    label: 'Avto-eslatmalar',
    desc: 'Qabuldan oldingi avtomatik eslatmalar oqimi',
    navKeys: [],
    routes: [],
    group: 'ai',
    requiredPlan: 'Standard',
  },
  {
    key: 'ai_agent',
    label: 'AI Administrator',
    desc: 'Avto-yozuv va aqlli javob beruvchi AI yordamchi',
    navKeys: [],
    routes: [],
    group: 'ai',
    requiredPlan: 'Pro',
  },
];

const NAV_TO_MODULE = new Map<string, string>();
CLINIC_MODULES.forEach((m) => m.navKeys.forEach((nav) => NAV_TO_MODULE.set(nav, m.key)));

export function isSoloPlan(user: AuthUser | null | undefined): boolean {
  if (!user || user.role === 'superadmin' || !user.planTier) return false;
  return normalizePlanTier(user.planTier) === 'Solo';
}

export function isModuleEnabled(user: AuthUser | null | undefined, key: string): boolean {
  if (!user) return true;
  if (user.role === 'superadmin') return true;
  if (!user.modules) return true;

  if (key === 'charts_3d') {
    return isModuleEnabled(user, 'foto') || isModuleEnabled(user, 'rentgen') || isModuleEnabled(user, 'skan');
  }

  if (key in user.modules && user.modules[key] !== undefined) {
    return user.modules[key] !== false;
  }

  if ((key === 'foto' || key === 'rentgen' || key === 'skan') && 'charts_3d' in user.modules) {
    return user.modules.charts_3d !== false;
  }

  if (user.planTier) {
    const preset = getPlanPreset(user.planTier);
    if (key in preset.enabled_modules) {
      return preset.enabled_modules[key as ClinicModuleKey];
    }
  }

  return true;
}

export function isNavBlocked(user: AuthUser | null | undefined, navKey: string): boolean {
  if (navKey === 'staff' && isSoloPlan(user)) return true;
  const moduleKey = NAV_TO_MODULE.get(navKey);
  if (!moduleKey) return false;
  return !isModuleEnabled(user, moduleKey);
}

export interface BlockedRouteInfo {
  key: string;
  label: string;
  requiredPlan: string;
  reason: string;
}

export function getBlockedRouteInfo(
  user: AuthUser | null | undefined,
  pathname: string,
  queryTab?: string | null
): BlockedRouteInfo | null {
  if (!user || user.role === 'superadmin') return null;

  if (isSoloPlan(user) && (pathname === '/staff' || pathname.startsWith('/staff/'))) {
    return {
      key: 'staff',
      label: "Xodimlar bo'limi",
      requiredPlan: 'Start',
      reason: "Solo tarifida faqat 1 ta shifokor ishlaydi. Jamoa va rollar Start tarifidan boshlab ochiladi.",
    };
  }

  if (pathname === '/patients' && queryTab && (queryTab === 'foto' || queryTab === 'rentgen' || queryTab === 'skan')) {
    if (!isModuleEnabled(user, queryTab)) {
      const mod = CLINIC_MODULES.find((m) => m.key === queryTab);
      return {
        key: queryTab,
        label: mod?.label || queryTab,
        requiredPlan: mod?.requiredPlan || 'Pro',
        reason: `Ushbu bo'lim joriy tarifingizda mavjud emas.`,
      };
    }
  }

  for (const m of CLINIC_MODULES) {
    if (isModuleEnabled(user, m.key)) continue;
    if (m.routes.some((r) => pathname === r || pathname.startsWith(r + '/'))) {
      return {
        key: m.key,
        label: m.label,
        requiredPlan: m.requiredPlan || 'Pro',
        reason: `Bu bo'lim joriy tarifingizda mavjud emas.`,
      };
    }
  }

  return null;
}

export function isRouteBlocked(
  user: AuthUser | null | undefined,
  pathname: string,
  queryTab?: string | null
): boolean {
  return Boolean(getBlockedRouteInfo(user, pathname, queryTab));
}
