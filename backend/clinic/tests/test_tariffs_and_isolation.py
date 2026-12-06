from io import BytesIO
from datetime import datetime, timedelta
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from clinic.models import (
    Appointment,
    Branch,
    ClinicTenant,
    DentalTechnician,
    Employee,
    Patient,
    PlatformUser,
)
from clinic.tariffs import get_tariff_preset


@override_settings(ENFORCE_API_AUTH=True)
class TariffSystemAndIsolationTests(TestCase):
    def setUp(self):
        # Clinic id=1 is reserved for demo read-only mode (BlockDemoWrites).
        ClinicTenant.objects.create(name='Demo Clinic', plan_tier='Pro')
        User = get_user_model()
        self.super_user = User.objects.create_superuser(
            username='superadmin_test',
            email='super@dentos.uz',
            password='super_password_123',
        )
        PlatformUser.objects.create(
            username='superadmin_test',
            password='super_password_123',
            role='superadmin',
            is_active=True,
        )

    def _login(self, username, password='test123'):
        client = APIClient()
        res = client.post(
            '/api/auth/login/',
            {'username': username, 'password': password},
            format='json',
            HTTP_X_DENTOS_REQUEST='1',
        )
        self.assertEqual(res.status_code, 200, res.content)
        return client, res.json()

    def _super_client(self):
        client, _ = self._login('superadmin_test', 'super_password_123')
        return client

    def _create_clinic_via_api(self, name, plan_tier, extra=None):
        client = self._super_client()
        payload = {'name': name, 'plan_tier': plan_tier}
        if extra:
            payload.update(extra)
        res = client.post('/api/clinics/', payload, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(res.status_code, 201, res.content)
        return ClinicTenant.objects.get(id=res.json()['id']), res.json()

    def _make_user_and_employee(self, clinic, username, role, branch=None, is_active=True):
        emp = Employee.objects.create(
            clinic=clinic,
            branch=branch,
            username=username,
            full_name=f'{username} Full',
            role=role,
            is_active=is_active,
        )
        PlatformUser.objects.create(
            clinic=clinic,
            username=username,
            password='test123',
            role=role,
            is_active=is_active,
        )
        return emp

    def test_all_five_presets_and_auth_payload(self):
        expected = {
            'Solo': (1, 1, 'isolated', 0.5, 0, 0),
            'Start': (3, 1, 'isolated', 2, 0, 0),
            'Standard': (7, 1, 'isolated', 3, 300, 0),
            'Pro': (15, 3, 'shared', 5, 1024, None),
            'VIP': (None, None, 'shared', 10, 2048, None),
        }
        for plan, (max_docs, max_br, sharing, srv_gb, cld_gb, max_tech) in expected.items():
            clinic, data = self._create_clinic_via_api(f'{plan} Clinic', plan)
            self.assertEqual(clinic.plan_tier, plan)
            self.assertEqual(clinic.max_doctors, max_docs)
            self.assertEqual(clinic.max_branches, max_br)
            self.assertEqual(clinic.patient_sharing_mode, sharing)
            self.assertEqual(float(clinic.server_storage_quota_gb), float(srv_gb))
            self.assertEqual(float(clinic.cloud_storage_quota_gb), float(cld_gb))
            self.assertEqual(clinic.max_technicians, max_tech)
            preset = get_tariff_preset(plan)
            self.assertEqual(clinic.role_limits, preset['role_limits'])

            # Solo automatically creates 1 doctor login or we test login/me payload for a staff user.
            if plan == 'Solo':
                doc_user = PlatformUser.objects.filter(clinic=clinic, role='doctor').first()
                self.assertIsNotNone(doc_user)
                doc_user.password = 'test123'
                doc_user.save()
                username = doc_user.username
            else:
                username = f'{plan.lower()}_dir'
                self._make_user_and_employee(clinic, username, 'director')

            client, login_data = self._login(username)
            user_payload = login_data['user']
            self.assertEqual(user_payload['plan_tier'], plan)
            self.assertEqual(user_payload['clinic_limits']['max_branches'], max_br)
            self.assertEqual(user_payload['clinic_limits']['patient_sharing_mode'], sharing)
            self.assertEqual(user_payload['enabled_modules']['foto'], preset['enabled_modules']['foto'])
            self.assertEqual(user_payload['enabled_modules']['rentgen'], preset['enabled_modules']['rentgen'])
            self.assertEqual(user_payload['enabled_modules']['skan'], preset['enabled_modules']['skan'])

            me_res = client.get('/api/auth/me/')
            self.assertEqual(me_res.status_code, 200)
            self.assertEqual(me_res.json()['user']['plan_tier'], plan)
            self.assertIn('billing_cycle', me_res.json()['user']['clinic_limits'])
            self.assertIsNotNone(me_res.json()['user']['clinic_limits']['days_remaining'])
            self.assertTrue(me_res.json()['user']['clinic_limits'].get('support_phone'))

    def test_employee_limits_solo_start_standard_pro_vip(self):
        # 1) Solo: auto-doctor exists (1/1), cannot add admin or 2nd doctor
        solo, _ = self._create_clinic_via_api('Solo Limit Clinic', 'Solo')
        PlatformUser.objects.create(clinic=solo, username='solo_owner', password='test123', role='director')
        # Give Solo an active doctor already created by perform_create -> test via superadmin or solo director
        super_c = self._super_client()
        # Solo rejects director/admin/kassa employee creation
        for bad_role in ('director', 'admin', 'kassa', 'deputy_director'):
            r = super_c.post(
                f'/api/employees/?clinic={solo.id}',
                {'username': f's_{bad_role}', 'full_name': 'X', 'role': bad_role, 'clinic': solo.id},
                format='json',
                HTTP_X_DENTOS_REQUEST='1',
            )
            self.assertIn(r.status_code, (400, 403), f'Solo allowed role {bad_role}')

        # Solo already has 1 auto-created doctor; adding a 2nd doctor must fail
        r2 = super_c.post(
            f'/api/employees/?clinic={solo.id}',
            {'username': 'solo_doc2', 'full_name': 'Doc 2', 'role': 'doctor', 'clinic': solo.id},
            format='json',
            HTTP_X_DENTOS_REQUEST='1',
        )
        self.assertIn(r2.status_code, (400, 403))

        # 2) Start: {director: 1, deputy_director: 0, admin: 1, kassa: 1, doctor: 3}
        start, _ = self._create_clinic_via_api('Start Limit Clinic', 'Start')
        self._make_user_and_employee(start, 'start_dir', 'director')
        dir_c, _ = self._login('start_dir')

        # 2nd director blocked
        r = dir_c.post('/api/employees/', {'username': 'st_dir2', 'full_name': 'D2', 'role': 'director'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(r.status_code, (400, 403))
        # deputy blocked
        r = dir_c.post('/api/employees/', {'username': 'st_dep', 'full_name': 'Dep', 'role': 'deputy_director'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(r.status_code, (400, 403))
        # 1 admin ok, 2nd admin blocked
        r = dir_c.post('/api/employees/', {'username': 'st_adm1', 'full_name': 'A1', 'role': 'admin'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(r.status_code, 201)
        r = dir_c.post('/api/employees/', {'username': 'st_adm2', 'full_name': 'A2', 'role': 'admin'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(r.status_code, (400, 403))
        # 3 doctors ok, 4th blocked; inactive 4th cannot be reactivated via PATCH
        for i in range(1, 4):
            rd = dir_c.post('/api/employees/', {'username': f'st_d{i}', 'full_name': f'D{i}', 'role': 'doctor'}, format='json', HTTP_X_DENTOS_REQUEST='1')
            self.assertEqual(rd.status_code, 201)
        rd4 = dir_c.post('/api/employees/', {'username': 'st_d4', 'full_name': 'D4', 'role': 'doctor'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(rd4.status_code, (400, 403))
        inactive_doc = Employee.objects.create(clinic=start, username='st_inact', full_name='Inact', role='doctor', is_active=False)
        patch_r = dir_c.patch(f'/api/employees/{inactive_doc.id}/', {'is_active': True}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(patch_r.status_code, (400, 403))

        # 3) Pro: 15 doctors limit, unlimited roles
        pro, _ = self._create_clinic_via_api('Pro Limit Clinic', 'Pro')
        self._make_user_and_employee(pro, 'pro_dir1', 'director')
        pro_c, _ = self._login('pro_dir1')
        # Adding multiple directors/admins succeeds on Pro
        self.assertEqual(
            pro_c.post('/api/employees/', {'username': 'pro_dir2', 'full_name': 'D2', 'role': 'director'}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            201,
        )
        for i in range(15):
            Employee.objects.create(clinic=pro, username=f'pdoc_{i}', full_name=f'PD{i}', role='doctor', is_active=True)
        r_over = pro_c.post('/api/employees/', {'username': 'pdoc_16', 'full_name': 'PD16', 'role': 'doctor'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(r_over.status_code, (400, 403))

        # 4) VIP: unlimited doctors & roles
        vip, _ = self._create_clinic_via_api('VIP Limit Clinic', 'VIP')
        self._make_user_and_employee(vip, 'vip_dir', 'director')
        vip_c, _ = self._login('vip_dir')
        for i in range(17):
            Employee.objects.create(clinic=vip, username=f'vdoc_{i}', full_name=f'VD{i}', role='doctor', is_active=True)
        r_vip = vip_c.post('/api/employees/', {'username': 'vdoc_18', 'full_name': 'VD18', 'role': 'doctor'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(r_vip.status_code, 201)

    def test_branch_creation_limits(self):
        # Standard blocks branch creation
        std, _ = self._create_clinic_via_api('Std Branch', 'Standard')
        self._make_user_and_employee(std, 'std_bdir', 'director')
        std_c, _ = self._login('std_bdir')
        r_std = std_c.post('/api/branches/', {'name': 'Filial 2'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(r_std.status_code, 403)

        # Pro allows max 3 active branches
        pro, _ = self._create_clinic_via_api('Pro Branch', 'Pro')
        self._make_user_and_employee(pro, 'pro_bdir', 'director')
        pro_c, _ = self._login('pro_bdir')
        for idx in range(1, 4):
            rb = pro_c.post('/api/branches/', {'name': f'Pro Branch {idx}'}, format='json', HTTP_X_DENTOS_REQUEST='1')
            self.assertEqual(rb.status_code, 201)
        rb4 = pro_c.post('/api/branches/', {'name': 'Pro Branch 4'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(rb4.status_code, (400, 403))

        # VIP allows unlimited branches
        vip, _ = self._create_clinic_via_api('VIP Branch', 'VIP')
        self._make_user_and_employee(vip, 'vip_bdir', 'director')
        vip_c, _ = self._login('vip_bdir')
        for idx in range(1, 5):
            rv = vip_c.post('/api/branches/', {'name': f'VIP Branch {idx}'}, format='json', HTTP_X_DENTOS_REQUEST='1')
            self.assertEqual(rv.status_code, 201)

    def test_patient_isolation_modes_and_sharing_toggle(self):
        # A) Isolated mode (Standard): Doctor A cannot see Doctor B's patients
        std, _ = self._create_clinic_via_api('Std Isolated', 'Standard')
        doc_a = self._make_user_and_employee(std, 'doc_iso_a', 'doctor')
        doc_b = self._make_user_and_employee(std, 'doc_iso_b', 'doctor')
        self._make_user_and_employee(std, 'dir_iso', 'director')

        p_a = Patient.objects.create(clinic=std, full_name='Patient A', phone='998901111111', assigned_doctor=doc_a)
        p_b = Patient.objects.create(clinic=std, full_name='Patient B', phone='998902222222', assigned_doctor=doc_b)
        p_c_appt = Patient.objects.create(clinic=std, full_name='Patient C', phone='998903333333', assigned_doctor=doc_b)
        start_dt = timezone.now() + timedelta(days=2)
        Appointment.objects.create(
            clinic=std,
            patient=p_c_appt,
            doctor=doc_a,
            start_time=start_dt,
            end_time=start_dt + timedelta(hours=1),
        )

        c_a, _ = self._login('doc_iso_a')
        raw_pats = c_a.get('/api/patients/').json()
        pat_items = raw_pats['results'] if isinstance(raw_pats, dict) else raw_pats
        list_ids = {p['id'] for p in pat_items}
        self.assertIn(p_a.id, list_ids)
        self.assertIn(p_c_appt.id, list_ids)  # Doctor A has an appointment with p_c_appt
        self.assertNotIn(p_b.id, list_ids)

        # Direct URL access to Doctor B's patient must return 404 across endpoints
        self.assertEqual(c_a.get(f'/api/patients/{p_b.id}/').status_code, 404)
        self.assertEqual(c_a.get(f'/api/patient-records/{p_b.id}/').status_code, 404)
        self.assertEqual(c_a.get(f'/api/photo-protocol/?patient={p_b.id}').status_code, 404)
        raw_media = c_a.get(f'/api/patient-media/?patient={p_b.id}').json()
        media_items = raw_media['results'] if isinstance(raw_media, dict) else raw_media
        self.assertEqual(media_items, [])

        # Standard director cannot toggle sharing mode to 'shared' (403)
        c_std_dir, _ = self._login('dir_iso')
        self.assertEqual(
            c_std_dir.post('/api/clinic/sharing-mode/', {'patient_sharing_mode': 'shared'}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )

        # B) Pro clinic: defaults to shared, director can toggle to branch
        pro, _ = self._create_clinic_via_api('Pro Isolation', 'Pro')
        b1 = Branch.objects.create(clinic=pro, name='Chilonzor')
        b2 = Branch.objects.create(clinic=pro, name='Yunusobod')
        self._make_user_and_employee(pro, 'pro_iso_dir', 'director')
        p_doc1 = self._make_user_and_employee(pro, 'pro_doc1', 'doctor', branch=b1)
        p_doc2 = self._make_user_and_employee(pro, 'pro_doc2', 'doctor', branch=b2)
        pat1 = Patient.objects.create(clinic=pro, branch=b1, assigned_doctor=p_doc1, full_name='Br1 Pat', phone='998904444444')
        pat2 = Patient.objects.create(clinic=pro, branch=b2, assigned_doctor=p_doc2, full_name='Br2 Pat', phone='998905555555')

        # Shared mode: Branch 1 doctor sees both patients
        c_p1, _ = self._login('pro_doc1')
        raw_shared = c_p1.get('/api/patients/').json()
        shared_ids = {p['id'] for p in (raw_shared['results'] if isinstance(raw_shared, dict) else raw_shared)}
        self.assertEqual(shared_ids, {pat1.id, pat2.id})

        # Non-director cannot switch sharing mode
        self.assertEqual(
            c_p1.post('/api/clinic/sharing-mode/', {'patient_sharing_mode': 'branch'}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )

        # Director switches Pro to 'branch'
        c_pdir, _ = self._login('pro_iso_dir')
        r_sw = c_pdir.post('/api/clinic/sharing-mode/', {'patient_sharing_mode': 'branch'}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(r_sw.status_code, 200)
        self.assertEqual(r_sw.json()['patient_sharing_mode'], 'branch')

        # Branch 1 doctor now only sees Branch 1 patient
        raw_branch = c_p1.get('/api/patients/').json()
        branch_ids = {p['id'] for p in (raw_branch['results'] if isinstance(raw_branch, dict) else raw_branch)}
        self.assertEqual(branch_ids, {pat1.id})
        self.assertEqual(c_p1.get(f'/api/patients/{pat2.id}/').status_code, 404)

    def test_foto_rentgen_skan_and_zero_cloud_locks(self):
        std, _ = self._create_clinic_via_api('Std Media', 'Standard')
        doc = self._make_user_and_employee(std, 'std_mdoc', 'doctor')
        pat = Patient.objects.create(clinic=std, assigned_doctor=doc, full_name='Media Pat', phone='998906666666')
        c_doc, _ = self._login('std_mdoc')

        # foto & photo-protocol are allowed on Standard
        res_pp = c_doc.get(f'/api/photo-protocol/?patient={pat.id}')
        self.assertEqual(res_pp.status_code, 200)
        img = SimpleUploadedFile('test.jpg', b'\xff\xd8\xff\xe0\x00\x10JFIF', content_type='image/jpeg')
        res_foto = c_doc.post('/api/patient-media/', {'patient': pat.id, 'kind': 'foto', 'file': img}, HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(res_foto.status_code, 201, res_foto.content)

        # rentgen and skan are blocked (403) on Standard
        img2 = SimpleUploadedFile('xray.jpg', b'\xff\xd8\xff\xe0\x00\x10JFIF', content_type='image/jpeg')
        self.assertEqual(
            c_doc.post('/api/patient-media/', {'patient': pat.id, 'kind': 'rentgen', 'file': img2}, HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )
        img3 = SimpleUploadedFile('scan.stl', b'solid model', content_type='application/octet-stream')
        self.assertEqual(
            c_doc.post('/api/patient-media/', {'patient': pat.id, 'kind': 'skan', 'file': img3}, HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )
        self.assertEqual(
            c_doc.put(f'/api/patient-records/{pat.id}/', {'section': 'xrays', 'value': [{'id': 'x1'}]}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )
        self.assertEqual(
            c_doc.put(f'/api/patient-records/{pat.id}/', {'section': 'scan', 'value': [{'id': 's1'}]}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )

        # 0 GB Cloud quota blocks uploads even if 'foto' flag were turned on manually
        start_zero, _ = self._create_clinic_via_api('Zero Cloud', 'Start', {'enabled_modules': {**get_tariff_preset('Start')['enabled_modules'], 'foto': True}})
        zdoc = self._make_user_and_employee(start_zero, 'zero_doc', 'doctor')
        zpat = Patient.objects.create(clinic=start_zero, assigned_doctor=zdoc, full_name='Zero Pat', phone='998907777777')
        c_zero, _ = self._login('zero_doc')
        img4 = SimpleUploadedFile('foto.jpg', b'\xff\xd8\xff\xe0\x00\x10JFIF', content_type='image/jpeg')
        self.assertEqual(
            c_zero.post('/api/patient-media/', {'patient': zpat.id, 'kind': 'foto', 'file': img4}, HTTP_X_DENTOS_REQUEST='1').status_code,
            403,
        )

    def test_lab_and_technician_limits(self):
        tech1 = DentalTechnician.objects.create(name='Tech 1', lab_name='Lab 1', phone='998901010101', username='tech1', password='1111')
        tech2 = DentalTechnician.objects.create(name='Tech 2', lab_name='Lab 2', phone='998902020202', username='tech2', password='2222')

        # Start has lab=False -> 403
        start, _ = self._create_clinic_via_api('Start NoLab', 'Start')
        self._make_user_and_employee(start, 'st_lab_dir', 'director')
        c_st, _ = self._login('st_lab_dir')
        self.assertEqual(c_st.get('/api/lab-orders/').status_code, 403)

        # SuperAdmin enables lab + max_technicians=1 on Standard -> 1st tech ok, 2nd blocked
        std_lab, _ = self._create_clinic_via_api(
            'Std Lab 1',
            'Standard',
            {
                'max_technicians': 1,
                'enabled_modules': {**get_tariff_preset('Standard')['enabled_modules'], 'lab': True},
            },
        )
        super_c = self._super_client()
        r_t1 = super_c.post(f'/api/clinics/{std_lab.id}/link_technician/', {'technician_id': tech1.id}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertEqual(r_t1.status_code, 200)
        r_t2 = super_c.post(f'/api/clinics/{std_lab.id}/link_technician/', {'technician_id': tech2.id}, format='json', HTTP_X_DENTOS_REQUEST='1')
        self.assertIn(r_t2.status_code, (400, 403))

        # Pro allows unlimited technicians
        pro_lab, _ = self._create_clinic_via_api('Pro Lab', 'Pro')
        self.assertEqual(
            super_c.post(f'/api/clinics/{pro_lab.id}/link_technician/', {'technician_id': tech1.id}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            200,
        )
        self.assertEqual(
            super_c.post(f'/api/clinics/{pro_lab.id}/link_technician/', {'technician_id': tech2.id}, format='json', HTTP_X_DENTOS_REQUEST='1').status_code,
            200,
        )

    def test_module_api_locks_across_endpoints(self):
        # Solo locks: warehouse, reports (finance + dashboard_stats), tasks, pulse, telegram, reminders, whatsapp, ai_agent
        solo, _ = self._create_clinic_via_api('Solo Locks', 'Solo')
        doc_user = PlatformUser.objects.filter(clinic=solo, role='doctor').first()
        doc_user.password = 'test123'
        doc_user.save()
        c_solo, _ = self._login(doc_user.username)

        for ep in (
            '/api/warehouse/',
            '/api/finance/',
            '/api/tasks/',
            '/api/pulse/',
            '/api/telegram/status/',
            '/api/reminders/config/',
            '/api/whatsapp/config/',
            '/api/ai-agent/settings/',
        ):
            self.assertEqual(c_solo.get(ep).status_code, 403, f'Solo failed to block {ep}')

        dash = c_solo.get('/api/dashboard/stats/')
        self.assertEqual(dash.status_code, 200)
        self.assertFalse(dash.json().get('reports_enabled'))

        # Standard allows telegram & reminders, blocks whatsapp & ai_agent
        std, _ = self._create_clinic_via_api('Std Locks', 'Standard')
        self._make_user_and_employee(std, 'std_lock_dir', 'director')
        c_std, _ = self._login('std_lock_dir')
        self.assertEqual(c_std.get('/api/telegram/status/').status_code, 200)
        self.assertEqual(c_std.get('/api/reminders/config/').status_code, 200)
        self.assertEqual(c_std.get('/api/whatsapp/config/').status_code, 403)
        self.assertEqual(c_std.get('/api/ai-agent/settings/').status_code, 403)
