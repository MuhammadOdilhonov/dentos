"""Management command to clean up orphaned media files and non-current versions in Cloupard S3 storage.

Usage:
    python manage.py cleanup_cloupard_media --dry-run
    python manage.py cleanup_cloupard_media --apply
"""
import sys
from django.conf import settings
from django.core.management.base import BaseCommand
from clinic.models import PatientMedia
from clinic.storage import PrivateCloupardStorage


class Command(BaseCommand):
    help = "Cloupard S3 xotirasidagi o'chirilgan/yetim (orphan) fayllar va eski versiyalarni tozalash."

    def add_arguments(self, parser):
        parser.add_argument(
            '--apply',
            action='store_true',
            help='Haqiqatan o‘chirish (ko‘rsatilmasa, faqat hisobot beradi - dry-run).',
        )

    def handle(self, *args, **options):
        apply_delete = options.get('apply', False)

        self.stdout.write("Cloupard S3 ulanishi tekshirilmoqda...")
        if not (settings.CLOUPARD_ENDPOINT and settings.CLOUPARD_ACCESS_KEY and settings.CLOUPARD_SECRET_KEY):
            self.stderr.write("Xato: CLOUPARD_ENDPOINT, CLOUPARD_ACCESS_KEY yoki CLOUPARD_SECRET_KEY sozlanmagan.")
            return

        try:
            storage = PrivateCloupardStorage()
            s3_client = storage.connection.meta.client
            bucket_name = storage.bucket_name
        except Exception as exc:
            self.stderr.write(f"Cloupard storage ulanishida xatolik: {exc}")
            return

        self.stdout.write(f"Bucket: {bucket_name}")
        self.stdout.write("Bazadagi faol fayllar ro‘yxati olinmoqda...")
        active_db_files = set(
            PatientMedia.objects.exclude(file='').exclude(file__isnull=True).values_list('file', flat=True)
        )
        self.stdout.write(f"Bazadagi faol PatientMedia fayllari soni: {len(active_db_files)}")

        self.stdout.write("Cloupard ob'ektlari va versiyalari tekshirilmoqda...")
        paginator = s3_client.get_paginator('list_object_versions')

        orphaned_versions = []
        orphaned_markers = []
        total_orphan_bytes = 0

        try:
            for page in paginator.paginate(Bucket=bucket_name):
                # 1. Versions
                for v in page.get('Versions', []):
                    key = v['Key']
                    vid = v.get('VersionId')
                    size = v.get('Size', 0)
                    is_latest = v.get('IsLatest', False)

                    # Agar fayl bazada mavjud bo'lmasa, yoki bu faylning eski (non-current) versiyasi bo'lsa
                    is_in_db = key in active_db_files
                    if not is_in_db:
                        orphaned_versions.append({'Key': key, 'VersionId': vid, 'Size': size, 'Reason': 'Bazada yo‘q (o‘chirilgan)'})
                        total_orphan_bytes += size
                    elif not is_latest:
                        # Bazada bor, lekin bu eski versiya (yangi versiya bor)
                        orphaned_versions.append({'Key': key, 'VersionId': vid, 'Size': size, 'Reason': 'Eski versiya (versioning qoldig‘i)'})
                        total_orphan_bytes += size

                # 2. Delete Markers
                for m in page.get('DeleteMarkers', []):
                    key = m['Key']
                    vid = m.get('VersionId')
                    orphaned_markers.append({'Key': key, 'VersionId': vid})

        except Exception as exc:
            self.stderr.write(f"Versiyalarni o‘qishda xatolik: {exc}")
            self.stdout.write("Oddiy ob'ektlar ro‘yxati (list_objects_v2) orqali urinib ko‘rilmoqda...")
            paginator_v2 = s3_client.get_paginator('list_objects_v2')
            for page in paginator_v2.paginate(Bucket=bucket_name):
                for obj in page.get('Contents', []):
                    key = obj['Key']
                    size = obj.get('Size', 0)
                    if key not in active_db_files:
                        orphaned_versions.append({'Key': key, 'Size': size, 'Reason': 'Bazada yo‘q'})
                        total_orphan_bytes += size

        orphan_mb = round(total_orphan_bytes / (1024 * 1024), 2)
        self.stdout.write("\n" + "=" * 50)
        self.stdout.write("TEKSHIRUV NATIJASI:")
        self.stdout.write(f"  Topilgan yetim/eski fayllar (versions): {len(orphaned_versions)} ta ({orphan_mb} MB)")
        self.stdout.write(f"  Topilgan Delete-markerlar: {len(orphaned_markers)} ta")
        self.stdout.write("=" * 50 + "\n")

        if not orphaned_versions and not orphaned_markers:
            self.stdout.write(self.style.SUCCESS("Tozalash talab etilmaydi, barcha fayllar bazaga mos va toza!"))
            return

        if not apply_delete:
            self.stdout.write(
                self.style.WARNING(
                    "Rejim: DRY-RUN (hech narsa o‘chirilmadi).\n"
                    "Haqiqatan tozalash va Cloupard xotirasini bo‘shatish uchun quyidagi buyruqni bering:\n"
                    "  python manage.py cleanup_cloupard_media --apply"
                )
            )
            return

        # APPLY: O'chirish
        self.stdout.write("O‘chirish boshlanmoqda...")
        to_delete = []
        for v in orphaned_versions:
            item = {'Key': v['Key']}
            if 'VersionId' in v and v['VersionId']:
                item['VersionId'] = v['VersionId']
            to_delete.append(item)

        for m in orphaned_markers:
            item = {'Key': m['Key']}
            if 'VersionId' in m and m['VersionId']:
                item['VersionId'] = m['VersionId']
            to_delete.append(item)

        deleted_count = 0
        for i in range(0, len(to_delete), 1000):
            chunk = to_delete[i:i + 1000]
            try:
                res = s3_client.delete_objects(Bucket=bucket_name, Delete={'Objects': chunk})
                deleted_count += len(res.get('Deleted', []))
            except Exception as e:
                self.stderr.write(f"O‘chirishda xatolik chunk [{i}:{i+1000}]: {e}")

        self.stdout.write(
            self.style.SUCCESS(
                f"Muvaffaqiyatli tozalandi: {deleted_count} ta ob'ekt/versiya o‘chirildi, taxminan {orphan_mb} MB bo‘shatildi."
            )
        )
