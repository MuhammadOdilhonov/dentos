import datetime
from django.contrib.auth.hashers import make_password
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from clinic.models import ClinicTenant, PlatformUser, Employee, Patient, Appointment

WRITE = {'HTTP_X_DENTOS_REQUEST': '1'}


@override_settings(ENFORCE_API_AUTH=True)
class RealtimeVersionTests(TestCase):
    def setUp(self):
        self.clinic_a = ClinicTenant.objects.create(name='RT Clinic A', status='active')
        self.clinic_b = ClinicTenant.objects.create(name='RT Clinic B', status='active')
        self.user_a = PlatformUser.objects.create(
            username='rt_user_a',
            password=make_password('Pass-123456!'),
            full_name='User A',
            role='director',
            clinic=self.clinic_a,
        )
        self.doc_a = Employee.objects.create(full_name='Doc A', clinic=self.clinic_a, role='doctor')
        self.pat_a = Patient.objects.create(full_name='Pat A', phone='+998901112233', clinic=self.clinic_a)

    def _login_a(self):
        c = APIClient()
        r = c.post('/api/auth/login/', {'username': 'rt_user_a', 'password': 'Pass-123456!'}, format='json', **WRITE)
        self.assertEqual(r.status_code, 200)
        return c

    def test_appointment_change_bumps_clinic_version_only(self):
        client = self._login_a()
        res0 = client.get('/api/events/version/', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(res0.status_code, 200)
        v0 = res0.data['versions']['appointments']

        now = datetime.datetime(2026, 12, 1, 12, 0, 0)
        Appointment.objects.create(
            clinic=self.clinic_a,
            patient=self.pat_a,
            doctor=self.doc_a,
            start_time=now,
            end_time=now + datetime.timedelta(minutes=30),
        )

        res1 = client.get('/api/events/version/', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(res1.status_code, 200)
        self.assertGreater(res1.data['versions']['appointments'], v0)

        # Clinic B must remain unaffected
        from clinic.realtime import get_versions
        self.assertEqual(get_versions(self.clinic_b.id)['appointments'], 0)
