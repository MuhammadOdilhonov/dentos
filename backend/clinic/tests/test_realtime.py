import datetime
from django.contrib.auth.hashers import make_password
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from clinic.models import ClinicTenant, PlatformUser, Employee, Patient, Appointment

WRITE = {'HTTP_X_DENTOS_REQUEST': '1'}


@override_settings(ENFORCE_API_AUTH=True)
class RealtimeVersionTests(TestCase):
    def setUp(self):
        self.demo = ClinicTenant.objects.create(name='Demo')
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

    def test_same_patient_cannot_double_book_same_time(self):
        client = self._login_a()
        doc2 = Employee.objects.create(full_name='Doc A2', clinic=self.clinic_a, role='doctor')
        payload1 = {
            'patient': self.pat_a.id,
            'doctor': self.doc_a.id,
            'start_time': '2026-12-05T10:00:00',
            'end_time': '2026-12-05T11:00:00',
            'status': 'confirmed',
        }
        r1 = client.post('/api/appointments/', payload1, format='json', HTTP_X_CLINIC_ID=str(self.clinic_a.id), **WRITE)
        self.assertEqual(r1.status_code, 201, r1.content)

        # Same patient, overlapping time with a DIFFERENT doctor -> 201 (multi-doctor concurrent booking allowed)
        payload_other_doc = {
            'patient': self.pat_a.id,
            'doctor': doc2.id,
            'start_time': '2026-12-05T10:30:00',
            'end_time': '2026-12-05T11:30:00',
            'status': 'confirmed',
        }
        r_other = client.post('/api/appointments/', payload_other_doc, format='json', HTTP_X_CLINIC_ID=str(self.clinic_a.id), **WRITE)
        self.assertEqual(r_other.status_code, 201, r_other.content)

        # Same patient, overlapping time with the SAME doctor -> 400
        payload_same_doc = {
            'patient': self.pat_a.id,
            'doctor': self.doc_a.id,
            'start_time': '2026-12-05T10:30:00',
            'end_time': '2026-12-05T11:30:00',
            'status': 'confirmed',
        }
        r2 = client.post('/api/appointments/', payload_same_doc, format='json', HTTP_X_CLINIC_ID=str(self.clinic_a.id), **WRITE)
        self.assertEqual(r2.status_code, 400, r2.content)

        # If first appointment becomes no_show, patient can book the same doctor at that time again
        r_patch = client.patch(
            f"/api/appointments/{r1.data['id']}/",
            {'status': 'no_show'},
            format='json',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
            **WRITE,
        )
        self.assertEqual(r_patch.status_code, 200)
        r3 = client.post('/api/appointments/', payload_same_doc, format='json', HTTP_X_CLINIC_ID=str(self.clinic_a.id), **WRITE)
        self.assertEqual(r3.status_code, 201, r3.content)

    def test_delete_today_noshow_appointment_saves_patient_audit_log(self):
        import datetime
        from clinic.models import PatientRecord
        client = self._login_a()
        today = datetime.date.today().isoformat()
        r = client.post(
            '/api/appointments/',
            {
                'patient': self.pat_a.id,
                'doctor': self.doc_a.id,
                'start_time': f'{today}T21:00:00',
                'end_time': f'{today}T22:00:00',
                'status': 'no_show',
                'treatment_notes': 'Kelmadi test',
            },
            format='json',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
            **WRITE,
        )
        self.assertEqual(r.status_code, 201, r.content)
        apt_id = r.data['id']

        d = client.delete(
            f'/api/appointments/{apt_id}/',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
            **WRITE,
        )
        self.assertEqual(d.status_code, 204, d.content)
        self.assertFalse(Appointment.objects.filter(pk=apt_id).exists())

        rec = PatientRecord.objects.filter(patient=self.pat_a, section='deleted_appointments').first()
        self.assertIsNotNone(rec)
        self.assertEqual(len(rec.value), 1)
        self.assertEqual(rec.value[0]['status'], 'no_show')
        self.assertEqual(rec.value[0]['deleted_by'], 'User A')
        self.assertEqual(rec.value[0]['treatment_notes'], 'Kelmadi test')

    def test_employee_avatar_uploads_to_local_disk(self):
        import tempfile
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        client = self._login_a()
        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(MEDIA_ROOT=tmpdir):
                img = SimpleUploadedFile('doc.png', b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR', content_type='image/png')
                res = client.post(
                    f'/api/employees/{self.doc_a.id}/upload-avatar/',
                    {'file': img},
                    format='multipart',
                    HTTP_X_CLINIC_ID=str(self.clinic_a.id),
                    **WRITE,
                )
                self.assertEqual(res.status_code, 200, res.content)
                self.assertIn(f'/api/employees/{self.doc_a.id}/avatar/', res.data['avatar'])

                get_res = client.get(
                    f'/api/employees/{self.doc_a.id}/avatar/',
                    HTTP_X_CLINIC_ID=str(self.clinic_a.id),
                )
                self.assertEqual(get_res.status_code, 200)
                get_res.close()

    def test_clinic_notifications_scoped_and_real(self):
        from clinic.reception_models import ReceptionContact, ReceptionMessage
        client = self._login_a()
        now = datetime.datetime.now()
        Appointment.objects.create(
            clinic=self.clinic_a,
            patient=self.pat_a,
            doctor=self.doc_a,
            start_time=now + datetime.timedelta(hours=2),
            end_time=now + datetime.timedelta(hours=3),
            status='confirmed',
        )
        doc_b = Employee.objects.create(full_name='Doc B', clinic=self.clinic_b, role='doctor')
        pat_b = Patient.objects.create(full_name='Pat B Secret', phone='+998909998877', clinic=self.clinic_b)
        Appointment.objects.create(
            clinic=self.clinic_b,
            patient=pat_b,
            doctor=doc_b,
            start_time=now + datetime.timedelta(hours=2),
            end_time=now + datetime.timedelta(hours=3),
            status='confirmed',
        )
        contact_a = ReceptionContact.objects.create(clinic=self.clinic_a, key='tg:acc:101', patient=self.pat_a)
        ReceptionMessage.objects.create(contact=contact_a, remote_id=1, direction='in', text='Ertaga soat 10 da boraman')
        contact_b = ReceptionContact.objects.create(clinic=self.clinic_b, key='tg:acc:202', patient=pat_b)
        ReceptionMessage.objects.create(contact=contact_b, remote_id=2, direction='in', text='Boshqa klinika xabari')

        res = client.get('/api/notifications/', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(res.status_code, 200, res.content)
        notifs = res.data['notifications']
        names = [n['patient_name'] for n in notifs]
        messages = [n['message'] for n in notifs]
        self.assertIn('Pat A', names)
        self.assertIn('Ertaga soat 10 da boraman', messages)
        self.assertNotIn('Pat B Secret', names)
        self.assertNotIn('Boshqa klinika xabari', messages)

    def test_paginated_patients_and_appointment_dates_scoped(self):
        client = self._login_a()
        for i in range(15):
            Patient.objects.create(
                full_name=f'Batch Pat {i}',
                phone=f'+9989011100{i:02d}',
                clinic=self.clinic_a,
            )
        Patient.objects.create(full_name='Other Clinic Pat', phone='+998901234567', clinic=self.clinic_b)

        p1 = client.get('/api/patients/?page=1&page_size=12', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(p1.status_code, 200, p1.content)
        self.assertEqual(len(p1.data['results']), 12)
        self.assertTrue(p1.data['has_more'])
        self.assertEqual(p1.data['total'], 16)

        p2 = client.get('/api/patients/?page=2&page_size=12', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(p2.status_code, 200)
        self.assertEqual(len(p2.data['results']), 4)
        self.assertFalse(p2.data['has_more'])

        d1 = datetime.datetime(2026, 12, 10, 10, 0, 0)
        d2 = datetime.datetime(2026, 12, 20, 10, 0, 0)
        Appointment.objects.create(clinic=self.clinic_a, patient=self.pat_a, doctor=self.doc_a, start_time=d1, end_time=d1 + datetime.timedelta(minutes=30), status='new')
        Appointment.objects.create(clinic=self.clinic_a, patient=self.pat_a, doctor=self.doc_a, start_time=d2, end_time=d2 + datetime.timedelta(minutes=30), status='cancelled')
        doc_b = Employee.objects.create(full_name='Doc B2', clinic=self.clinic_b, role='doctor')
        pat_b = Patient.objects.create(full_name='Pat B2', phone='+998909998811', clinic=self.clinic_b)
        d3 = datetime.datetime(2026, 12, 25, 10, 0, 0)
        Appointment.objects.create(clinic=self.clinic_b, patient=pat_b, doctor=doc_b, start_time=d3, end_time=d3 + datetime.timedelta(minutes=30), status='confirmed')

        dates_res = client.get('/api/appointments/active-dates/', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(dates_res.status_code, 200, dates_res.content)
        self.assertIn('2026-12-10', dates_res.data['dates'])
        self.assertNotIn('2026-12-20', dates_res.data['dates'])
        self.assertNotIn('2026-12-25', dates_res.data['dates'])

        range_res = client.get('/api/appointments/?date_from=2026-12-09&date_to=2026-12-12', HTTP_X_CLINIC_ID=str(self.clinic_a.id))
        self.assertEqual(range_res.status_code, 200)
        self.assertEqual(len(range_res.data), 1)

    def test_patient_profile_record_persists(self):
        client = self._login_a()
        payload = {
            'section': 'profile',
            'version': 0,
            'value': {
                'lastName': 'Tulkinova',
                'firstName': 'Ezoza',
                'patronymic': 'Akmalovna',
                'extraPhone': '+998 90 555 66 77',
                'address': 'Toshkent sh., Yunusobod',
                'questionnaire': {'hiv': 'отрицательный'},
            },
        }
        put_res = client.put(
            f'/api/patient-records/{self.pat_a.id}/',
            payload,
            format='json',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
            **WRITE,
        )
        self.assertEqual(put_res.status_code, 200, put_res.content)
        self.assertEqual(put_res.data['value']['extraPhone'], '+998 90 555 66 77')
        self.assertEqual(put_res.data['value']['patronymic'], 'Akmalovna')

        get_res = client.get(
            f'/api/patient-records/{self.pat_a.id}/',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
        )
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.data['profile']['value']['questionnaire']['hiv'], 'отрицательный')
