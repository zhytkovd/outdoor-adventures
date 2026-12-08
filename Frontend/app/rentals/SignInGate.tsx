'use client';

import { useState } from 'react';
import type { UserInfo, BereaRole, Reservation, PublicReservationLookup } from './types';
import {
  lookupReservationById,
  verifyUserSignIn,
  formatDateTimeFull,
  OAP_SHORT_NAME,
} from './api';
import {
  C, Btn, Field, TextInput, SelectInput, Card, StatusBadge, Modal, AlertBanner,
} from '@/components/rentals/ui';

const ROLE_OPTIONS: { label: string; value: BereaRole }[] = [
  { label: 'Student (Base Camp Pickup)', value: 'student' },
  { label: 'Faculty (Delivery & Faculty Gear Eligible)', value: 'faculty' },
  { label: 'Staff (Delivery & Faculty Gear Eligible)', value: 'staff' },
];
// OAP staff sign in through the Staff portal (/staff), not here.

export function ReservationLookupModal({
  reservations,
  onClose,
}: {
  reservations: Reservation[];
  onClose: () => void;
}) {
  const [queryId, setQueryId] = useState('');
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<PublicReservationLookup | null>(null);

  const handleLookup = async () => {
    if (!queryId.trim() || searching) return;
    setSearching(true);
    try {
      const found = await lookupReservationById(queryId, reservations);
      setResult(found);
      setSearched(true);
    } finally {
      setSearching(false);
    }
  };

  return (
    <Modal
      title="Check Reservation Status by #"
      onClose={onClose}
      footer={<Btn variant="secondary" onClick={onClose}>Close</Btn>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <AlertBanner
          variant="info"
          title="Privacy-safe status lookup"
          body="Enter a Reservation ID (e.g. R101) to view ticket status and dates. Personal requester information (name, B#, email, and room number) is hidden for privacy."
        />

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <Field label="Reservation #">
              <TextInput
                value={queryId}
                onChange={v => { setQueryId(v); setSearched(false); }}
                placeholder="e.g. R101"
              />
            </Field>
          </div>
          <Btn variant="primary" onClick={handleLookup} disabled={!queryId.trim() || searching}>
            {searching ? 'Looking up…' : 'Look up'}
          </Btn>
        </div>

        {searched && !result && (
          <div style={{ padding: '16px', borderRadius: 10, backgroundColor: '#F8E7E3', color: '#A33B2A', fontSize: 13 }}>
            No reservation found matching <strong>{queryId.trim().toUpperCase()}</strong>. Please check the Reservation ID on your confirmation receipt.
          </div>
        )}

        {result && (
          <Card style={{ padding: 20, backgroundColor: C.sand }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ fontSize: 16, fontWeight: 700, color: C.tp }}>Ticket #{result.id}</span>
              <StatusBadge status={result.status} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {[
                ['Submitted Date', result.submittedAt || '—'],
                [
                  result.fulfillment === 'Delivery' ? 'Delivery Date & Time' : 'Pickup Date & Time',
                  formatDateTimeFull(result.pickupDate, result.pickupTime),
                ],
                ['Return / Due Date & Time', formatDateTimeFull(result.returnDate, result.returnTime)],
                ...(result.checkoutDate ? [['Checked Out Date', result.checkoutDate]] : []),
                ...(result.checkinDate ? [['Checked In Date', result.checkinDate]] : []),
                ['Fulfillment Method', result.fulfillment === 'Delivery' ? 'Campus Delivery (Location Protected)' : 'Base Camp Pickup'],
                ['Gear Reserved', result.itemSummaryText || '—'],
              ].map(([label, val], idx, arr) => (
                <div
                  key={label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '8px 0',
                    borderBottom: idx < arr.length - 1 ? `1px solid ${C.border}` : 'none',
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: C.ts }}>{label}</span>
                  <span style={{ color: C.tp, fontWeight: 500 }}>{val}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </Modal>
  );
}

export function SignInGate({
  reservations,
  onSignIn,
}: {
  reservations: Reservation[];
  onSignIn: (user: UserInfo) => void;
}) {
  const [bNumber, setBNumber] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [userType, setUserType] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [showLookup, setShowLookup] = useState(false);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!bNumber.trim().match(/^B\d{8}$/i)) {
      e.bNumber = 'B# must be B followed by 8 digits (e.g. B01234567)';
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.endsWith('@berea.edu') || cleanEmail.length <= '@berea.edu'.length) {
      e.email = 'Enter a valid Berea College email address (e.g. you@berea.edu)';
    }
    if (!fullName.trim()) {
      e.fullName = 'Full name is required';
    }
    if (!userType) {
      e.userType = 'Please select your Berea role';
    }
    return e;
  };

  const handleSubmit = async () => {
    setAuthError(null);
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    setErrors({});
    setVerifying(true);
    try {
      const normalizedBNum = bNumber.trim().toUpperCase();
      const verifiedUser = await verifyUserSignIn({
        bNumber: normalizedBNum,
        email: email.trim().toLowerCase(),
        fullName: fullName.trim(),
        userType: userType as BereaRole,
      });
      onSignIn(verifiedUser);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div>
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <h1 style={{ fontSize: 32, fontWeight: 700, color: C.tp, margin: 0, letterSpacing: '-0.02em' }}>
          Berea {OAP_SHORT_NAME}
        </h1>
        <p style={{ fontSize: 15, color: C.ts, marginTop: 8 }}>
          Sign in with your Berea College credentials to reserve equipment.
        </p>
      </div>

      <div style={{ maxWidth: 560, margin: '0 auto' }}>
        <Card style={{ padding: 32 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Field label="B# *" helper="Format: B followed by 8 digits (e.g. B01234567)" error={errors.bNumber}>
              <TextInput value={bNumber} onChange={setBNumber} placeholder="B01234567" error={!!errors.bNumber} />
            </Field>

            <Field label="Email *" helper="Must be your @berea.edu email address" error={errors.email}>
              <TextInput value={email} onChange={setEmail} placeholder="you@berea.edu" error={!!errors.email} />
            </Field>

            <Field label="Full Name *" error={errors.fullName}>
              <TextInput value={fullName} onChange={setFullName} placeholder="Your full name" error={!!errors.fullName} />
            </Field>

            <Field label="Role *" error={errors.userType}>
              <SelectInput
                value={userType}
                onChange={setUserType}
                placeholder="Select your role (student, faculty, staff)"
                options={ROLE_OPTIONS}
              />
            </Field>

            {authError && (
              <div style={{ padding: '12px 14px', borderRadius: 8, backgroundColor: '#F8E7E3', color: '#A33B2A', fontSize: 13 }}>
                {authError}
              </div>
            )}

            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Btn variant="primary" fullWidth onClick={handleSubmit} disabled={verifying}>
                {verifying ? 'Verifying credentials…' : `Continue to ${OAP_SHORT_NAME}`}
              </Btn>
              <Btn variant="secondary" fullWidth onClick={() => setShowLookup(true)} disabled={verifying}>
                Look up reservation status by #
              </Btn>
            </div>
          </div>
        </Card>
      </div>

      {showLookup && (
        <ReservationLookupModal
          reservations={reservations}
          onClose={() => setShowLookup(false)}
        />
      )}
    </div>
  );
}
