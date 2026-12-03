'use client';

import { useState, useMemo, useEffect } from 'react';
import type {
  UserInfo,
  BereaRole,
  GearItem,
  GearCondition,
  Reservation,
  ReservationStatus,
  ReservationItem,
  Fulfillment,
  RentalUserAnalytics,
  RentalHoursConfig,
} from './types';
import { roleLabel } from './types';
import {
  todayISO,
  addDays,
  getNextReservationId,
  createReservation,
  updateReservationStatus,
  checkInReservation,
  updateReservationNotes,
  markGearReadyInDb,
  fetchRentalUserAnalytics,
  computeRentalUserAnalyticsFromReservations,
  updateRentalHours,
  formatRentalHoursLabel,
  formatDateTimeShort,
  formatDateTimeFull,
  buildMailtoHref,
  buildDenialEmailDraft,
  buildStudentContactEmailDraft,
  OAP_SHORT_NAME,
  OAP_CONTACT_EMAIL,
} from './api';
import {
  C, Btn, IconBtn, SearchField, StatusBadge, EmptyState, Modal,
  Textarea, Field, TextInput, SelectInput, DateInput, TimeInput,
  AlertBanner, Card, Pagination, EyeIcon, EditIcon, MailIcon, PlusIcon, XIcon, ClockIcon,
} from '@/components/rentals/ui';

const RESERVATIONS_PAGE_SIZE = 10;

// ── Helpers ──────────────────────────────────────────────────────────────────
function summarizeFulfillment(
  items: { fulfillment: 'Pickup' | 'Delivery'; deliveryLocation?: string }[]
): string {
  if (!items.length) return 'Base Camp Pickup';
  const hasPickup = items.some(i => i.fulfillment === 'Pickup');
  const deliveries = items.filter(i => i.fulfillment === 'Delivery');
  if (deliveries.length === 0) return 'Base Camp Pickup';
  const uniqueLocs = Array.from(new Set(deliveries.map(d => d.deliveryLocation).filter(Boolean)));
  const locText = uniqueLocs.length > 0 ? `Delivery (${uniqueLocs.join(', ')})` : 'Campus Delivery';
  return hasPickup ? `Base Camp & ${locText}` : locText;
}

// ── Email Student modal (pre-filled mailto + copy; server emails send automatically on submit/deny) ──
function EmailStudentModal({
  initialTo,
  recipientName,
  initialSubject,
  initialBody,
  notice,
  onClose,
  showToast,
}: {
  initialTo: string;
  recipientName: string;
  initialSubject: string;
  initialBody: string;
  notice?: string | null;
  onClose: () => void;
  showToast: (msg: string) => void;
}) {
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [statusMsg, setStatusMsg] = useState<{ variant: 'info' | 'warning' | 'success'; text: string } | null>(
    notice ? { variant: 'warning', text: notice } : null
  );

  const hasValidRecipient = Boolean(initialTo && initialTo.includes('@'));

  const handleOpenMailClient = () => {
    if (!hasValidRecipient) {
      setStatusMsg({
        variant: 'warning',
        text: 'This reservation has no valid recipient email address on file.',
      });
      return;
    }
    window.location.href = buildMailtoHref({
      to: initialTo,
      subject: subject.trim(),
      body: body.trim(),
    });
    showToast(`Opened pre-filled email draft to ${initialTo}.`);
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(
        `To: ${initialTo}\nSubject: ${subject.trim()}\n\n${body.trim()}`
      );
      showToast(`Email draft for ${initialTo} copied to clipboard.`);
    } catch {
      setStatusMsg({
        variant: 'warning',
        text: 'Could not copy automatically. Use "Open in Email Client" instead.',
      });
    }
  };

  return (
    <Modal
      title={`Email ${recipientName}`}
      onClose={onClose}
      footer={
        <>
          <Btn variant="secondary" onClick={handleCopyMessage} disabled={!subject.trim() || !body.trim()}>
            Copy Draft
          </Btn>
          <Btn variant="primary" onClick={handleOpenMailClient} disabled={!hasValidRecipient || !subject.trim() || !body.trim()}>
            <MailIcon size={14} /> Open in Email Client
          </Btn>
          <Btn variant="ghost" onClick={onClose}>Close</Btn>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {!hasValidRecipient && (
          <AlertBanner
            variant="warning"
            title="Missing recipient email"
            body="No email address is recorded for this renter."
          />
        )}
        {statusMsg && (
          <AlertBanner
            variant={statusMsg.variant}
            title={statusMsg.variant === 'warning' ? 'Email client draft' : 'Email status'}
            body={statusMsg.text}
          />
        )}

        <div style={{ fontSize: 13, color: C.ts, backgroundColor: C.sand, padding: '10px 12px', borderRadius: 8 }}>
          <div><strong>To:</strong> {recipientName} &lt;{initialTo}&gt;</div>
          <div style={{ marginTop: 2 }}><strong>Reply-To:</strong> {OAP_CONTACT_EMAIL}</div>
        </div>

        <Field label="Subject">
          <TextInput value={subject} onChange={setSubject} placeholder="Email subject…" />
        </Field>

        <Field label="Message">
          <Textarea value={body} onChange={setBody} placeholder="Write your message to the renter…" />
        </Field>
      </div>
    </Modal>
  );
}

// ── Deny Confirmation modal ──────────────────────────────────────────────────
function DenyReservationModal({
  res,
  busy,
  onClose,
  onConfirm,
}: {
  res: Reservation;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string, sendEmail: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [sendEmail, setSendEmail] = useState(true);

  return (
    <Modal
      title={`Confirm Deny Reservation #${res.id}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose} disabled={busy}>Cancel</Btn>
          <Btn variant="destructive" onClick={() => onConfirm(reason, sendEmail)} disabled={busy}>
            {busy ? 'Denying…' : 'Confirm Deny'}
          </Btn>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <AlertBanner
          variant="warning"
          title={`Deny ${res.user.name}'s reservation?`}
          body={`Reserved units (${res.items.map(i => `${i.itemName} ×${i.quantity}`).join(', ')}) will immediately return to available inventory.`}
        />

        <Field
          label="Reason / message to student (recommended)"
          helper="Included in the notification email and visible on the student's reservation history."
        >
          <Textarea
            value={reason}
            onChange={setReason}
            placeholder="e.g. Requested tents are reserved for an OAP group trip on those dates. Please pick alternate dates or email outdooradventures@berea.edu."
          />
        </Field>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5, color: C.tp, fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={e => setSendEmail(e.target.checked)}
            style={{ width: 16, height: 16, accentColor: C.pine, cursor: 'pointer' }}
          />
          Send denial message to student ({res.user.email})
        </label>
      </div>
    </Modal>
  );
}

// ── Base Camp Hours modal (OAP Staff configurable pickup/return schedule) ────
const WEEKDAY_BUTTONS = [
  { day: 0, short: 'Sun', full: 'Sunday' },
  { day: 1, short: 'Mon', full: 'Monday' },
  { day: 2, short: 'Tue', full: 'Tuesday' },
  { day: 3, short: 'Wed', full: 'Wednesday' },
  { day: 4, short: 'Thu', full: 'Thursday' },
  { day: 5, short: 'Fri', full: 'Friday' },
  { day: 6, short: 'Sat', full: 'Saturday' },
];

function BaseCampHoursModal({
  currentHours,
  onClose,
  onSaved,
  showToast,
}: {
  currentHours: RentalHoursConfig;
  onClose: () => void;
  onSaved: (updated: RentalHoursConfig) => void;
  showToast: (msg: string) => void;
}) {
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(currentHours.daysOfWeek);
  const [openTime, setOpenTime] = useState(currentHours.openTime);
  const [closeTime, setCloseTime] = useState(currentHours.closeTime);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleDay = (day: number) => {
    setError(null);
    setDaysOfWeek(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const previewLabel = formatRentalHoursLabel(daysOfWeek, openTime, closeTime);

  const handleSave = async () => {
    setError(null);
    if (daysOfWeek.length === 0) {
      setError('Select at least one open day of the week.');
      return;
    }
    if (!openTime || !closeTime || openTime >= closeTime) {
      setError('Closing time must be after opening time.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateRentalHours({ daysOfWeek, openTime, closeTime });
      onSaved(updated);
      showToast(`Base Camp pickup/return hours updated (${updated.label}).`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Base Camp hours.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Base Camp Pickup & Return Hours"
      onClose={() => !saving && onClose()}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose} disabled={saving}>Cancel</Btn>
          <Btn variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save Hours'}
          </Btn>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <AlertBanner
          variant="info"
          title="Enforced for self-serve renters"
          body="Renters can only pick up and return equipment on the open days and hours below (validated in both the UI and backend). OAP staff manual reservations can still override these hours."
        />

        <Field label="Open days *">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {WEEKDAY_BUTTONS.map(d => {
              const selected = daysOfWeek.includes(d.day);
              return (
                <button
                  key={d.day}
                  type="button"
                  onClick={() => toggleDay(d.day)}
                  title={d.full}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 999,
                    border: `1px solid ${selected ? C.pine : C.border}`,
                    backgroundColor: selected ? C.pine : C.surface,
                    color: selected ? '#fff' : C.ts,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {d.short}
                </button>
              );
            })}
          </div>
        </Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Open time *">
            <TimeInput value={openTime} onChange={v => { setOpenTime(v); setError(null); }} />
          </Field>
          <Field label="Close time *">
            <TimeInput value={closeTime} onChange={v => { setCloseTime(v); setError(null); }} />
          </Field>
        </div>

        <div style={{ backgroundColor: C.sand, borderRadius: 8, padding: '10px 12px', fontSize: 13, color: C.tp }}>
          <strong>Schedule preview:</strong> {previewLabel}
        </div>

        {error && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: 8, backgroundColor: '#F8E7E3', color: '#A33B2A', fontSize: 13 }}>
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ── Manual Reservation modal (OAP Staff walk-in / phone entry) ───────────────
function ManualReservationModal({
  gearItems,
  existingReservations,
  rentalHours,
  onClose,
  onCreated,
  showToast,
}: {
  gearItems: GearItem[];
  existingReservations: Reservation[];
  rentalHours: RentalHoursConfig;
  onClose: () => void;
  onCreated: (created: Reservation) => void;
  showToast: (msg: string) => void;
}) {
  const defaultPickup = todayISO();
  const [bNumber, setBNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [userType, setUserType] = useState<BereaRole>('student');
  const [initialStatus, setInitialStatus] = useState<ReservationStatus>('Approved');
  const [dateNeeded, setDateNeeded] = useState(defaultPickup);
  const [pickupTime, setPickupTime] = useState(rentalHours.openTime);
  const [returnDate, setReturnDate] = useState(addDays(defaultPickup, 14));
  const [returnTime, setReturnTime] = useState(rentalHours.closeTime);
  const [fulfillment, setFulfillment] = useState<Fulfillment>('Pickup');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [sendEmail, setSendEmail] = useState(true);

  const [selectedItemId, setSelectedItemId] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [draftItems, setDraftItems] = useState<ReservationItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Quick-fill from known renters seen in reservations
  const knownRenters = useMemo(() => {
    const map = new Map<string, Reservation['user']>();
    existingReservations.forEach(r => {
      if (r.user?.bNumber && !map.has(r.user.bNumber)) {
        map.set(r.user.bNumber, r.user);
      }
    });
    return Array.from(map.values());
  }, [existingReservations]);

  const draftedQtyByItem = useMemo(() => {
    return draftItems.reduce((acc, i) => {
      acc[i.itemId] = (acc[i.itemId] ?? 0) + i.quantity;
      return acc;
    }, {} as Record<string, number>);
  }, [draftItems]);

  const selectedGear = gearItems.find(g => g.id === selectedItemId) ?? null;
  const remainingForSelected = selectedGear
    ? Math.max(0, selectedGear.availableQuantity - (draftedQtyByItem[selectedGear.id] ?? 0))
    : 0;

  const maxReturnDate = dateNeeded ? addDays(dateNeeded, 14) : undefined;

  const handlePickupDateChange = (val: string) => {
    setDateNeeded(val);
    if (val) setReturnDate(addDays(val, 14));
  };

  const handleAddDraftItem = () => {
    setError(null);
    if (!selectedGear) {
      setError('Select a gear item to add.');
      return;
    }
    const qty = parseInt(itemQty, 10) || 1;
    if (qty <= 0 || qty > remainingForSelected) {
      setError(`Only ${remainingForSelected} unit(s) of ${selectedGear.name} available.`);
      return;
    }
    if (!dateNeeded || !returnDate) {
      setError('Pickup and return dates are required.');
      return;
    }
    if (returnDate < dateNeeded || (returnDate === dateNeeded && returnTime <= pickupTime)) {
      setError('Return date/time must be after pickup date/time.');
      return;
    }
    if (maxReturnDate && returnDate > maxReturnDate) {
      setError('Maximum rental period is 2 weeks (14 days).');
      return;
    }

    setDraftItems(prev => {
      const idx = prev.findIndex(p => p.itemId === selectedGear.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + qty };
        return copy;
      }
      return [
        ...prev,
        {
          itemId: selectedGear.id,
          itemName: selectedGear.name,
          isSet: selectedGear.isSet,
          quantity: qty,
          dateNeeded,
          pickupTime,
          returnDate,
          returnTime,
          fulfillment,
          deliveryLocation: fulfillment === 'Delivery' ? deliveryLocation.trim() || undefined : undefined,
        },
      ];
    });
    setSelectedItemId('');
    setItemQty('1');
  };

  const handleSubmit = async () => {
    setError(null);
    const cleanB = bNumber.trim().toUpperCase();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();

    if (!/^B\d{8}$/.test(cleanB)) {
      setError('B# must be B followed by 8 digits (e.g. B01234567).');
      return;
    }
    if (!cleanName) {
      setError('Renter full name is required.');
      return;
    }
    if (!cleanEmail.endsWith('@berea.edu') || cleanEmail.length <= '@berea.edu'.length) {
      setError('Enter a valid @berea.edu email address.');
      return;
    }
    if (fulfillment === 'Delivery' && !deliveryLocation.trim()) {
      setError('Campus delivery location is required for delivery.');
      return;
    }
    if (returnDate < dateNeeded || (returnDate === dateNeeded && returnTime <= pickupTime)) {
      setError('Return date/time must be after pickup date/time.');
      return;
    }
    if (maxReturnDate && returnDate > maxReturnDate) {
      setError('Maximum rental period is 2 weeks (14 days).');
      return;
    }

    // If staff selected an item in the dropdown but forgot to click "+ Add Item", include it automatically!
    let finalItems = [...draftItems];
    if (selectedGear && remainingForSelected > 0) {
      const qty = Math.min(Math.max(1, parseInt(itemQty, 10) || 1), remainingForSelected);
      finalItems.push({
        itemId: selectedGear.id,
        itemName: selectedGear.name,
        isSet: selectedGear.isSet,
        quantity: qty,
        dateNeeded,
        pickupTime,
        returnDate,
        returnTime,
        fulfillment,
        deliveryLocation: fulfillment === 'Delivery' ? deliveryLocation.trim() : undefined,
      });
    }

    if (finalItems.length === 0) {
      setError('Add at least one gear item to the reservation.');
      return;
    }

    // Sync schedule & fulfillment fields onto all items
    finalItems = finalItems.map(item => ({
      ...item,
      dateNeeded,
      pickupTime,
      returnDate,
      returnTime,
      fulfillment,
      deliveryLocation: fulfillment === 'Delivery' ? deliveryLocation.trim() : undefined,
    }));

    setSubmitting(true);
    try {
      const fallbackId = getNextReservationId(existingReservations);
      const created = await createReservation(
        {
          user: {
            userId: `U-${cleanB.slice(1)}`,
            name: cleanName,
            bNumber: cleanB,
            email: cleanEmail,
            userType,
          },
          items: finalItems,
          notes: notes.trim(),
          initialStatus,
          isManual: true,
          sendEmail,
        },
        fallbackId
      );
      onCreated(created);
      showToast(`Manual reservation #${created.id} created (${created.status}) for ${cleanName}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create manual reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Create Manual Reservation (OAP Staff)"
      onClose={() => !submitting && onClose()}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose} disabled={submitting}>Cancel</Btn>
          <Btn variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Reservation'}
          </Btn>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <AlertBanner
          variant="info"
          title="Walk-in / Manual Reservation"
          body={`Create a reservation on behalf of a student, faculty, or staff member. Inventory decrements immediately. Default return: 2 weeks (14 days max). Standard Base Camp hours: ${rentalHours.label} (staff manual entries may override hours).`}
        />

        {knownRenters.length > 0 && (
          <Field label="Quick-fill existing renter (optional)">
            <SelectInput
              value=""
              onChange={b => {
                const match = knownRenters.find(u => u.bNumber === b);
                if (match) {
                  setBNumber(match.bNumber);
                  setFullName(match.name);
                  setEmail(match.email);
                  setUserType(match.userType === 'oap' ? 'staff' : match.userType);
                }
              }}
              placeholder="Choose a previous renter to auto-fill…"
              options={knownRenters.map(u => ({
                label: `${u.name} (${u.bNumber} · ${roleLabel(u.userType)})`,
                value: u.bNumber,
              }))}
            />
          </Field>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Renter B# *">
            <TextInput value={bNumber} onChange={setBNumber} placeholder="B01234567" />
          </Field>
          <Field label="Role *">
            <SelectInput
              value={userType}
              onChange={v => setUserType(v as BereaRole)}
              options={[
                { label: 'Student', value: 'student' },
                { label: 'Faculty', value: 'faculty' },
                { label: 'Staff', value: 'staff' },
              ]}
            />
          </Field>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Full Name *">
            <TextInput value={fullName} onChange={setFullName} placeholder="Renter full name" />
          </Field>
          <Field label="Berea Email *">
            <TextInput value={email} onChange={setEmail} placeholder="renter@berea.edu" type="email" />
          </Field>
        </div>

        <div style={{ borderTop: `1px solid ${C.border}` }} />

        {/* Gear items selector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.tp }}>Select Equipment *</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <Field label="Gear / Set">
                <SelectInput
                  value={selectedItemId}
                  onChange={v => {
                    setSelectedItemId(v);
                    setItemQty('1');
                  }}
                  placeholder="Choose item…"
                  options={gearItems.map(g => {
                    const rem = Math.max(0, g.availableQuantity - (draftedQtyByItem[g.id] ?? 0));
                    return {
                      label: `${g.name} (${rem} available)`,
                      value: g.id,
                    };
                  })}
                />
              </Field>
            </div>
            <div style={{ width: 84 }}>
              <Field label="Qty">
                <SelectInput
                  value={itemQty}
                  onChange={setItemQty}
                  options={Array.from({ length: Math.max(1, Math.min(remainingForSelected || 1, 10)) }, (_, i) => ({
                    label: String(i + 1),
                    value: String(i + 1),
                  }))}
                />
              </Field>
            </div>
            <Btn variant="secondary" onClick={handleAddDraftItem} disabled={!selectedGear || remainingForSelected === 0}>
              <PlusIcon size={14} /> Add
            </Btn>
          </div>

          {draftItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {draftItems.map((it, idx) => (
                <div key={`${it.itemId}-${idx}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', backgroundColor: C.sand, borderRadius: 8, fontSize: 13 }}>
                  <span style={{ color: C.tp, fontWeight: 500 }}>
                    {it.itemName} <strong>× {it.quantity}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDraftItems(prev => prev.filter((_, i) => i !== idx))}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#A33B2A', display: 'flex', padding: 2 }}
                  >
                    <XIcon size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ borderTop: `1px solid ${C.border}` }} />

        {/* Dates & Times */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label={fulfillment === 'Delivery' ? 'Delivery Date *' : 'Pickup Date *'} helper="Same-day pickup allowed">
            <DateInput value={dateNeeded} onChange={handlePickupDateChange} min={todayISO()} />
          </Field>
          <Field label={fulfillment === 'Delivery' ? 'Delivery Time *' : 'Pickup Time *'}>
            <TimeInput value={pickupTime} onChange={setPickupTime} />
          </Field>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Return Date *" helper="2 weeks (14 days) default">
            <DateInput value={returnDate} onChange={setReturnDate} min={dateNeeded || todayISO()} max={maxReturnDate} />
          </Field>
          <Field label="Return Time *">
            <TimeInput value={returnTime} onChange={setReturnTime} />
          </Field>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Fulfillment">
            <SelectInput
              value={fulfillment}
              onChange={v => setFulfillment(v as Fulfillment)}
              options={[
                { label: 'Base Camp Pickup', value: 'Pickup' },
                { label: 'Campus Delivery', value: 'Delivery' },
              ]}
            />
          </Field>
          <Field label="Initial Ticket Status">
            <SelectInput
              value={initialStatus}
              onChange={v => setInitialStatus(v as ReservationStatus)}
              options={[
                { label: 'Approved (Ready for pickup)', value: 'Approved' },
                { label: 'Checked Out (Walk-in handed over)', value: 'Checked Out' },
                { label: 'Pending (Needs review)', value: 'Pending' },
              ]}
            />
          </Field>
        </div>

        {fulfillment === 'Delivery' && (
          <Field label="Campus Delivery Location *">
            <TextInput
              value={deliveryLocation}
              onChange={setDeliveryLocation}
              placeholder="Building and room number (e.g. Science Building 204)"
            />
          </Field>
        )}

        <Field label="Notes (optional)">
          <Textarea value={notes} onChange={setNotes} placeholder="Walk-in checkout details, special instructions…" />
        </Field>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13, color: C.tp }}>
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={e => setSendEmail(e.target.checked)}
            style={{ width: 16, height: 16, accentColor: C.pine, cursor: 'pointer' }}
          />
          Send confirmation email to renter (when SMTP is configured)
        </label>

        {error && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: 8, backgroundColor: '#F8E7E3', color: '#A33B2A', fontSize: 13 }}>
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ── Reservation detail / edit modal ──────────────────────────────────────────
function ReservationModal({
  res,
  onClose,
  onSave,
  onOpenEmail,
  editMode,
}: {
  res: Reservation;
  onClose: () => void;
  onSave: (updated: Reservation) => void;
  onOpenEmail: (res: Reservation) => void;
  editMode: boolean;
}) {
  const [conditionNotes, setConditionNotes] = useState(res.conditionNotes);
  const [staffNotes, setStaffNotes] = useState(res.notes);

  const timeline: ReservationStatus[] = ['Pending', 'Approved', 'Checked Out', 'Returned'];
  const currentIdx = timeline.indexOf(res.status as ReservationStatus);

  const save = () => {
    onSave({ ...res, conditionNotes, notes: staffNotes });
    onClose();
  };

  return (
    <Modal
      title={`Reservation ${res.id}${editMode ? ' — Edit' : ''}`}
      onClose={onClose}
      footer={
        <>
          <Btn variant="secondary" onClick={() => onOpenEmail(res)}>
            <MailIcon size={14} /> Email Student
          </Btn>
          {editMode && <Btn variant="primary" onClick={save}>Save changes</Btn>}
          <Btn variant={editMode ? 'ghost' : 'secondary'} onClick={onClose}>Close</Btn>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Requester */}
        <section>
          <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.ts, marginBottom: 10 }}>
            Requester & Ticket Metadata
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: 13 }}>
            {[
              ['Name', res.user.name],
              ['B# / User ID', `${res.user.bNumber} (${res.userId})`],
              ['Email', res.user.email],
              ['Role', roleLabel(res.user.userType)],
              ['Reservation Date', res.submittedAt],
              ['Processed By (Staff ID)', res.staffId || 'Unassigned'],
              ...(res.checkoutDate ? [['Checkout Date', res.checkoutDate]] : []),
              ...(res.checkinDate ? [['Check-In Date', res.checkinDate]] : []),
            ].map(([k, v]) => (
              <div key={k}>
                <div style={{ color: C.ts, fontSize: 11, marginBottom: 2 }}>{k}</div>
                <div style={{ color: C.tp, fontWeight: 500 }}>{v}</div>
              </div>
            ))}
          </div>
        </section>

        <div style={{ borderTop: `1px solid ${C.border}` }} />

        {/* Items */}
        <section>
          <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.ts, marginBottom: 10 }}>
            Reserved Gear / Sets
          </div>
          {res.items.map((item, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', fontSize: 13, padding: '8px 0', borderBottom: i < res.items.length - 1 ? `1px solid ${C.border}` : 'none', gap: 8 }}>
              <div>
                <span style={{ color: C.tp, fontWeight: 600 }}>{item.itemName}</span>
                <span style={{ color: C.td, fontSize: 11, marginLeft: 6 }}>({item.itemId})</span>
                <span style={{ fontWeight: 600, color: C.tp, marginLeft: 8 }}>× {item.quantity}</span>
              </div>
              <div style={{ textAlign: 'right', color: C.ts }}>
                <div>
                  {formatDateTimeFull(item.dateNeeded, item.pickupTime)} → {formatDateTimeFull(item.returnDate, item.returnTime)}
                </div>
                <span style={{ display: 'inline-block', marginTop: 4, fontSize: 11, backgroundColor: C.sage, padding: '2px 8px', borderRadius: 999 }}>
                  {item.fulfillment}{item.deliveryLocation ? `: ${item.deliveryLocation}` : ''}
                </span>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 10, fontSize: 13, color: C.ts }}>
            Fulfillment: <span style={{ fontWeight: 500, color: C.tp }}>{summarizeFulfillment(res.items)}</span>
          </div>
        </section>

        <div style={{ borderTop: `1px solid ${C.border}` }} />

        {/* Status timeline */}
        <section>
          <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.ts, marginBottom: 12 }}>
            Ticket Status
          </div>
          {res.status === 'Denied' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div><StatusBadge status="Denied" /></div>
              {res.denialReason && (
                <div style={{ fontSize: 13, color: '#A33B2A', backgroundColor: '#F8E7E3', padding: '8px 12px', borderRadius: 8 }}>
                  <strong>Denial reason:</strong> {res.denialReason}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
              {timeline.map((s, i) => {
                const done = i <= currentIdx;
                const active = i === currentIdx;
                return (
                  <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < timeline.length - 1 ? 1 : 'none' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <div style={{ width: 24, height: 24, borderRadius: '50%', backgroundColor: done ? C.pine : C.surface, border: `2px solid ${done ? C.pine : C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: done ? '#fff' : C.td, fontSize: 11, fontWeight: 700 }}>
                        {done && i < currentIdx ? '✓' : i + 1}
                      </div>
                      <span style={{ fontSize: 11, color: active ? C.pine : C.ts, fontWeight: active ? 600 : 400, whiteSpace: 'nowrap' }}>{s}</span>
                    </div>
                    {i < timeline.length - 1 && (
                      <div style={{ flex: 1, height: 2, backgroundColor: i < currentIdx ? C.pine : C.border, margin: '0 4px', marginBottom: 16 }} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* User notes */}
        {(res.notes || editMode) && (
          <>
            <div style={{ borderTop: `1px solid ${C.border}` }} />
            <section>
              <Field label="Reservation notes">
                {editMode ? (
                  <Textarea
                    value={staffNotes}
                    onChange={setStaffNotes}
                    placeholder="Additional reservation notes…"
                  />
                ) : (
                  <p style={{ fontSize: 14, color: C.tp, margin: 0, lineHeight: 1.5 }}>{res.notes}</p>
                )}
              </Field>
            </section>
          </>
        )}

        {/* Staff condition notes */}
        <div style={{ borderTop: `1px solid ${C.border}` }} />
        <section>
          <Field label="Condition & cleaning notes (OAP staff)">
            {editMode ? (
              <Textarea
                value={conditionNotes}
                onChange={setConditionNotes}
                placeholder="Note any damage, cleaning required, or wear on return…"
              />
            ) : (
              <p style={{ fontSize: 14, color: conditionNotes ? C.tp : C.td, margin: 0, fontStyle: conditionNotes ? 'normal' : 'italic' }}>
                {conditionNotes || 'No condition notes yet.'}
              </p>
            )}
          </Field>
        </section>

        {/* Edit History Log */}
        <div style={{ borderTop: `1px solid ${C.border}` }} />
        <section>
          <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.ts, marginBottom: 8 }}>
            Edit History Log
          </div>
          {res.editHistory && res.editHistory.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, backgroundColor: C.sand, padding: 12, borderRadius: 8 }}>
              {res.editHistory.map((h, i) => (
                <div key={i} style={{ fontSize: 12, color: C.ts, display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    <strong style={{ color: C.tp }}>{h.action}</strong> — by {h.staffName} ({h.staffId})
                  </span>
                  <span style={{ color: C.td, whiteSpace: 'nowrap' }}>{h.timestamp}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: C.td }}>No history entries recorded.</div>
          )}
        </section>
      </div>
    </Modal>
  );
}

// ── Check-in modal ─────────────────────────────────────────────────────────────
function CheckInModal({
  res,
  busy,
  onClose,
  onConfirm,
}: {
  res: Reservation;
  busy: boolean;
  onClose: () => void;
  onConfirm: (condition: GearCondition, needsCleaning: boolean, notes: string) => void;
}) {
  const [condition, setCondition] = useState<GearCondition | ''>('');
  const [needsCleaning, setNeedsCleaning] = useState(false);
  const [notes, setNotes] = useState('');
  const options: GearCondition[] = ['Good', 'Minor wear', 'Damaged'];

  return (
    <Modal
      title={`Check In Reservation #${res.id}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Btn
            variant="primary"
            onClick={() => { if (condition && !busy) onConfirm(condition, needsCleaning, notes); }}
            disabled={!condition || busy}
          >
            {busy ? 'Checking in…' : 'Confirm check in'}
          </Btn>
          <Btn variant="ghost" onClick={onClose} disabled={busy}>Cancel</Btn>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <AlertBanner
          variant="info"
          title="Inspect returned equipment"
          body={`Returning: ${res.items.map(i => `${i.itemName} ×${i.quantity}`).join(', ')}. Items marked Damaged or Needs Cleaning remain decremented from available stock until cleared by OAP staff.`}
        />
        <div>
          <div style={{ fontSize: 13, fontWeight: 500, color: C.tp, marginBottom: 10 }}>Item condition *</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {options.map(opt => (
              <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14, color: C.tp }}>
                <input
                  type="radio"
                  name="condition"
                  value={opt}
                  checked={condition === opt}
                  onChange={() => setCondition(opt)}
                  style={{ accentColor: C.pine, width: 16, height: 16 }}
                />
                {opt}
                {opt === 'Damaged' && (
                  <span style={{ fontSize: 12, color: '#A33B2A' }}>(Holds units from inventory for repair)</span>
                )}
              </label>
            ))}
          </div>
        </div>

        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14, color: C.tp, fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={needsCleaning}
              onChange={e => setNeedsCleaning(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: C.pine, cursor: 'pointer' }}
            />
            Needs cleaning / sanitization before returning to available stock
          </label>
        </div>

        <Field label="Condition / inspection notes">
          <Textarea value={notes} onChange={setNotes} placeholder="Describe any damage, missing parts, cleaning needed, or notable wear…" />
        </Field>
      </div>
    </Modal>
  );
}

// ── Rental User Analytics (Active Users + Unique Renters by Time Range) ──────
type RangePreset = '7d' | '30d' | 'semester' | 'all' | 'custom';

function computePresetRange(preset: RangePreset): { start: string | null; end: string | null } {
  const today = todayISO();
  if (preset === '7d') return { start: addDays(today, -6), end: today };
  if (preset === '30d') return { start: addDays(today, -29), end: today };
  if (preset === 'semester') return { start: addDays(today, -120), end: today };
  return { start: null, end: null };
}

function RentalUserAnalyticsPanel({ reservations }: { reservations: Reservation[] }) {
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [customStart, setCustomStart] = useState(() => addDays(todayISO(), -29));
  const [customEnd, setCustomEnd] = useState(() => todayISO());
  const [showActiveInfo, setShowActiveInfo] = useState(false);
  const [showRenterList, setShowRenterList] = useState(false);
  const [loading, setLoading] = useState(false);

  const effectiveRange = useMemo(() => {
    if (preset === 'custom') {
      return {
        start: customStart || null,
        end: customEnd || null,
      };
    }
    return computePresetRange(preset);
  }, [preset, customStart, customEnd]);

  const invalidCustomRange =
    preset === 'custom' &&
    Boolean(effectiveRange.start && effectiveRange.end && effectiveRange.start > effectiveRange.end);

  const [analytics, setAnalytics] = useState<RentalUserAnalytics>(() =>
    computeRentalUserAnalyticsFromReservations(reservations, effectiveRange.start, effectiveRange.end)
  );

  useEffect(() => {
    if (invalidCustomRange) return;
    let active = true;
    setLoading(true);
    fetchRentalUserAnalytics(effectiveRange.start, effectiveRange.end, reservations)
      .then(data => {
        if (active) setAnalytics(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [effectiveRange.start, effectiveRange.end, invalidCustomRange, reservations]);

  const presetOptions: { key: RangePreset; label: string }[] = [
    { key: '7d', label: 'Last 7 Days' },
    { key: '30d', label: 'Last 30 Days' },
    { key: 'semester', label: 'Semester (120d)' },
    { key: 'all', label: 'All Time' },
    { key: 'custom', label: 'Custom Range' },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16, marginBottom: 24 }}>
      {/* Active Users card with explanation & tooltip */}
      <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.ts }}>
            Active Users
          </div>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setShowActiveInfo(v => !v)}
              aria-label="What does Active Users mean?"
              title="Active Users = renters with an open reservation right now (Pending, Approved, or Checked Out), plus total registered accounts that are not deactivated."
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                border: `1px solid ${C.border}`,
                backgroundColor: showActiveInfo ? C.pine : C.sand,
                color: showActiveInfo ? '#fff' : C.ts,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'inherit',
              }}
            >
              ?
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: 30, fontWeight: 700, color: C.pine, lineHeight: 1 }}>
              {analytics.activeRentersNow}
            </span>
            <span style={{ fontSize: 13, color: C.ts, marginLeft: 6 }}>
              with open rentals
            </span>
          </div>
          <div style={{ fontSize: 13, color: C.ts, borderLeft: `1px solid ${C.border}`, paddingLeft: 14 }}>
            <strong style={{ color: C.tp }}>{analytics.activeAccountsCount}</strong> active accounts
          </div>
        </div>

        <p style={{ fontSize: 12.5, color: C.ts, margin: 0, lineHeight: 1.45 }}>
          <strong>Active Users</strong> counts renters who currently have a Pending, Approved, or Checked Out reservation, alongside all registered Berea renter accounts enabled to borrow gear.
        </p>

        {showActiveInfo && (
          <div style={{ fontSize: 12, color: C.tp, backgroundColor: '#EEF3F8', border: '1px solid #C0D2E4', borderRadius: 8, padding: '8px 10px', lineHeight: 1.45 }}>
            <div>• <strong>Open rentals ({analytics.activeRentersNow}):</strong> Distinct users with gear currently reserved or checked out.</div>
            <div style={{ marginTop: 3 }}>• <strong>Active accounts ({analytics.activeAccountsCount}):</strong> Registered renters in the database whose account is active (not deactivated).</div>
          </div>
        )}
      </Card>

      {/* Unique Renters by Time Range card */}
      <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: C.ts }}>
            Unique Renters by Time Range
          </div>
          {loading && <span style={{ fontSize: 11, color: C.td }}>Updating…</span>}
        </div>

        {/* Preset pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {presetOptions.map(opt => {
            const active = preset === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPreset(opt.key)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 999,
                  border: `1px solid ${active ? C.pine : C.border}`,
                  backgroundColor: active ? C.pine : C.surface,
                  color: active ? '#fff' : C.ts,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {preset === 'custom' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="From date">
              <DateInput value={customStart} onChange={setCustomStart} min="2020-01-01" />
            </Field>
            <Field label="To date" error={invalidCustomRange ? 'End date must be on or after start date' : undefined}>
              <DateInput value={customEnd} onChange={setCustomEnd} min={customStart || '2020-01-01'} />
            </Field>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: 30, fontWeight: 700, color: C.tp, lineHeight: 1 }}>
              {invalidCustomRange ? '—' : analytics.uniqueRentersInRange}
            </span>
            <span style={{ fontSize: 13, color: C.ts, marginLeft: 8 }}>
              unique user{analytics.uniqueRentersInRange !== 1 ? 's' : ''} rented
              {!invalidCustomRange && (
                <> ({analytics.totalReservationsInRange} reservation{analytics.totalReservationsInRange !== 1 ? 's' : ''})</>
              )}
            </span>
          </div>

          {!invalidCustomRange && analytics.renters.length > 0 && (
            <Btn variant="ghost" size="sm" onClick={() => setShowRenterList(v => !v)}>
              {showRenterList ? 'Hide list' : `View renters (${analytics.renters.length})`}
            </Btn>
          )}
        </div>

        {!invalidCustomRange && (
          <div style={{ fontSize: 12, color: C.ts, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>Students: <strong style={{ color: C.tp }}>{analytics.byRole.student}</strong></span>
            <span>Faculty: <strong style={{ color: C.tp }}>{analytics.byRole.faculty}</strong></span>
            <span>Staff: <strong style={{ color: C.tp }}>{analytics.byRole.staff}</strong></span>
            {effectiveRange.start && effectiveRange.end && (
              <span style={{ color: C.td, marginLeft: 'auto' }}>
                {effectiveRange.start} → {effectiveRange.end}
              </span>
            )}
          </div>
        )}

        {showRenterList && !invalidCustomRange && analytics.renters.length > 0 && (
          <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10, maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {analytics.renters.map(u => (
              <div key={u.bNumber} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.ts, gap: 8 }}>
                <span>
                  <strong style={{ color: C.tp }}>{u.name}</strong> ({u.bNumber} · {roleLabel(u.role)})
                </span>
                <span style={{ whiteSpace: 'nowrap' }}>
                  {u.reservationCount} rental{u.reservationCount !== 1 ? 's' : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── Status tabs ──────────────────────────────────────────────────────────────
type TabFilter = ReservationStatus | 'All';
const TABS: TabFilter[] = ['Pending', 'Approved', 'Checked Out', 'Returned', 'Denied', 'All'];

function StatusTabs({
  active,
  counts,
  onChange,
}: {
  active: TabFilter;
  counts: Record<string, number>;
  onChange: (t: TabFilter) => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {TABS.map(tab => {
        const count = tab === 'All' ? counts.__all : counts[tab] ?? 0;
        const sel = active === tab;
        return (
          <button
            key={tab}
            onClick={() => onChange(tab)}
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              border: `1px solid ${sel ? C.pine : C.border}`,
              backgroundColor: sel ? C.pine : C.surface,
              color: sel ? '#fff' : C.ts,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              fontFamily: 'inherit',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              transition: 'all 0.15s',
            }}
          >
            {tab}
            {count > 0 && (
              <span style={{
                backgroundColor: sel ? 'rgba(255,255,255,0.25)' : C.sage,
                color: sel ? '#fff' : C.ts,
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 999,
                padding: '1px 6px',
                minWidth: 20,
                textAlign: 'center',
              }}>
                {String(count).padStart(2, '0')}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ── Main dashboard ────────────────────────────────────────────────────────────
interface Props {
  staffUser: UserInfo;
  gearItems: GearItem[];
  setGearItems: (items: GearItem[]) => void;
  reservations: Reservation[];
  setReservations: (r: Reservation[]) => void;
  rentalHours: RentalHoursConfig;
  setRentalHours: (hours: RentalHoursConfig) => void;
  refreshRentalData: () => Promise<void>;
  showToast: (msg: string) => void;
}

export function StaffDashboard({
  staffUser,
  gearItems,
  setGearItems,
  reservations,
  setReservations,
  rentalHours,
  setRentalHours,
  refreshRentalData,
  showToast,
}: Props) {
  const [activeTab, setActiveTab] = useState<TabFilter>('Pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewRes, setViewRes] = useState<Reservation | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [checkInRes, setCheckInRes] = useState<Reservation | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [denyTarget, setDenyTarget] = useState<Reservation | null>(null);
  const [denying, setDenying] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showHoursModal, setShowHoursModal] = useState(false);
  const [emailModal, setEmailModal] = useState<{
    to: string;
    recipientName: string;
    subject: string;
    body: string;
    notice?: string | null;
  } | null>(null);

  const flaggedGear = gearItems.filter(g => g.maintenanceCount > 0 || g.needsCleaning || g.condition === 'Damaged');

  const openEmailForReservation = (res: Reservation) => {
    const draft = buildStudentContactEmailDraft(res, rentalHours.label);
    setEmailModal({
      to: draft.to,
      recipientName: res.user.name,
      subject: draft.subject,
      body: draft.text,
      notice: null,
    });
  };

  const handleMarkGearReady = async (gear: GearItem) => {
    try {
      await markGearReadyInDb(gear.id);
      setGearItems(
        gearItems.map(item =>
          item.id === gear.id
            ? {
                ...item,
                condition: 'Good',
                needsCleaning: false,
                availableQuantity: Math.min(item.totalQuantity, item.availableQuantity + item.maintenanceCount),
                maintenanceCount: 0,
              }
            : item
        )
      );
      refreshRentalData().catch(() => undefined);
      showToast(`${gear.name} marked cleaned/repaired and restored to available stock.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to update ${gear.name}.`);
    }
  };

  const handleSaveNotes = async (updated: Reservation) => {
    try {
      const result = await updateReservationNotes(
        updated.id,
        updated.notes,
        updated.conditionNotes
      );
      setReservations(
        reservations.map(r =>
          r.id === updated.id
            ? {
                ...r,
                staffId: result.staffId ?? staffUser.bNumber,
                notes: result.notes ?? updated.notes,
                conditionNotes: result.conditionNotes ?? updated.conditionNotes,
                editHistory: result.historyEntry
                  ? [...(r.editHistory || []), result.historyEntry]
                  : r.editHistory,
              }
            : r
        )
      );
      refreshRentalData().catch(() => undefined);
      showToast(`Reservation ${updated.id} saved.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to save reservation ${updated.id}.`);
    }
  };

  const handleStatusChange = async (resObj: Reservation, status: ReservationStatus) => {
    try {
      const result = await updateReservationStatus(resObj.id, status);

      setReservations(
        reservations.map(r =>
          r.id === resObj.id
            ? {
                ...r,
                status: result.status ?? status,
                staffId: result.staffId ?? staffUser.bNumber,
                checkoutDate: result.checkoutDate ?? r.checkoutDate,
                editHistory: result.historyEntry
                  ? [...(r.editHistory || []), result.historyEntry]
                  : r.editHistory,
              }
            : r
        )
      );
      refreshRentalData().catch(() => undefined);
      showToast(`Reservation ${resObj.id} marked as ${status}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to update status for ${resObj.id}.`);
    }
  };

  const handleConfirmDeny = async (reason: string, sendEmail: boolean) => {
    if (!denyTarget) return;
    setDenying(true);
    const target = denyTarget;
    try {
      const result = await updateReservationStatus(target.id, 'Denied', {
        denialReason: reason.trim(),
        sendEmail,
      });

      // Restore held inventory immediately when denying an open reservation
      if (target.status === 'Pending' || target.status === 'Approved' || target.status === 'Checked Out') {
        const qtyByItem: Record<string, number> = {};
        target.items.forEach(i => {
          qtyByItem[i.itemId] = (qtyByItem[i.itemId] ?? 0) + i.quantity;
        });
        setGearItems(
          gearItems.map(g =>
            qtyByItem[g.id]
              ? { ...g, availableQuantity: Math.min(g.totalQuantity, g.availableQuantity + qtyByItem[g.id]) }
              : g
          )
        );
      }

      setReservations(
        reservations.map(r =>
          r.id === target.id
            ? {
                ...r,
                status: 'Denied',
                staffId: result.staffId ?? staffUser.bNumber,
                denialReason: reason.trim() || r.denialReason,
                editHistory: result.historyEntry
                  ? [...(r.editHistory || []), result.historyEntry]
                  : r.editHistory,
              }
            : r
        )
      );
      setDenyTarget(null);
      refreshRentalData().catch(() => undefined);

      if (sendEmail) {
        if (result.emailResult?.sent) {
          showToast(`Reservation ${target.id} denied and notification emailed to ${target.user.email}.`);
        } else {
          // Open pre-filled Email Student modal so staff can send via mail client with 1 click
          const draft = buildDenialEmailDraft(target, reason, rentalHours.label);
          setEmailModal({
            to: draft.to,
            recipientName: target.user.name,
            subject: draft.subject,
            body: draft.text,
            notice:
              'Reservation has been denied. Server SMTP is not configured to auto-send — click "Open in Email Client" below to send the denial notice to the student.',
          });
          showToast(`Reservation ${target.id} denied. Ready to email ${target.user.email}.`);
        }
      } else {
        showToast(`Reservation ${target.id} denied and inventory restored.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to deny reservation ${target.id}.`);
    } finally {
      setDenying(false);
    }
  };

  const handleCheckIn = async (
    resObj: Reservation,
    condition: GearCondition,
    needsCleaning: boolean,
    notes: string
  ) => {
    if (checkingIn) return;
    setCheckingIn(true);
    try {
      const result = await checkInReservation(
        resObj.id,
        condition,
        needsCleaning,
        notes
      );

      const holdFromStock = condition === 'Damaged' || needsCleaning;
      const qtyByItem: Record<string, number> = {};
      resObj.items.forEach(i => {
        qtyByItem[i.itemId] = (qtyByItem[i.itemId] ?? 0) + i.quantity;
      });

      setGearItems(
        gearItems.map(g => {
          const returnedQty = qtyByItem[g.id];
          if (!returnedQty) return g;
          if (holdFromStock) {
            return {
              ...g,
              condition: condition === 'Damaged' ? 'Damaged' : g.condition,
              needsCleaning: g.needsCleaning || needsCleaning,
              maintenanceCount: Math.min(g.totalQuantity, g.maintenanceCount + returnedQty),
            };
          }
          return {
            ...g,
            availableQuantity: Math.min(g.totalQuantity, g.availableQuantity + returnedQty),
          };
        })
      );

      setReservations(
        reservations.map(r =>
          r.id === resObj.id
            ? {
                ...r,
                status: result.status ?? 'Returned',
                staffId: result.staffId ?? staffUser.bNumber,
                checkinDate: result.checkinDate,
                returnCondition: result.returnCondition,
                needsCleaning: result.needsCleaning,
                conditionNotes: result.conditionNotes,
                editHistory: result.historyEntry
                  ? [...(r.editHistory || []), result.historyEntry]
                  : r.editHistory,
              }
            : r
        )
      );
      setCheckInRes(null);
      refreshRentalData().catch(() => undefined);
      showToast(
        holdFromStock
          ? `Reservation ${resObj.id} checked in and held in OAP cleaning/repair queue.`
          : `Reservation ${resObj.id} checked in and returned to available stock.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to check in reservation ${resObj.id}.`);
    } finally {
      setCheckingIn(false);
    }
  };

  const handleManualReservationCreated = (created: Reservation) => {
    // Immediately decrement gearItems in UI
    const qtyByItem: Record<string, number> = {};
    created.items.forEach(i => {
      qtyByItem[i.itemId] = (qtyByItem[i.itemId] ?? 0) + i.quantity;
    });
    setGearItems(
      gearItems.map(g =>
        qtyByItem[g.id]
          ? { ...g, availableQuantity: Math.max(0, g.availableQuantity - qtyByItem[g.id]) }
          : g
      )
    );
    setReservations([created, ...reservations]);
    setActiveTab(created.status);
    setPage(1);
    refreshRentalData().catch(() => undefined);
  };

  // Counts for tabs
  const counts = reservations.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    acc.__all = (acc.__all ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Filtered rows
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return reservations.filter(r => {
      const matchTab = activeTab === 'All' || r.status === activeTab;
      const matchSearch = !search || (
        r.user.name.toLowerCase().includes(q) ||
        r.user.bNumber.toLowerCase().includes(q) ||
        r.user.email.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.items.some(i => i.itemName.toLowerCase().includes(q))
      );
      return matchTab && matchSearch;
    });
  }, [reservations, activeTab, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / RESERVATIONS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = filtered.slice(
    (safePage - 1) * RESERVATIONS_PAGE_SIZE,
    safePage * RESERVATIONS_PAGE_SIZE
  );

  const itemSummary = (items: Reservation['items']) => {
    if (!items.length) return '—';
    const first = `${items[0].itemName} (${items[0].quantity})`;
    if (items.length === 1) return first;
    if (items.length === 2) return `${first}, ${items[1].itemName} (${items[1].quantity})`;
    return `${first}, ${items[1].itemName} (${items[1].quantity}), +${items.length - 2} more`;
  };

  const openView = (r: Reservation, edit = false) => {
    setViewRes(r);
    setEditMode(edit);
  };

  const today = todayISO();

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: C.tp, margin: 0, letterSpacing: '-0.01em' }}>
            OAP Reservations — {OAP_SHORT_NAME}
          </h2>
          <p style={{ fontSize: 13, color: C.ts, margin: '4px 0 0' }}>
            Signed in as OAP Staff: <strong>{staffUser.fullName}</strong> · Base Camp hours: <strong>{rentalHours.label}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <SearchField
            value={search}
            onChange={v => { setSearch(v); setPage(1); }}
            placeholder="Search by name, B#, email, Item, Res ID…"
          />
          <Btn variant="secondary" onClick={() => setShowHoursModal(true)}>
            <ClockIcon /> Base Camp Hours
          </Btn>
          <Btn variant="primary" onClick={() => setShowManualModal(true)}>
            <PlusIcon size={15} /> Manual Reservation
          </Btn>
        </div>
      </div>

      {/* Rental User Analytics: Active Users + Unique Renters by Time Range */}
      <RentalUserAnalyticsPanel reservations={reservations} />

      {/* OAP Cleaning & Damage Maintenance Queue */}
      {flaggedGear.length > 0 && (
        <Card style={{ padding: 18, marginBottom: 24, backgroundColor: '#FBF3E0', borderColor: '#E5CFA0' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.tp, marginBottom: 8 }}>
            OAP Cleaning & Damage Hold Queue ({flaggedGear.length} item type{flaggedGear.length !== 1 ? 's' : ''})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {flaggedGear.map(g => (
              <div
                key={g.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: C.surface,
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: `1px solid ${C.border}`,
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: 13 }}>
                  <strong style={{ color: C.tp }}>{g.name}</strong> ({g.id}) —{' '}
                  <span style={{ color: '#A33B2A', fontWeight: 600 }}>
                    {g.maintenanceCount} unit{g.maintenanceCount !== 1 ? 's' : ''} held out of inventory
                  </span>{' '}
                  <span style={{ color: C.ts }}>
                    ({[g.condition === 'Damaged' ? 'Damaged / Needs Repair' : null, g.needsCleaning ? 'Needs Cleaning' : null].filter(Boolean).join(' · ') || 'Inspection Hold'})
                  </span>
                </div>
                <Btn variant="primary" size="sm" onClick={() => handleMarkGearReady(g)}>
                  Mark Cleaned & Restore to Stock
                </Btn>
              </div>
            ))}
          </div>
        </Card>
      )}

      <StatusTabs
        active={activeTab}
        counts={counts}
        onChange={t => { setActiveTab(t); setPage(1); }}
      />

      <Card style={{ marginTop: 20, overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <EmptyState message={`No ${activeTab === 'All' ? '' : activeTab.toLowerCase() + ' '}reservations`} sub={search ? 'Try adjusting your search' : 'Nothing here yet'} />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: C.tableHd }}>
                  {['Reservation #', 'User', 'Gear / Set(s)', 'Pickup / Delivery → Due', 'Fulfillment', 'Status', 'Actions'].map((h, i) => (
                    <th key={h} style={{ padding: '10px 16px', textAlign: i === 6 ? 'right' : 'left', fontSize: 12, fontWeight: 600, color: C.ts, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginatedRows.map(r => {
                  const firstItem = r.items[0];
                  const pickup = firstItem?.dateNeeded;
                  const pickupTime = firstItem?.pickupTime;
                  const due = firstItem?.returnDate;
                  const returnTime = firstItem?.returnTime;
                  const isOverdue = r.status === 'Checked Out' && due && due < today;

                  return (
                    <tr
                      key={r.id}
                      style={{ borderBottom: `1px solid ${C.border}`, transition: 'background 0.1s' }}
                      onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#FAFAF8')}
                      onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td style={{ padding: '14px 16px', fontSize: 13, fontWeight: 600, color: C.tp, whiteSpace: 'nowrap' }}>{r.id}</td>
                      <td style={{ padding: '14px 16px', minWidth: 150 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, color: C.tp }}>{r.user.name}</div>
                        <div style={{ fontSize: 12, color: C.td, marginTop: 1 }}>
                          {r.user.bNumber} · {roleLabel(r.user.userType)}
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px', fontSize: 13, color: C.ts, maxWidth: 200 }}>
                        <div style={{ lineHeight: 1.4 }}>{itemSummary(r.items)}</div>
                      </td>
                      <td style={{ padding: '14px 16px', fontSize: 12.5, color: C.ts, whiteSpace: 'nowrap' }}>
                        <div>{formatDateTimeShort(pickup, pickupTime)}</div>
                        <div style={{ color: C.td }}>→ {formatDateTimeShort(due, returnTime)}</div>
                        {isOverdue && (
                          <span style={{ fontSize: 11, color: '#A33B2A', fontWeight: 700 }}>OVERDUE</span>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px', fontSize: 12, color: C.ts }}>
                        {summarizeFulfillment(r.items)}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <StatusBadge status={r.status} />
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                          {r.status === 'Pending' && (
                            <>
                              <Btn variant="primary" size="sm" onClick={() => handleStatusChange(r, 'Approved')}>Approve</Btn>
                              <Btn variant="destructive" size="sm" onClick={() => setDenyTarget(r)}>Deny</Btn>
                            </>
                          )}
                          {r.status === 'Approved' && (
                            <Btn variant="primary" size="sm" onClick={() => handleStatusChange(r, 'Checked Out')}>Check Out</Btn>
                          )}
                          {r.status === 'Checked Out' && (
                            <Btn variant="primary" size="sm" onClick={() => setCheckInRes(r)}>Check In</Btn>
                          )}
                          <IconBtn onClick={() => openEmailForReservation(r)} title={`Email ${r.user.name}`}><MailIcon /></IconBtn>
                          <IconBtn onClick={() => openView(r, false)} title="View"><EyeIcon /></IconBtn>
                          <IconBtn onClick={() => openView(r, true)} title="Edit"><EditIcon /></IconBtn>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Pagination
        currentPage={safePage}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={RESERVATIONS_PAGE_SIZE}
        onPageChange={setPage}
        itemLabel="reservations"
      />

      {/* View/Edit modal */}
      {viewRes && (
        <ReservationModal
          res={viewRes}
          onClose={() => setViewRes(null)}
          onSave={handleSaveNotes}
          onOpenEmail={r => {
            setViewRes(null);
            openEmailForReservation(r);
          }}
          editMode={editMode}
        />
      )}

      {/* Deny confirmation modal */}
      {denyTarget && (
        <DenyReservationModal
          res={denyTarget}
          busy={denying}
          onClose={() => setDenyTarget(null)}
          onConfirm={handleConfirmDeny}
        />
      )}

      {/* Check-in modal */}
      {checkInRes && (
        <CheckInModal
          res={checkInRes}
          busy={checkingIn}
          onClose={() => setCheckInRes(null)}
          onConfirm={(condition, needsCleaning, notes) =>
            handleCheckIn(checkInRes, condition, needsCleaning, notes)
          }
        />
      )}

      {/* Email Student modal */}
      {emailModal && (
        <EmailStudentModal
          initialTo={emailModal.to}
          recipientName={emailModal.recipientName}
          initialSubject={emailModal.subject}
          initialBody={emailModal.body}
          notice={emailModal.notice}
          onClose={() => setEmailModal(null)}
          showToast={showToast}
        />
      )}

      {/* Manual Reservation modal */}
      {showManualModal && (
        <ManualReservationModal
          gearItems={gearItems}
          existingReservations={reservations}
          rentalHours={rentalHours}
          onClose={() => setShowManualModal(false)}
          onCreated={handleManualReservationCreated}
          showToast={showToast}
        />
      )}

      {/* Base Camp Hours modal */}
      {showHoursModal && (
        <BaseCampHoursModal
          currentHours={rentalHours}
          onClose={() => setShowHoursModal(false)}
          onSaved={setRentalHours}
          showToast={showToast}
        />
      )}
    </div>
  );
}
