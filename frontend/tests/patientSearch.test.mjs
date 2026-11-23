import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cyrToLat,
  latToCyr,
  matchesPatientFlexible
} from '../src/lib/patientSearch.ts';

test('transliteration works both ways', () => {
  assert.equal(cyrToLat('Амирхон Миродилов'), 'amirxon mirodilov');
  assert.equal(latToCyr('Amirxon Mirodilov'), 'амирхон миродилов');
  assert.equal(cyrToLat('миро ами'), 'miro ami');
  assert.equal(latToCyr('Odilxonov Muhammad'), 'одилхонов муҳаммад');
});

test('matches "миро ами" against "Амирхон Миродилов"', () => {
  const patient = {
    id: 1,
    full_name: 'Амирхон Миродилов',
    phone: '+998 97 851 88 88'
  };
  assert.equal(matchesPatientFlexible(patient, 'миро ами'), true);
  assert.equal(matchesPatientFlexible(patient, 'ами миро'), true);
  assert.equal(matchesPatientFlexible(patient, 'miro ami'), true);
});

test('matches "Odil M", "Muhamm O", "Muhammad Odil" against "Odilxonov Muhammad"', () => {
  const patient = {
    id: 2,
    full_name: 'Odilxonov Muhammad',
    phone: '+998 90 123 45 67'
  };
  assert.equal(matchesPatientFlexible(patient, 'Odilxonov Muhammad'), true);
  assert.equal(matchesPatientFlexible(patient, 'Muhammad Odil'), true);
  assert.equal(matchesPatientFlexible(patient, 'Odil M'), true);
  assert.equal(matchesPatientFlexible(patient, 'Muhamm O'), true);
  assert.equal(matchesPatientFlexible(patient, 'm odil'), true);
  assert.equal(matchesPatientFlexible(patient, 'одил м'), true);
});

test('matches phone number fragments and mixed queries', () => {
  const patient = {
    id: 3,
    full_name: 'Амирхон Миродилов',
    phone: '+998 97 851 88 88'
  };
  assert.equal(matchesPatientFlexible(patient, '851 88'), true);
  assert.equal(matchesPatientFlexible(patient, '97851'), true);
  assert.equal(matchesPatientFlexible(patient, 'Амир 851'), true);
  assert.equal(matchesPatientFlexible(patient, 'amir 97'), true);
  assert.equal(matchesPatientFlexible(patient, '99999999'), false);
});
