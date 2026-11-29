import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkDoctorOverlapLimit,
  computeColumnCardLayouts,
  formatCompactPatientName,
  getContrastTextColor
} from '../src/lib/appointmentOverlap.ts';

const ms = (timeStr) => new Date(`2026-11-29T${timeStr}:00`).getTime();

test('allows up to 2 overlapping appointments per doctor and rejects a 3rd', () => {
  const appts = [
    {
      id: 1,
      patient: 10,
      patient_name: 'Patient One',
      patient_phone: '+998901111111',
      doctor: 5,
      doctor_name: 'Dr. Sardor',
      doctor_color: '#0D9488',
      start_time: '2026-11-29T09:00:00',
      end_time: '2026-11-29T10:00:00',
      treatment_notes: '',
      sms_sent: false,
      status: 'confirmed',
      color_code: '#0D9488',
      price: 0,
      paid_amount: 0
    }
  ];

  // 2nd overlapping appointment 09:30 - 12:00 is allowed
  const second = checkDoctorOverlapLimit(appts, 5, ms('09:30'), ms('12:00'));
  assert.equal(second.allowed, true);
  assert.equal(second.maxConcurrent, 1);

  // Add the 2nd appointment
  appts.push({
    ...appts[0],
    id: 2,
    patient: 11,
    patient_name: 'Patient Two',
    start_time: '2026-11-29T09:30:00',
    end_time: '2026-11-29T12:00:00'
  });

  // 3rd appointment overlapping 09:30 - 10:00 is rejected
  const thirdOverlap = checkDoctorOverlapLimit(appts, 5, ms('09:30'), ms('10:30'));
  assert.equal(thirdOverlap.allowed, false);
  assert.equal(thirdOverlap.maxConcurrent, 2);

  // Booking at 10:00 - 11:00 only overlaps #2 (not #1), so allowed = true
  const sequential = checkDoctorOverlapLimit(appts, 5, ms('10:00'), ms('11:00'));
  assert.equal(sequential.allowed, true);
  assert.equal(sequential.maxConcurrent, 1);

  // Editing appointment #2 itself is allowed
  const editSelf = checkDoctorOverlapLimit(appts, 5, ms('09:30'), ms('12:00'), 2);
  assert.equal(editSelf.allowed, true);
  assert.equal(editSelf.maxConcurrent, 1);
});

test('ignores cancelled/no_show and rejects blocked slots', () => {
  const appts = [
    {
      id: 1,
      patient: 10,
      patient_name: 'Cancelled',
      patient_phone: '',
      doctor: 5,
      doctor_name: 'Dr. Sardor',
      doctor_color: '#0D9488',
      start_time: '2026-11-29T09:00:00',
      end_time: '2026-11-29T10:00:00',
      treatment_notes: '',
      sms_sent: false,
      status: 'cancelled',
      color_code: '#EF4444',
      price: 0,
      paid_amount: 0
    },
    {
      id: 2,
      patient: 11,
      patient_name: 'No show',
      patient_phone: '',
      doctor: 5,
      doctor_name: 'Dr. Sardor',
      doctor_color: '#0D9488',
      start_time: '2026-11-29T09:00:00',
      end_time: '2026-11-29T10:00:00',
      treatment_notes: '',
      sms_sent: false,
      status: 'no_show',
      color_code: '#64748B',
      price: 0,
      paid_amount: 0
    },
    {
      id: 3,
      patient: 0,
      patient_name: 'Vaqt bloklangan',
      patient_phone: '',
      doctor: 5,
      doctor_name: 'Dr. Sardor',
      doctor_color: '#64748B',
      start_time: '2026-11-29T14:00:00',
      end_time: '2026-11-29T15:00:00',
      treatment_notes: '',
      sms_sent: false,
      status: 'blocked',
      color_code: '#64748B',
      price: 0,
      paid_amount: 0
    }
  ];

  assert.equal(checkDoctorOverlapLimit(appts, 5, ms('09:00'), ms('10:00')).allowed, true);
  const blockedRes = checkDoctorOverlapLimit(appts, 5, ms('14:15'), ms('14:45'));
  assert.equal(blockedRes.allowed, false);
  assert.equal(blockedRes.hasBlocked, true);
});

test('computes side-by-side lanes and reuses freed lane', () => {
  const base = {
    patient: 1,
    patient_name: 'Test',
    patient_phone: '',
    doctor: 5,
    doctor_name: 'Dr',
    doctor_color: '#0D9488',
    treatment_notes: '',
    sms_sent: false,
    status: 'confirmed',
    color_code: '#0D9488',
    price: 0,
    paid_amount: 0
  };
  const appts = [
    { ...base, id: 1, start_time: '2026-11-29T09:00:00', end_time: '2026-11-29T10:00:00' },
    { ...base, id: 2, start_time: '2026-11-29T09:30:00', end_time: '2026-11-29T12:00:00' },
    { ...base, id: 3, start_time: '2026-11-29T10:00:00', end_time: '2026-11-29T11:00:00' },
    { ...base, id: 4, start_time: '2026-11-29T13:00:00', end_time: '2026-11-29T14:00:00' }
  ];

  const { layouts } = computeColumnCardLayouts(appts);
  assert.deepEqual(layouts.get(1), { lane: 0, totalLanes: 2 });
  assert.deepEqual(layouts.get(2), { lane: 1, totalLanes: 2 });
  assert.deepEqual(layouts.get(3), { lane: 0, totalLanes: 2 });
  assert.deepEqual(layouts.get(4), { lane: 0, totalLanes: 1 });
});

test('formats compact patient names and selects readable contrast text', () => {
  assert.equal(formatCompactPatientName('Zarina Mahmudova', true), 'Zarina M.');
  assert.equal(formatCompactPatientName('Zarina Mahmudova', false), 'Zarina Mahmudova');
  assert.equal(formatCompactPatientName('Zarina', true), 'Zarina');

  assert.equal(getContrastTextColor('#0D9488'), '#FFFFFF');
  assert.equal(getContrastTextColor('#FACC15'), '#0F172A');
});
