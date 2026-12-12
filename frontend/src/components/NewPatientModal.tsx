'use client';

import React from 'react';
import { Patient } from '../lib/types';
import PatientEditModal from './PatientEditModal';

interface NewPatientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (patientData: Partial<Patient>, profileRecord?: Record<string, any>) => void | Promise<void>;
}

export default function NewPatientModal({ isOpen, onClose, onSave }: NewPatientModalProps) {
  return (
    <PatientEditModal
      isOpen={isOpen}
      onClose={onClose}
      mode="create"
      onSave={async (createdPayload, profileRecord) => {
        await onSave(createdPayload, profileRecord);
      }}
    />
  );
}
