"""Lightweight per-clinic real-time version tracker (Redis + in-memory fallback).

Every create/update/delete on core clinic models bumps a small integer counter
for `(clinic_id, topic)` in Redis (`HINCRBY`). Frontend tabs poll
`GET /api/events/version/` (a single ~0.3ms Redis HGETALL with zero DB queries)
and immediately refresh only the sections whose version changed.
"""
import os
import threading
import logging

logger = logging.getLogger(__name__)

TOPICS = (
    'appointments',
    'patients',
    'finance',
    'tasks',
    'lab',
    'warehouse',
    'employees',
    'records',
)

_MEM_LOCK = threading.Lock()
_MEM_VERSIONS: dict[int, dict[str, int]] = {}
_REDIS_CLIENT = None
_REDIS_INIT = False
_SIGNALS_CONNECTED = False


def _get_redis():
    global _REDIS_CLIENT, _REDIS_INIT
    if _REDIS_INIT:
        return _REDIS_CLIENT
    _REDIS_INIT = True
    url = os.environ.get('REDIS_URL', '').strip()
    if not url:
        return None
    try:
        import redis
        client = redis.Redis.from_url(
            url,
            decode_responses=True,
            socket_connect_timeout=0.3,
            socket_timeout=0.3,
        )
        client.ping()
        _REDIS_CLIENT = client
    except Exception as exc:
        logger.debug('Realtime Redis unavailable, using in-memory fallback: %s', exc)
        _REDIS_CLIENT = None
    return _REDIS_CLIENT


def _redis_key(clinic_id: int) -> str:
    return f'dentos:rt:v:{int(clinic_id)}'


def bump_topic(clinic_id: int | None, topic: str) -> None:
    if not clinic_id or topic not in TOPICS:
        return
    cid = int(clinic_id)
    r = _get_redis()
    if r is not None:
        try:
            r.hincrby(_redis_key(cid), topic, 1)
            return
        except Exception:
            pass
    with _MEM_LOCK:
        bucket = _MEM_VERSIONS.setdefault(cid, {})
        bucket[topic] = bucket.get(topic, 0) + 1


def get_versions(clinic_id: int | None) -> dict[str, int]:
    if not clinic_id:
        return {t: 0 for t in TOPICS}
    cid = int(clinic_id)
    r = _get_redis()
    if r is not None:
        try:
            raw = r.hgetall(_redis_key(cid)) or {}
            return {t: int(raw.get(t, 0) or 0) for t in TOPICS}
        except Exception:
            pass
    with _MEM_LOCK:
        bucket = _MEM_VERSIONS.get(cid, {})
        return {t: int(bucket.get(t, 0)) for t in TOPICS}


def _resolve_clinic_id(instance) -> int | None:
    cid = getattr(instance, 'clinic_id', None)
    if cid:
        return cid
    patient = getattr(instance, 'patient', None)
    if patient is not None:
        return getattr(patient, 'clinic_id', None)
    return None


def connect_realtime_signals() -> None:
    global _SIGNALS_CONNECTED
    if _SIGNALS_CONNECTED:
        return
    _SIGNALS_CONNECTED = True

    from django.db.models.signals import post_save, post_delete
    from .models import (
        Appointment,
        Patient,
        FinancialTransaction,
        ClinicTask,
        DentalLabOrder,
        WarehouseItem,
        Employee,
        Workplace,
        PatientRecord,
        PatientMedia,
        ImportedLedgerEntry,
    )

    model_topic_map = [
        (Appointment, 'appointments'),
        (Patient, 'patients'),
        (FinancialTransaction, 'finance'),
        (ClinicTask, 'tasks'),
        (DentalLabOrder, 'lab'),
        (WarehouseItem, 'warehouse'),
        (Employee, 'employees'),
        (Workplace, 'employees'),
        (PatientRecord, 'records'),
        (PatientMedia, 'records'),
        (ImportedLedgerEntry, 'records'),
    ]

    for model_cls, topic_name in model_topic_map:
        def _make_handler(topic: str):
            def _on_change(sender, instance, **kwargs):
                if kwargs.get('raw'):
                    return
                cid = _resolve_clinic_id(instance)
                if cid:
                    bump_topic(cid, topic)
            return _on_change

        handler = _make_handler(topic_name)
        post_save.connect(handler, sender=model_cls, weak=False)
        post_delete.connect(handler, sender=model_cls, weak=False)
