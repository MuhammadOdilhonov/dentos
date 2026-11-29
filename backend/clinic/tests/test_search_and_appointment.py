import datetime
from django.test import TestCase, override_settings
from django.contrib.auth.hashers import make_password
from clinic.models import Patient, Appointment, Employee, ClinicTenant, PlatformUser
from clinic.search_utils import cyr_to_lat, lat_to_cyr
from rest_framework.test import APIClient

WRITE = {'HTTP_X_DENTOS_REQUEST': '1'}

@override_settings(ENFORCE_API_AUTH=True)
class FlexibleSearchAndAppointmentTests(TestCase):
    def setUp(self):
        ClinicTenant.objects.create(name='Demo')
        self.clinic = ClinicTenant.objects.create(name='Test Clinic', status='active')
        self.user = PlatformUser.objects.create(
            clinic=self.clinic,
            username='dir_test',
            password=make_password('TestPass123!'),
            full_name='Director Test',
            role='director'
        )
        self.doctor = Employee.objects.create(
            clinic=self.clinic,
            full_name='Dr. Anna Em',
            role='doctor',
            is_active=True
        )
        self.patient1 = Patient.objects.create(
            clinic=self.clinic,
            full_name='Амирхон Миродилов',
            phone='+998 97 851 88 88'
        )
        self.patient2 = Patient.objects.create(
            clinic=self.clinic,
            full_name='Odilxonov Muhammad',
            phone='+998 90 123 45 67'
        )

    def login(self):
        c = APIClient()
        r = c.post(
            '/api/auth/login/',
            {'username': 'dir_test', 'password': 'TestPass123!'},
            format='json',
            **WRITE
        )
        self.assertEqual(r.status_code, 200)
        return c

    def test_transliteration(self):
        self.assertEqual(cyr_to_lat('Амирхон Миродилов'), 'amirxon mirodilov')
        self.assertEqual(lat_to_cyr('Amirxon Mirodilov'), 'амирхон миродилов')

    def test_flexible_patient_search_api(self):
        client = self.login()

        # 1. Search "миро ами"
        r = client.get('/api/patients/?search=миро+ами')
        self.assertEqual(r.status_code, 200)
        names = [p['full_name'] for p in r.data]
        self.assertIn('Амирхон Миродилов', names)

        # 2. Search "Odil M"
        r = client.get('/api/patients/?search=Odil+M')
        self.assertEqual(r.status_code, 200)
        names = [p['full_name'] for p in r.data]
        self.assertIn('Odilxonov Muhammad', names)

        # 3. Search "Muhamm O"
        r = client.get('/api/patients/?search=Muhamm+O')
        self.assertEqual(r.status_code, 200)
        names = [p['full_name'] for p in r.data]
        self.assertIn('Odilxonov Muhammad', names)

        # 4. Search "Muhammad Odil"
        r = client.get('/api/patients/?search=Muhammad+Odil')
        self.assertEqual(r.status_code, 200)
        names = [p['full_name'] for p in r.data]
        self.assertIn('Odilxonov Muhammad', names)

    def test_global_search_api(self):
        client = self.login()
        r = client.get('/api/search/?q=миро+ами')
        self.assertEqual(r.status_code, 200)
        p_names = [p['full_name'] for p in r.data.get('patients', [])]
        self.assertIn('Амирхон Миродилов', p_names)

    def test_appointment_update_saves_to_db(self):
        client = self.login()
        t1 = datetime.datetime(2026, 11, 23, 12, 0)
        t2 = datetime.datetime(2026, 11, 23, 13, 0)
        apt = Appointment.objects.create(
            clinic=self.clinic,
            patient=self.patient1,
            doctor=self.doctor,
            start_time=t1,
            end_time=t2,
            treatment_notes='',
            status='unconfirmed'
        )

        update_data = {
            'start_time': '2026-11-23T14:30:00',
            'end_time': '2026-11-23T16:00:00',
            'treatment_notes': 'Yangi tish qo‘yildi',
            'status': 'confirmed'
        }
        r = client.patch(
            f'/api/appointments/{apt.id}/',
            update_data,
            format='json',
            **WRITE
        )
        self.assertEqual(r.status_code, 200)

        apt.refresh_from_db()
        self.assertEqual(apt.treatment_notes, 'Yangi tish qo‘yildi')
        self.assertEqual(apt.status, 'confirmed')
        self.assertEqual(apt.start_time.strftime('%H:%M'), '14:30')
        self.assertEqual(apt.end_time.strftime('%H:%M'), '16:00')

    def test_max_two_overlapping_appointments_per_doctor(self):
        client = self.login()

        # 1st appointment: 09:00 - 10:00
        r1 = client.post(
            '/api/appointments/',
            {
                'patient': self.patient1.id,
                'doctor': self.doctor.id,
                'start_time': '2026-11-29T09:00:00',
                'end_time': '2026-11-29T10:00:00',
                'status': 'confirmed',
            },
            format='json',
            **WRITE
        )
        self.assertEqual(r1.status_code, 201)

        # 2nd overlapping appointment: 09:30 - 12:00 (allowed)
        r2 = client.post(
            '/api/appointments/',
            {
                'patient': self.patient2.id,
                'doctor': self.doctor.id,
                'start_time': '2026-11-29T09:30:00',
                'end_time': '2026-11-29T12:00:00',
                'status': 'confirmed',
            },
            format='json',
            **WRITE
        )
        self.assertEqual(r2.status_code, 201)

        # 3rd overlapping appointment during 09:30 - 10:00 (rejected)
        r3 = client.post(
            '/api/appointments/',
            {
                'patient': self.patient1.id,
                'doctor': self.doctor.id,
                'start_time': '2026-11-29T09:30:00',
                'end_time': '2026-11-29T10:30:00',
                'status': 'confirmed',
            },
            format='json',
            **WRITE
        )
        self.assertEqual(r3.status_code, 400)

        # Appointment at 10:00 - 11:00 only overlaps #2, so allowed (max 2)
        r4 = client.post(
            '/api/appointments/',
            {
                'patient': self.patient1.id,
                'doctor': self.doctor.id,
                'start_time': '2026-11-29T10:00:00',
                'end_time': '2026-11-29T11:00:00',
                'status': 'confirmed',
            },
            format='json',
            **WRITE
        )
        self.assertEqual(r4.status_code, 201)
