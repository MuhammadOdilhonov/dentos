"""Private medical object storage. Credentials only exist on the server."""
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from storages.backends.s3 import S3Storage
from botocore.config import Config


# Umumiy, backend'dan backend'ga o'zgarmaydigan S3 sozlamalari — bir joyda, takrorlanmaydi.
# (B2 va Cloupard bir xil S3v4 protokolini ishlatadi.)
def _s3_client_config():
    return Config(signature_version='s3v4', connect_timeout=10, read_timeout=90,
                  retries={'max_attempts': 3, 'mode': 'standard'},
                  s3={'addressing_style': 'path'}, request_checksum_calculation='when_required',
                  response_checksum_validation='when_required')


_COMMON_S3_KWARGS = dict(
    default_acl=None, file_overwrite=False, querystring_auth=True, querystring_expire=300,
    max_memory_size=8388608,
)

# B2 SSE-S3 (AES256) ni qo'llaydi.
_B2_OBJECT_PARAMETERS = {'ServerSideEncryption': 'AES256', 'CacheControl': 'private, no-store'}
# Cloupard (S3-mos) SSE-S3 sarlavhasini QO'LLAMAYDI → PutObject/CreateMultipartUpload
# "InternalError" qaytaradi. Shuning uchun ServerSideEncryption YUBORILMAYDI (shifrlash
# Cloupard tomonida — bucket darajasida). CacheControl saqlanadi (fayl keshlanmasin).
_CLOUPARD_OBJECT_PARAMETERS = {'CacheControl': 'private, no-store'}


# OLD: Backblaze B2 S3 — avval yagona standart (yozish) backend edi. ENDI standart emas,
# lekin eski (B2'ga yuklangan) fayllarni O'QISH uchun saqlanadi — migratsiya qilinmagan
# fayllar buzilmasin. MEDIA_STORAGE=b2 bo'lsa yana standart sifatida ishlaydi.
class PrivateB2Storage(S3Storage):
    def __init__(self, **kwargs):
        if not settings.B2_MEDICAL_STORAGE_APPROVED:
            raise ImproperlyConfigured('B2 medical storage approval is required before enabling remote storage.')
        super().__init__(
            access_key=settings.B2_KEY_ID, secret_key=settings.B2_APPLICATION_KEY,
            bucket_name=settings.B2_BUCKET_NAME, endpoint_url=settings.B2_ENDPOINT,
            region_name=settings.B2_REGION, object_parameters=_B2_OBJECT_PARAMETERS,
            client_config=_s3_client_config(), **_COMMON_S3_KWARGS, **kwargs)


# NEW: Cloupard S3 Object Storage — yangi yuklashlar uchun standart backend.
# Endpoint, region, bucket, Access Key va Secret Key FAQAT serverdagi muhit
# o'zgaruvchilaridan olinadi (kodda hardcode yo'q, brauzerga hech narsa chiqmaydi).
class PrivateCloupardStorage(S3Storage):
    def __init__(self, **kwargs):
        if not (settings.CLOUPARD_ENDPOINT and settings.CLOUPARD_ACCESS_KEY and settings.CLOUPARD_SECRET_KEY):
            raise ImproperlyConfigured(
                'Cloupard S3 uchun CLOUPARD_ENDPOINT, CLOUPARD_ACCESS_KEY va '
                'CLOUPARD_SECRET_KEY (.env) to\'ldirilishi shart.')
        super().__init__(
            access_key=settings.CLOUPARD_ACCESS_KEY, secret_key=settings.CLOUPARD_SECRET_KEY,
            bucket_name=settings.CLOUPARD_BUCKET_NAME, endpoint_url=settings.CLOUPARD_ENDPOINT,
            region_name=settings.CLOUPARD_REGION, object_parameters=_CLOUPARD_OBJECT_PARAMETERS,
            client_config=_s3_client_config(), **_COMMON_S3_KWARGS, **kwargs)


def open_media_for_read(media):
    """PatientMedia faylni U SAQLANGAN backend'dan ochadi.

    Eski fayllar (local disk yoki B2) avtomatik Cloupard'ga ko'chmaydi — shuning uchun
    har bir yozuv o'z joyidan o'qiladi:
      - meta['storage_backend'] belgilangan bo'lsa → o'sha backend;
      - belgilanmagan (cutover'dan oldingi) yozuv → settings.MEDIA_STORAGE_LEGACY.
    Joriy (default) backend bilan mos kelsa — mavjud xatti-harakat (media.file.open)."""
    backend = (media.meta or {}).get('storage_backend') or getattr(settings, 'MEDIA_STORAGE_LEGACY', 'local')
    current = getattr(settings, 'MEDIA_STORAGE', 'local')
    if backend == current:
        return media.file.open('rb')
    if backend == 'b2':
        return PrivateB2Storage().open(media.file.name, 'rb')
    if backend == 'cloupard':
        return PrivateCloupardStorage().open(media.file.name, 'rb')
    # local yoki noma'lum → fayl tizimi (MEDIA_ROOT) orqali aniq o'qiymiz.
    from django.core.files.storage import FileSystemStorage
    return FileSystemStorage().open(media.file.name, 'rb')


def media_remote_url(media):
    """Remote (Cloupard/B2) fayl uchun qisqa muddatli presigned URL qaytaradi.

    Katta fayllar (3D skan/DICOM, o'nlab MB) Django proksi orqali oqitilsa sekin va
    timeout bo'ladi. Buning o'rniga ruxsat tekshirilgach, brauzer to'g'ridan-to'g'ri
    Cloupard'dan presigned havola bilan yuklaydi (kalit chiqmaydi — faqat imzo).
    Lokal fayl uchun None (u proksi orqali oqib beriladi)."""
    backend = (media.meta or {}).get('storage_backend') or getattr(settings, 'MEDIA_STORAGE_LEGACY', 'local')
    current = getattr(settings, 'MEDIA_STORAGE', 'local')
    if backend == current and current in ('cloupard', 'b2'):
        return media.file.url  # default storage presigned (querystring_auth=True)
    if backend == 'b2':
        return PrivateB2Storage().url(media.file.name)
    if backend == 'cloupard':
        return PrivateCloupardStorage().url(media.file.name)
    return None  # local → proksi


def delete_media_file(media):
    """PatientMedia faylini u saqlangan backend'dan (Cloupard S3, B2 yoki lokal disk) butunlay o'chiradi.

    Cloupard/S3 da versiyalash (versioning) yoqilgan bo'lsa ham:
    Oddiy delete_object faqat Delete Marker qo'yadi va MB bo'shamaydi.
    Shuning uchun barcha versiyalar va delete-markerlar topilib butunlay o'chiriladi.
    """
    if not media:
        return
    file_obj = getattr(media, 'file', None)
    if not file_obj or not getattr(file_obj, 'name', None):
        return

    file_name = file_obj.name
    backend = (getattr(media, 'meta', None) or {}).get('storage_backend') or getattr(settings, 'MEDIA_STORAGE_LEGACY', 'local')
    current = getattr(settings, 'MEDIA_STORAGE', 'local')

    import logging
    logger = logging.getLogger(__name__)

    # 1. Cloupard S3
    if backend == 'cloupard' or (backend == current and current == 'cloupard'):
        try:
            storage = PrivateCloupardStorage()
            s3_client = storage.connection.meta.client
            bucket_name = storage.bucket_name
            try:
                paginator = s3_client.get_paginator('list_object_versions')
                objects_to_delete = []
                for page in paginator.paginate(Bucket=bucket_name, Prefix=file_name):
                    for v in page.get('Versions', []):
                        if v['Key'] == file_name:
                            objects_to_delete.append({'Key': file_name, 'VersionId': v['VersionId']})
                    for m in page.get('DeleteMarkers', []):
                        if m['Key'] == file_name:
                            objects_to_delete.append({'Key': file_name, 'VersionId': m['VersionId']})

                if objects_to_delete:
                    for i in range(0, len(objects_to_delete), 1000):
                        chunk = objects_to_delete[i:i + 1000]
                        s3_client.delete_objects(Bucket=bucket_name, Delete={'Objects': chunk})
                else:
                    storage.delete(file_name)
            except Exception as e:
                logger.warning('Cloupard versioned delete failed: %s, fallback to storage.delete', e)
                storage.delete(file_name)
            return
        except Exception as exc:
            logger.warning('Cloupard media file delete failed for %s: %s', file_name, exc)
            return

    # 2. Backblaze B2 S3
    if backend == 'b2' or (backend == current and current == 'b2'):
        try:
            PrivateB2Storage().delete(file_name)
            return
        except Exception as exc:
            logger.warning('B2 media file delete failed for %s: %s', file_name, exc)
            return

    # 3. Lokal disk (MEDIA_ROOT)
    try:
        from django.core.files.storage import FileSystemStorage
        fs = FileSystemStorage()
        if fs.exists(file_name):
            fs.delete(file_name)
    except Exception as exc:
        logger.warning('Local media file delete failed for %s: %s', file_name, exc)

