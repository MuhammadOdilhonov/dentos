"""Single source of truth for Dentos 5-tier tariff plans, limits, and tenant scoping."""
from copy import deepcopy
from django.db.models import Q


ALL_MODULE_KEYS = (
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
)

TARIF_PRESETS = {
    'Solo': {
        'label': 'Solo',
        'price_uzs': 149000,
        'max_doctors': 1,
        'role_limits': {
            'director': 0,
            'deputy_director': 0,
            'admin': 0,
            'kassa': 0,
            'doctor': 1,
        },
        'max_branches': 1,
        'patient_sharing_mode': 'isolated',
        'server_storage_quota_gb': 0.5,
        'cloud_storage_quota_gb': 0.0,
        'max_technicians': 0,
        'has_auto_reminders': False,
        'has_ai_agent': False,
        'enabled_modules': {
            'foto': False,
            'rentgen': False,
            'skan': False,
            'lab': False,
            'warehouse': False,
            'reports': False,
            'tasks': False,
            'pulse': False,
            'chairs': False,
            'commissions': False,
            'sms': False,
            'telegram': False,
            'whatsapp': False,
            'auto_reminders': False,
            'ai_agent': False,
            'branches_create': False,
        },
    },
    'Start': {
        'label': 'Start',
        'price_uzs': 390000,
        'max_doctors': 3,
        'role_limits': {
            'director': 1,
            'deputy_director': 0,
            'admin': 1,
            'kassa': 1,
            'doctor': 3,
        },
        'max_branches': 1,
        'patient_sharing_mode': 'isolated',
        'server_storage_quota_gb': 2.0,
        'cloud_storage_quota_gb': 0.0,
        'max_technicians': 0,
        'has_auto_reminders': False,
        'has_ai_agent': False,
        'enabled_modules': {
            'foto': False,
            'rentgen': False,
            'skan': False,
            'lab': False,
            'warehouse': True,
            'reports': True,
            'tasks': True,
            'pulse': False,
            'chairs': True,
            'commissions': True,
            'sms': False,
            'telegram': False,
            'whatsapp': False,
            'auto_reminders': False,
            'ai_agent': False,
            'branches_create': False,
        },
    },
    'Standard': {
        'label': 'Standard',
        'price_uzs': 790000,
        'max_doctors': 7,
        'role_limits': {
            'director': 1,
            'deputy_director': 1,
            'admin': 2,
            'kassa': 2,
            'doctor': 7,
        },
        'max_branches': 1,
        'patient_sharing_mode': 'isolated',
        'server_storage_quota_gb': 3.0,
        'cloud_storage_quota_gb': 300.0,
        'max_technicians': 0,
        'has_auto_reminders': True,
        'has_ai_agent': False,
        'enabled_modules': {
            'foto': True,
            'rentgen': False,
            'skan': False,
            'lab': False,
            'warehouse': True,
            'reports': True,
            'tasks': True,
            'pulse': True,
            'chairs': True,
            'commissions': True,
            'sms': True,
            'telegram': True,
            'whatsapp': False,
            'auto_reminders': True,
            'ai_agent': False,
            'branches_create': False,
        },
    },
    'Pro': {
        'label': 'Pro',
        'price_uzs': 1590000,
        'max_doctors': 15,
        'role_limits': {},
        'max_branches': 3,
        'patient_sharing_mode': 'shared',
        'server_storage_quota_gb': 5.0,
        'cloud_storage_quota_gb': 1024.0,
        'max_technicians': None,
        'has_auto_reminders': True,
        'has_ai_agent': True,
        'enabled_modules': {
            'foto': True,
            'rentgen': True,
            'skan': True,
            'lab': True,
            'warehouse': True,
            'reports': True,
            'tasks': True,
            'pulse': True,
            'chairs': True,
            'commissions': True,
            'sms': True,
            'telegram': True,
            'whatsapp': True,
            'auto_reminders': True,
            'ai_agent': True,
            'branches_create': True,
        },
    },
    'VIP': {
        'label': 'VIP',
        'price_uzs': 3000000,
        'max_doctors': None,
        'role_limits': {},
        'max_branches': None,
        'patient_sharing_mode': 'shared',
        'server_storage_quota_gb': 10.0,
        'cloud_storage_quota_gb': 2048.0,
        'max_technicians': None,
        'has_auto_reminders': True,
        'has_ai_agent': True,
        'enabled_modules': {
            'foto': True,
            'rentgen': True,
            'skan': True,
            'lab': True,
            'warehouse': True,
            'reports': True,
            'tasks': True,
            'pulse': True,
            'chairs': True,
            'commissions': True,
            'sms': True,
            'telegram': True,
            'whatsapp': True,
            'auto_reminders': True,
            'ai_agent': True,
            'branches_create': True,
        },
    },
}

TARIFF_PRESETS = TARIF_PRESETS

LEGACY_TIER_MAP = {
    'Professional': 'Pro',
    'Enterprise': 'VIP',
}


def normalize_plan_tier(plan_tier):
    if not plan_tier:
        return 'Pro'
    if plan_tier in TARIF_PRESETS:
        return plan_tier
    return LEGACY_TIER_MAP.get(plan_tier, plan_tier)


def get_tariff_preset(plan_tier):
    norm = normalize_plan_tier(plan_tier)
    if norm in TARIF_PRESETS:
        return deepcopy(TARIF_PRESETS[norm])
    return None


def get_clinic_modules_payload(clinic):
    """Build complete module flags dict for a ClinicTenant."""
    if not clinic:
        return {}
    raw_mods = dict(clinic.enabled_modules or {})
    preset = get_tariff_preset(getattr(clinic, 'plan_tier', None))
    preset_mods = preset['enabled_modules'] if preset else {}

    payload = {}
    for key in ALL_MODULE_KEYS:
        if key == 'auto_reminders':
            payload[key] = bool(clinic.has_auto_reminders)
        elif key == 'ai_agent':
            payload[key] = bool(clinic.has_ai_agent)
        elif key in raw_mods:
            payload[key] = bool(raw_mods[key])
        elif key in ('foto', 'rentgen', 'skan') and 'charts_3d' in raw_mods:
            payload[key] = bool(raw_mods['charts_3d'])
        elif not raw_mods and key in preset_mods:
            payload[key] = bool(preset_mods[key])
        else:
            payload[key] = True

    # Preserve any legacy keys like charts_3d for compatibility
    if 'charts_3d' in raw_mods:
        payload['charts_3d'] = bool(raw_mods['charts_3d'])
    else:
        payload['charts_3d'] = bool(payload['foto'] or payload['rentgen'] or payload['skan'])
    return payload


def is_module_enabled(clinic, module_key):
    """Check whether a specific module is enabled for a ClinicTenant."""
    if not clinic:
        return True
    payload = get_clinic_modules_payload(clinic)
    return payload.get(module_key, True) is not False


SUPPORT_PHONE = '+998 71 200-00-32'


def calculate_days_remaining(clinic):
    if not clinic or not getattr(clinic, 'subscription_expires_at', None):
        return None
    from django.utils import timezone
    today = timezone.now().date()
    return (clinic.subscription_expires_at - today).days


def get_clinic_limits_payload(clinic):
    """Return plan limits & quotas payload for login /auth/me responses."""
    if not clinic:
        return {}
    started = getattr(clinic, 'subscription_started_at', None)
    expires = getattr(clinic, 'subscription_expires_at', None)
    return {
        'plan_tier': clinic.plan_tier,
        'max_doctors': clinic.max_doctors,
        'max_branches': clinic.max_branches,
        'role_limits': dict(clinic.role_limits or {}),
        'patient_sharing_mode': clinic.patient_sharing_mode or 'shared',
        'cloud_storage_quota_gb': float(clinic.cloud_storage_quota_gb) if clinic.cloud_storage_quota_gb is not None else 0.0,
        'server_storage_quota_gb': float(clinic.server_storage_quota_gb) if clinic.server_storage_quota_gb is not None else 0.5,
        'max_technicians': clinic.max_technicians,
        'billing_cycle': getattr(clinic, 'billing_cycle', None) or 'monthly',
        'subscription_started_at': started.isoformat() if started else None,
        'subscription_expires_at': expires.isoformat() if expires else None,
        'days_remaining': calculate_days_remaining(clinic),
        'support_phone': SUPPORT_PHONE,
    }


def resolve_employee_for_user(user):
    """Map an authenticated PlatformUser principal to their Employee record in the same clinic."""
    from .models import Employee
    account = getattr(user, 'account', None)
    clinic_id = getattr(user, 'clinic_id', None)
    if not account or not clinic_id:
        return None
    username = (getattr(account, 'username', '') or '').strip()
    if username:
        emp = Employee.objects.filter(clinic_id=clinic_id, username__iexact=username).first()
        if emp:
            return emp
    full_name = (getattr(account, 'full_name', '') or '').strip()
    if full_name:
        matches = Employee.objects.filter(clinic_id=clinic_id, full_name__iexact=full_name)
        if matches.count() == 1:
            return matches.first()
    return None


def resolve_user_branch_id(user):
    """Return explicit branch_id on user or linked Employee."""
    bid = getattr(user, 'branch_id', None)
    if bid:
        return bid
    emp = resolve_employee_for_user(user)
    return emp.branch_id if emp else None


def scope_patients_queryset(qs, request, clinic=None):
    """Apply isolated / branch / shared visibility rules to a Patient queryset."""
    user = getattr(request, 'user', None)
    if not user or not getattr(user, 'is_authenticated', False):
        return qs
    if getattr(user, 'is_superuser', False) or getattr(user, 'kind', None) == 'technician':
        return qs
    if clinic is None:
        from .models import ClinicTenant
        cid = getattr(user, 'clinic_id', None)
        if cid:
            clinic = ClinicTenant.objects.filter(pk=cid).first()
    if not clinic:
        return qs

    mode = getattr(clinic, 'patient_sharing_mode', 'shared') or 'shared'
    role = getattr(user, 'role', None)

    if mode == 'isolated':
        if role == 'doctor':
            emp = resolve_employee_for_user(user)
            if not emp:
                return qs.none()
            return qs.filter(Q(assigned_doctor=emp) | Q(appointments__doctor=emp)).distinct()
        return qs

    if mode == 'branch':
        if role in ('deputy_director', 'admin', 'kassa', 'doctor'):
            branch_id = resolve_user_branch_id(user)
            if branch_id:
                return qs.filter(Q(branch_id=branch_id) | Q(appointments__branch_id=branch_id)).distinct()
        return qs

    return qs


def scope_appointments_queryset(qs, request, clinic=None):
    """Apply isolated / branch / shared visibility rules to an Appointment queryset."""
    user = getattr(request, 'user', None)
    if not user or not getattr(user, 'is_authenticated', False):
        return qs
    if getattr(user, 'is_superuser', False) or getattr(user, 'kind', None) == 'technician':
        return qs
    if clinic is None:
        from .models import ClinicTenant
        cid = getattr(user, 'clinic_id', None)
        if cid:
            clinic = ClinicTenant.objects.filter(pk=cid).first()
    if not clinic:
        return qs

    mode = getattr(clinic, 'patient_sharing_mode', 'shared') or 'shared'
    role = getattr(user, 'role', None)

    if mode == 'isolated':
        if role == 'doctor':
            emp = resolve_employee_for_user(user)
            if not emp:
                return qs.none()
            return qs.filter(doctor=emp)
        return qs

    if mode == 'branch':
        if role in ('deputy_director', 'admin', 'kassa', 'doctor'):
            branch_id = resolve_user_branch_id(user)
            if branch_id:
                return qs.filter(branch_id=branch_id)
        return qs

    return qs
