# Index yaratish ALOHIDA migratsiyada — ustun qo'shish (0043) bilan bitta tranzaksiyada
# emas. Sabab: PostgreSQL'da default qiymatli ustun qo'shilgandan so'ng o'sha tranzaksiyada
# CREATE INDEX "pending trigger events" bilan rad etadi (0031→0032, 0038→0039 da isbotlangan).
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0043_patientmedia_deleted_at_patientmedia_deleted_by_and_more'),
    ]

    operations = [
        migrations.AddIndex(
            model_name='patientmedia',
            index=models.Index(fields=['clinic', 'is_deleted'], name='clinic_pati_clinic__e16723_idx'),
        ),
    ]
