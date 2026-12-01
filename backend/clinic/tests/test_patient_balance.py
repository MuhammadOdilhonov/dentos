from decimal import Decimal
from django.contrib.auth.hashers import make_password
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from clinic.models import ClinicTenant, PlatformUser, Patient, ImportedLedgerEntry

WRITE = {'HTTP_X_DENTOS_REQUEST': '1'}


@override_settings(ENFORCE_API_AUTH=True)
class PatientBalanceAdjustTests(TestCase):
    def setUp(self):
        self.demo = ClinicTenant.objects.create(name='Demo')
        self.clinic_a = ClinicTenant.objects.create(name='Clinic A', status='active')
        self.clinic_b = ClinicTenant.objects.create(name='Clinic B', status='active')
        self.kassa_a = PlatformUser.objects.create(
            username='kassa_a',
            password=make_password('Pass-123456!'),
            full_name='Kassir A',
            role='kassa',
            clinic=self.clinic_a,
        )
        self.dir_b = PlatformUser.objects.create(
            username='dir_b',
            password=make_password('Pass-123456!'),
            full_name='Director B',
            role='director',
            clinic=self.clinic_b,
        )
        self.patient_a = Patient.objects.create(
            full_name='Excel Qarzdor',
            phone='+998901234567',
            clinic=self.clinic_a,
            source='excel',
            balance=Decimal('-140000.00'),
        )
        ImportedLedgerEntry.objects.create(
            clinic=self.clinic_a,
            patient=self.patient_a,
            patient_name=self.patient_a.full_name,
            kind='charge',
            detail='Plomba',
            amount=Decimal('140000.00'),
            paid=Decimal('0.00'),
            running_balance=Decimal('-140000.00'),
            status='debt',
        )

    def _login(self, username):
        client = APIClient()
        res = client.post(
            '/api/auth/login/',
            {'username': username, 'password': 'Pass-123456!'},
            format='json',
            **WRITE,
        )
        self.assertEqual(res.status_code, 200, res.content)
        return client

    def test_adjust_balance_clears_wallet_and_imported_ledger_debt(self):
        client = self._login('kassa_a')
        res = client.post(
            f'/api/patients/{self.patient_a.id}/adjust-balance/',
            {'delta': 140000},
            format='json',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
            **WRITE,
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data['balance'], 0.0)

        self.patient_a.refresh_from_db()
        self.assertEqual(self.patient_a.balance, Decimal('0.00'))

        ledger = client.get(
            f'/api/patients/{self.patient_a.id}/imported-ledger/',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
        )
        self.assertEqual(ledger.status_code, 200)
        self.assertEqual(ledger.data['official_balance'], 0.0)

        # Reverse payment restores the debt
        rev = client.post(
            f'/api/patients/{self.patient_a.id}/adjust-balance/',
            {'delta': -140000},
            format='json',
            HTTP_X_CLINIC_ID=str(self.clinic_a.id),
            **WRITE,
        )
        self.assertEqual(rev.status_code, 200)
        self.assertEqual(rev.data['balance'], -140000.0)

    def test_cross_clinic_adjust_balance_blocked(self):
        client_b = self._login('dir_b')
        res = client_b.post(
            f'/api/patients/{self.patient_a.id}/adjust-balance/',
            {'delta': 140000},
            format='json',
            HTTP_X_CLINIC_ID=str(self.clinic_b.id),
            **WRITE,
        )
        self.assertEqual(res.status_code, 404)
        self.patient_a.refresh_from_db()
        self.assertEqual(self.patient_a.balance, Decimal('-140000.00'))
