'use client';

import { useState, useMemo } from 'react';
import type { UserInfo, CartItem, Reservation, GearItem, RentalHoursConfig } from './types';
import { roleLabel } from './types';
import {
  addDays,
  todayISO,
  getNextReservationId,
  createReservation,
  cancelMyReservation,
  formatDateTimeShort,
  formatDateTimeFull,
  buildMailtoHref,
  buildReceiptEmailDraft,
  isDateAllowedForHours,
  isTimeAllowedForHours,
  getDayNameFromDateStr,
  nextAllowedDate,
  prevAllowedDate,
  OAP_CONTACT_EMAIL,
} from './api';
import { GearIllustration } from '@/components/rentals/illustrations';
import {
  C, Btn, Field, TextInput, SelectInput, DateInput, TimeInput, Textarea, SearchField,
  Stepper, AlertBanner, Card, StatusBadge, EmptyState, Pagination, TrashIcon, MailIcon, PlusIcon,
} from '@/components/rentals/ui';

const CATALOG_PAGE_SIZE = 12;

// ── Props ────────────────────────────────────────────────────────────────────
interface UserFlowProps {
  gearItems: GearItem[];
  setGearItems: (items: GearItem[]) => void;
  userScreen: number;
  setUserScreen: (n: number) => void;
  userInfo: UserInfo;
  setUserInfo: (u: UserInfo) => void;
  cart: CartItem[];
  setCart: (c: CartItem[]) => void;
  reservations: Reservation[];
  setReservations: (r: Reservation[]) => void;
  nextResNum: number;
  setNextResNum: (n: number) => void;
  rentalHours: RentalHoursConfig;
  refreshRentalData: () => Promise<void>;
  showToast: (msg: string) => void;
}

function isStaffOrFacultyRole(role: UserInfo['userType']): boolean {
  return role === 'staff' || role === 'faculty' || role === 'oap';
}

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

// ── Item card ────────────────────────────────────────────────────────────────
function ItemCard({
  item,
  inCartQty,
  userInfo,
  onReserve,
}: {
  item: GearItem;
  inCartQty: number;
  userInfo: UserInfo;
  onReserve: (item: GearItem) => void;
}) {
  const netAvailable = Math.max(0, item.availableQuantity - inCartQty);
  const canAccessFacultyGear = isStaffOrFacultyRole(userInfo.userType);
  const lockedForStudent = item.facultyOnly && !canAccessFacultyGear;
  const canDeliver = isStaffOrFacultyRole(userInfo.userType);

  return (
    <Card style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <GearIllustration type={item.illustrationType} />
      <div style={{ padding: '14px 16px 16px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, margin: 0, color: C.tp }}>{item.name}</h3>
          <span style={{ fontSize: 11, backgroundColor: C.sage, color: C.ts, padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0 }}>
            {item.category}
          </span>
        </div>

        <p style={{ fontSize: 12, color: C.ts, margin: 0, lineHeight: 1.4 }}>{item.description}</p>

        {item.isSet && item.setItems && item.setItems.length > 0 && (
          <div style={{ fontSize: 11, color: C.pine, backgroundColor: '#E8F0E8', padding: '4px 8px', borderRadius: 6 }}>
            <strong>Set includes:</strong> {item.setItems.join(' · ')}
          </div>
        )}

        <div style={{ fontSize: 13, fontWeight: 500, color: netAvailable > 0 ? C.moss : '#A33B2A', margin: '2px 0 0' }}>
          {netAvailable} of {item.totalQuantity} available
          {inCartQty > 0 && <span style={{ color: C.pine, fontSize: 12 }}> ({inCartQty} selected)</span>}
          {item.maintenanceCount > 0 && (
            <span style={{ color: '#B98A2E', fontSize: 11, display: 'block' }}>
              {item.maintenanceCount} unit{item.maintenanceCount !== 1 ? 's' : ''} in OAP cleaning/repair
            </span>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
          {item.facultyOnly && (
            <span style={{ fontSize: 11, backgroundColor: '#FBF3E0', color: '#B98A2E', padding: '2px 8px', borderRadius: 999, fontWeight: 600 }}>
              Faculty / Staff Only
            </span>
          )}
          {item.isHighRisk && (
            <span style={{ fontSize: 11, backgroundColor: '#F8E7E3', color: '#A33B2A', padding: '2px 8px', borderRadius: 999, fontWeight: 500 }}>
              High-Risk Gear
            </span>
          )}
          {canDeliver && (
            <span style={{ fontSize: 11, backgroundColor: '#E4EEF5', color: '#2D5C7A', padding: '2px 8px', borderRadius: 999 }}>
              Staff Delivery Eligible
            </span>
          )}
        </div>

        <div style={{ marginTop: 'auto', paddingTop: 10 }}>
          <Btn
            variant="primary"
            size="sm"
            onClick={() => onReserve(item)}
            disabled={netAvailable === 0 || lockedForStudent}
          >
            {lockedForStudent
              ? 'Faculty / Staff Only'
              : netAvailable === 0
              ? 'Unavailable'
              : 'Reserve'}
          </Btn>
        </div>
      </div>
    </Card>
  );
}

// ── My Reservations View ──────────────────────────────────────────────────────
function MyReservationsView({
  userInfo,
  reservations,
  cancellingId,
  onCancelReservation,
  onBackToCatalog,
}: {
  userInfo: UserInfo;
  reservations: Reservation[];
  cancellingId: string | null;
  onCancelReservation: (id: string) => void;
  onBackToCatalog: () => void;
}) {
  const myReservations = reservations.filter(
    r => r.user.bNumber.toUpperCase() === userInfo.bNumber.toUpperCase()
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: C.tp, margin: 0 }}>My Reservations</h2>
          <p style={{ fontSize: 13, color: C.ts, margin: '4px 0 0' }}>
            Showing reservations for {userInfo.fullName} ({userInfo.bNumber})
          </p>
        </div>
        <Btn variant="secondary" onClick={onBackToCatalog}>Back to Catalog</Btn>
      </div>

      {myReservations.length === 0 ? (
        <Card>
          <EmptyState
            message="You have no reservations yet"
            sub="Browse the equipment catalog to submit your first gear reservation."
          />
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {myReservations.map(r => (
            <Card key={r.id} style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                    <span style={{ fontSize: 16, fontWeight: 700, color: C.tp }}>Reservation #{r.id}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <div style={{ fontSize: 13, color: C.ts }}>
                    Submitted {r.submittedAt} · {summarizeFulfillment(r.items)}
                  </div>
                </div>
                {r.status === 'Pending' && (
                  <Btn
                    variant="destructive"
                    size="sm"
                    onClick={() => onCancelReservation(r.id)}
                    disabled={cancellingId === r.id}
                  >
                    {cancellingId === r.id ? 'Cancelling…' : 'Cancel Pending Request'}
                  </Btn>
                )}
              </div>

              {r.status === 'Denied' && r.denialReason && (
                <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, backgroundColor: '#F8E7E3', color: '#A33B2A', fontSize: 13 }}>
                  <strong>OAP Staff Note:</strong> {r.denialReason}
                </div>
              )}

              <div style={{ marginTop: 14, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
                {r.items.map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 13, padding: '4px 0', color: C.tp }}>
                    <span>
                      <strong>{item.itemName}</strong> × {item.quantity}
                    </span>
                    <span style={{ color: C.ts }}>
                      {item.fulfillment === 'Delivery' ? 'Delivery' : 'Pickup'}: {formatDateTimeShort(item.dateNeeded, item.pickupTime)} → Due: {formatDateTimeShort(item.returnDate, item.returnTime)} ({item.fulfillment})
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Screen 2: Item Catalog ─────────────────────────────────────────────────
function Screen2({
  gearItems,
  cart,
  userInfo,
  rentalHours,
  myReservationCount,
  onOpenMyReservations,
  onReserveItem,
  onGoToCart,
}: {
  gearItems: GearItem[];
  cart: CartItem[];
  userInfo: UserInfo;
  rentalHours: RentalHoursConfig;
  myReservationCount: number;
  onOpenMyReservations: () => void;
  onReserveItem: (item: GearItem) => void;
  onGoToCart: () => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [page, setPage] = useState(1);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(gearItems.map(i => i.category)));
    return ['All', ...unique];
  }, [gearItems]);

  const inCartByItem = useMemo(() => {
    return cart.reduce((acc, c) => {
      acc[c.itemId] = (acc[c.itemId] ?? 0) + c.quantity;
      return acc;
    }, {} as Record<string, number>);
  }, [cart]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return gearItems.filter(item => {
      const matchCat = category === 'All' || item.category === category;
      const matchSearch =
        !search ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [gearItems, category, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / CATALOG_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = filtered.slice(
    (safePage - 1) * CATALOG_PAGE_SIZE,
    safePage * CATALOG_PAGE_SIZE
  );

  const handleSearchChange = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    setPage(1);
  };

  return (
    <div>
      <Stepper step={2} />
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: C.tp, margin: 0, letterSpacing: '-0.01em' }}>
              Browse equipment.
            </h2>
            <p style={{ fontSize: 13, color: C.ts, margin: '4px 0 0' }}>
              {isStaffOrFacultyRole(userInfo.userType)
                ? 'As Staff/Faculty, Campus Delivery and Faculty-Only items are unlocked.'
                : 'Student reservations are picked up at Base Camp.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {cart.length > 0 && (
              <Btn variant="primary" size="sm" onClick={onGoToCart}>
                Your Reservation ({cart.reduce((s, i) => s + i.quantity, 0)}) →
              </Btn>
            )}
            <Btn variant="secondary" size="sm" onClick={onOpenMyReservations}>
              My Reservations ({myReservationCount})
            </Btn>
          </div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <AlertBanner
            variant="info"
            title="Default Rental Period: 2 Weeks (14 Days Max) · Base Camp Pickup Hours Enforced"
            body={`Return dates automatically default to 2 weeks from your pickup date (you can return earlier if needed). Base Camp pickup & return hours: ${rentalHours.label}.`}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <SearchField value={search} onChange={handleSearchChange} placeholder="Search gear, sets, or description…" />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => handleCategoryChange(cat)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 999,
                  border: `1px solid ${category === cat ? C.pine : C.border}`,
                  backgroundColor: category === cat ? C.pine : C.surface,
                  color: category === cat ? '#fff' : C.ts,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 0.15s',
                }}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 24px', color: C.ts }}>
          <div style={{ fontSize: 28, marginBottom: 12, opacity: 0.3 }}>⊘</div>
          <div style={{ fontSize: 15, fontWeight: 500 }}>No items found</div>
          <div style={{ fontSize: 13, color: C.td, marginTop: 4 }}>Try adjusting your search or category filter</div>
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 20 }}>
            {paginatedItems.map(item => (
              <ItemCard
                key={item.id}
                item={item}
                inCartQty={inCartByItem[item.id] ?? 0}
                userInfo={userInfo}
                onReserve={onReserveItem}
              />
            ))}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={CATALOG_PAGE_SIZE}
            onPageChange={p => {
              setPage(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            itemLabel="gear items"
          />
        </>
      )}

      {/* Floating reservation pill */}
      {cart.length > 0 && (
        <button
          className="slide-up"
          onClick={onGoToCart}
          style={{
            position: 'fixed', bottom: 32, right: 32,
            backgroundColor: C.pine, color: '#fff',
            border: 'none', borderRadius: 999, padding: '12px 22px',
            fontSize: 14, fontWeight: 600, cursor: 'pointer',
            fontFamily: 'inherit',
            boxShadow: '0 4px 16px rgba(47,93,63,0.35)',
            display: 'flex', alignItems: 'center', gap: 8,
            zIndex: 40, transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.backgroundColor = C.pineHov)}
          onMouseLeave={e => (e.currentTarget.style.backgroundColor = C.pine)}
        >
          <span style={{ backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>
            {cart.reduce((s, i) => s + i.quantity, 0)}
          </span>
          View Reservation & Submit ({cart.length} item{cart.length !== 1 ? 's' : ''}) →
        </button>
      )}
    </div>
  );
}

// ── Screen 3: Configure & Add Item to Reservation ─────────────────────────────
function Screen3({
  gearItems,
  cart,
  setCart,
  userInfo,
  rentalHours,
  preselectedItem,
  onBack,
  onItemAdded,
  showToast,
}: {
  gearItems: GearItem[];
  cart: CartItem[];
  setCart: (c: CartItem[]) => void;
  userInfo: UserInfo;
  rentalHours: RentalHoursConfig;
  preselectedItem: GearItem | null;
  onBack: () => void;
  onItemAdded: () => void;
  showToast: (m: string) => void;
}) {
  const defaultPickup = nextAllowedDate(todayISO(), rentalHours);
  const [selectedItemId, setSelectedItemId] = useState(preselectedItem?.id ?? '');
  const [quantity, setQuantity] = useState('1');
  const [dateNeeded, setDateNeeded] = useState(defaultPickup);
  const [pickupTime, setPickupTime] = useState(rentalHours.openTime);
  const [returnDate, setReturnDate] = useState(
    prevAllowedDate(addDays(defaultPickup, 14), defaultPickup, rentalHours)
  );
  const [returnTime, setReturnTime] = useState(rentalHours.closeTime);
  const [delivery, setDelivery] = useState(false);
  const [location, setLocation] = useState('');
  const [ackHighRisk, setAckHighRisk] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const staffOrFaculty = isStaffOrFacultyRole(userInfo.userType);

  const selectableItems = useMemo(() => {
    return gearItems.filter(i => !i.facultyOnly || staffOrFaculty);
  }, [gearItems, staffOrFaculty]);

  const inCartQtyForSelected = useMemo(() => {
    return cart
      .filter(c => c.itemId === selectedItemId)
      .reduce((sum, c) => sum + c.quantity, 0);
  }, [cart, selectedItemId]);

  const selectedItem = gearItems.find(i => i.id === selectedItemId) ?? null;
  const netAvailable = selectedItem
    ? Math.max(0, selectedItem.availableQuantity - inCartQtyForSelected)
    : 0;
  const selectedQtyNum = Math.min(Math.max(1, parseInt(quantity, 10) || 1), Math.max(1, netAvailable));
  const remainingAfterSelection = selectedItem ? Math.max(0, netAvailable - selectedQtyNum) : 0;
  const maxQty = Math.min(netAvailable, 10);
  const maxReturnDate = dateNeeded ? addDays(dateNeeded, 14) : undefined;

  const handlePickupDateChange = (newPickup: string) => {
    setDateNeeded(newPickup);
    if (newPickup) {
      // Automatically default to 2 weeks (+14 days), landing on a valid open day
      setReturnDate(prevAllowedDate(addDays(newPickup, 14), newPickup, rentalHours));
    }
  };

  const validate = () => {
    const e: Record<string, string> = {};
    const parsedQty = parseInt(quantity, 10);
    if (!selectedItemId) e.item = 'Please select an item';
    if (selectedItem && netAvailable <= 0) {
      e.item = 'All available units of this item are already in your reservation';
    } else if (selectedItem && (!Number.isInteger(parsedQty) || parsedQty <= 0 || parsedQty > netAvailable)) {
      e.item = `Select a quantity between 1 and ${netAvailable}`;
    }
    if (!dateNeeded) {
      e.dateNeeded = 'Please select a pickup/start date';
    } else if (!isDateAllowedForHours(dateNeeded, rentalHours)) {
      const dayName = getDayNameFromDateStr(dateNeeded);
      e.dateNeeded = `${dayName || 'This day'} is closed — Base Camp hours: ${rentalHours.label}`;
    }
    if (!pickupTime) {
      e.pickupTime = `Please select a ${delivery ? 'delivery' : 'pickup'} time`;
    } else if (!isTimeAllowedForHours(pickupTime, rentalHours)) {
      e.pickupTime = `Time must be within Base Camp hours (${rentalHours.label})`;
    }
    if (!returnDate) {
      e.returnDate = 'Please select a return date';
    } else if (dateNeeded && returnDate < dateNeeded) {
      e.returnDate = 'Return date cannot be before pickup date';
    } else if (maxReturnDate && returnDate > maxReturnDate) {
      e.returnDate = 'Maximum rental period is 2 weeks (14 days)';
    } else if (!isDateAllowedForHours(returnDate, rentalHours)) {
      const dayName = getDayNameFromDateStr(returnDate);
      e.returnDate = `${dayName || 'This day'} is closed — Base Camp hours: ${rentalHours.label}`;
    }
    if (!returnTime) {
      e.returnTime = 'Please select a return time';
    } else if (!isTimeAllowedForHours(returnTime, rentalHours)) {
      e.returnTime = `Time must be within Base Camp hours (${rentalHours.label})`;
    } else if (dateNeeded && returnDate === dateNeeded && pickupTime && returnTime <= pickupTime) {
      e.returnTime = 'For same-day returns, return time must be after pickup time';
    }
    if (delivery && !staffOrFaculty) {
      e.location = 'Delivery is available for Staff and Faculty only';
    }
    if (delivery && !location.trim()) {
      e.location = 'Campus building and room number are required for delivery';
    }
    if (selectedItem?.isHighRisk && !ackHighRisk) {
      e.highRisk = 'Please acknowledge safety guidelines for high-risk gear';
    }
    return e;
  };

  const handleAddToReservation = () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    const item = gearItems.find(i => i.id === selectedItemId)!;
    const qtyNum = parseInt(quantity, 10);
    const fulfillment = delivery && staffOrFaculty ? 'Delivery' : 'Pickup';
    const deliveryLoc = fulfillment === 'Delivery' ? location.trim() : undefined;

    // Merge if identical item + dates + times + fulfillment already exists in reservation
    const existingIdx = cart.findIndex(
      c =>
        c.itemId === selectedItemId &&
        c.dateNeeded === dateNeeded &&
        c.pickupTime === pickupTime &&
        c.returnDate === returnDate &&
        c.returnTime === returnTime &&
        c.fulfillment === fulfillment &&
        c.deliveryLocation === deliveryLoc
    );

    if (existingIdx >= 0) {
      const updated = [...cart];
      updated[existingIdx] = {
        ...updated[existingIdx],
        quantity: updated[existingIdx].quantity + qtyNum,
      };
      setCart(updated);
    } else {
      const newItem: CartItem = {
        cartId: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: selectedItemId,
        itemName: item.name,
        isSet: item.isSet,
        quantity: qtyNum,
        dateNeeded,
        pickupTime,
        returnDate,
        returnTime,
        fulfillment,
        deliveryLocation: deliveryLoc,
      };
      setCart([...cart, newItem]);
    }

    showToast(`${item.name} (×${qtyNum}) added to your reservation.`);
    onItemAdded();
  };

  const qtyOptions = Array.from({ length: Math.max(1, maxQty) }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }));

  return (
    <div>
      <Stepper step={2} />
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <Card style={{ padding: 32 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: C.tp, margin: '0 0 8px', letterSpacing: '-0.01em' }}>
            Add an item to your reservation
          </h2>
          <p style={{ fontSize: 13, color: C.ts, margin: '0 0 20px' }}>
            Choose quantity and dates/times below. After adding this item, you can add another item or submit your reservation.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Field label="Select item" error={errors.item}>
              <SelectInput
                value={selectedItemId}
                onChange={v => {
                  setSelectedItemId(v);
                  setQuantity('1');
                  setAckHighRisk(false);
                  setErrors({});
                }}
                placeholder="Choose equipment or set…"
                options={selectableItems.map(i => {
                  const inCart = cart.filter(c => c.itemId === i.id).reduce((s, c) => s + c.quantity, 0);
                  const rem = Math.max(0, i.availableQuantity - inCart);
                  return {
                    label: `${i.name}${i.facultyOnly ? ' [Faculty/Staff]' : ''} (${rem} available)`,
                    value: i.id,
                  };
                })}
              />
            </Field>

            {selectedItem && ((selectedItem.isSet && selectedItem.setItems && selectedItem.setItems.length > 0) || selectedItem.expirationDate) && (
              <div style={{ fontSize: 12, color: C.ts, backgroundColor: C.sand, padding: '10px 12px', borderRadius: 8 }}>
                {selectedItem.isSet && selectedItem.setItems && selectedItem.setItems.length > 0 && (
                  <div><strong>Included in Set:</strong> {selectedItem.setItems.join(', ')}</div>
                )}
                {selectedItem.expirationDate && (
                  <div style={{ marginTop: selectedItem.isSet ? 4 : 0 }}><strong>Safety Cert Expiration:</strong> {selectedItem.expirationDate}</div>
                )}
              </div>
            )}

            <Field
              label="Select quantity"
              helper={
                selectedItem
                  ? netAvailable > 0
                    ? `${netAvailable} of ${selectedItem.totalQuantity} currently available — ${remainingAfterSelection} left in stock after selecting ${selectedQtyNum}`
                    : `0 of ${selectedItem.totalQuantity} remaining (${inCartQtyForSelected} already in your reservation)`
                  : undefined
              }
            >
              <SelectInput value={quantity} onChange={setQuantity} options={qtyOptions} />
            </Field>

            {/* Prominent 2-week default & pickup hours callout */}
            <div style={{ backgroundColor: '#EEF3F8', border: '1px solid #C0D2E4', borderRadius: 8, padding: '10px 14px', fontSize: 12.5, color: C.tp, lineHeight: 1.45 }}>
              <strong>2-Week (14-Day) Default Rental:</strong> Return date is automatically set to 2 weeks from pickup (can be shortened).<br />
              <span style={{ color: C.ts }}><strong>Base Camp Pickup & Return Hours:</strong> {rentalHours.label}</span>
            </div>

            {/* Pickup / Delivery Date & Time */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field
                label={delivery ? 'Delivery date *' : 'Pickup / Start date *'}
                helper={`Open days: ${rentalHours.label.split(',')[0]}`}
                error={errors.dateNeeded}
              >
                <DateInput value={dateNeeded} onChange={handlePickupDateChange} min={todayISO()} />
              </Field>
              <Field
                label={delivery ? 'Delivery time *' : 'Pickup time *'}
                helper={`Base Camp hours: ${rentalHours.label}`}
                error={errors.pickupTime}
              >
                <TimeInput
                  value={pickupTime}
                  onChange={setPickupTime}
                  min={rentalHours.openTime}
                  max={rentalHours.closeTime}
                />
              </Field>
            </div>

            {/* Return Date & Time */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field
                label="Return / Due date *"
                helper="Defaults to 2 weeks (14 days max)"
                error={errors.returnDate}
              >
                <DateInput
                  value={returnDate}
                  onChange={setReturnDate}
                  min={dateNeeded || todayISO()}
                  max={maxReturnDate}
                />
              </Field>
              <Field
                label="Return time *"
                helper={`Base Camp hours: ${rentalHours.label}`}
                error={errors.returnTime}
              >
                <TimeInput
                  value={returnTime}
                  onChange={setReturnTime}
                  min={rentalHours.openTime}
                  max={rentalHours.closeTime}
                />
              </Field>
            </div>

            {selectedItem?.isHighRisk && (
              <Field label="High-Risk Equipment Safety Check" error={errors.highRisk}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13, color: C.tp }}>
                  <input
                    type="checkbox"
                    checked={ackHighRisk}
                    onChange={e => setAckHighRisk(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: C.pine, cursor: 'pointer' }}
                  />
                  I understand this is high-risk gear and agree to follow OAP safety & inspection rules.
                </label>
              </Field>
            )}

            {/* Delivery option for Staff / Faculty / OAP */}
            {staffOrFaculty ? (
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14, color: C.tp, fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={delivery}
                    onChange={e => setDelivery(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: C.pine, cursor: 'pointer' }}
                  />
                  Staff/Faculty Delivery to campus location instead of Base Camp pickup
                </label>
                {delivery && (
                  <div style={{ marginTop: 12 }}>
                    <Field label="Campus Delivery Location *" error={errors.location}>
                      <TextInput
                        value={location}
                        onChange={setLocation}
                        placeholder="Building and room number (e.g. Science Building 204)"
                        error={!!errors.location}
                      />
                    </Field>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: C.td, margin: 0 }}>
                Fulfillment: <strong>Base Camp Pickup</strong> (Campus delivery is restricted to Staff & Faculty).
              </p>
            )}

            {/* Single clear primary button — no confusing dual buttons */}
            <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
              <Btn variant="primary" onClick={handleAddToReservation} disabled={!selectedItem || netAvailable === 0}>
                Add to Reservation
              </Btn>
              <Btn variant="ghost" onClick={onBack}>Back to Catalog</Btn>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ── Screen 4: Your Reservation (Add Another Item or Submit) ───────────────────
function Screen4({
  cart,
  setCart,
  userInfo,
  rentalHours,
  submitting,
  onAddAnotherItem,
  onSubmit,
}: {
  cart: CartItem[];
  setCart: (c: CartItem[]) => void;
  userInfo: UserInfo;
  rentalHours: RentalHoursConfig;
  submitting: boolean;
  onAddAnotherItem: () => void;
  onSubmit: (notes: string) => void;
}) {
  const [notes, setNotes] = useState('');

  const removeItem = (cartId: string) => setCart(cart.filter(c => c.cartId !== cartId));

  const totalItems = cart.reduce((s, i) => s + i.quantity, 0);
  const earliestItem = cart.length > 0
    ? [...cart].sort((a, b) => `${a.dateNeeded} ${a.pickupTime}`.localeCompare(`${b.dateNeeded} ${b.pickupTime}`))[0]
    : null;
  const latestItem = cart.length > 0
    ? [...cart].sort((a, b) => `${b.returnDate} ${b.returnTime}`.localeCompare(`${a.returnDate} ${a.returnTime}`))[0]
    : null;
  const fulfillmentSummary = summarizeFulfillment(cart);

  return (
    <div>
      <Stepper step={3} />
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 24, fontWeight: 700, color: C.tp, margin: 0, letterSpacing: '-0.01em' }}>
          Your reservation.
        </h2>
        <p style={{ fontSize: 13, color: C.ts, margin: '4px 0 0' }}>
          Need more gear? Click <strong>Add Another Item</strong>. When your list is complete, click <strong>Submit Reservation</strong>.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {/* Left column */}
        <div style={{ flex: '1 1 560px', minWidth: 0 }}>
          <Card>
            {cart.length === 0 ? (
              <EmptyState
                message="Your reservation list is empty"
                sub="Click Add Another Item below to browse equipment and add gear."
              />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: C.tableHd }}>
                      {['Item', 'Qty', 'Pickup / Delivery', 'Return Date & Time', 'Fulfillment', ''].map((h, i) => (
                        <th key={i} style={{ padding: '10px 16px', textAlign: i === 5 ? 'right' : 'left', fontSize: 12, fontWeight: 600, color: C.ts, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((item, idx) => (
                      <tr key={item.cartId} style={{ backgroundColor: idx % 2 === 0 ? C.surface : 'transparent', borderBottom: `1px solid ${C.border}` }}>
                        <td style={{ padding: '14px 16px', fontSize: 14, fontWeight: 500, color: C.tp }}>{item.itemName}</td>
                        <td style={{ padding: '14px 16px', fontSize: 14, color: C.tp }}>{item.quantity}</td>
                        <td style={{ padding: '14px 16px', fontSize: 13, color: C.ts, whiteSpace: 'nowrap' }}>
                          {formatDateTimeShort(item.dateNeeded, item.pickupTime)}
                        </td>
                        <td style={{ padding: '14px 16px', fontSize: 13, color: C.ts, whiteSpace: 'nowrap' }}>
                          {formatDateTimeShort(item.returnDate, item.returnTime)}
                        </td>
                        <td style={{ padding: '14px 16px', fontSize: 13, color: C.ts }}>
                          {item.fulfillment}
                          {item.deliveryLocation && <div style={{ fontSize: 12, color: C.td }}>{item.deliveryLocation}</div>}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                          <button onClick={() => removeItem(item.cartId)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#A33B2A', display: 'flex', marginLeft: 'auto', padding: 4 }} title="Remove">
                            <TrashIcon />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div style={{ marginTop: 20 }}>
            <Field label="Additional notes (optional)">
              <Textarea value={notes} onChange={setNotes} placeholder="Any special requests, trip details, or delivery notes for OAP staff…" />
            </Field>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
            <Btn variant="secondary" onClick={onAddAnotherItem} disabled={submitting}>
              <PlusIcon size={14} /> Add Another Item
            </Btn>
            <Btn variant="primary" onClick={() => onSubmit(notes)} disabled={cart.length === 0 || submitting}>
              {submitting ? 'Submitting…' : 'Submit Reservation'}
            </Btn>
          </div>
        </div>

        {/* Right summary card */}
        <div style={{ width: 320, flexShrink: 0, position: 'sticky', top: 88 }}>
          <Card style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: C.tp, margin: '0 0 16px' }}>Reservation summary</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {[
                ['Total Gear Units', `${totalItems} unit${totalItems !== 1 ? 's' : ''}`],
                ['Pickup / Delivery', earliestItem ? formatDateTimeShort(earliestItem.dateNeeded, earliestItem.pickupTime) : '—'],
                ['Return / Due', latestItem ? formatDateTimeShort(latestItem.returnDate, latestItem.returnTime) : '—'],
                ['Base Camp Hours', rentalHours.label],
                ['Fulfillment', fulfillmentSummary],
                ['Requester', userInfo.fullName],
                ['B#', userInfo.bNumber],
                ['Role', roleLabel(userInfo.userType)],
              ].map(([label, value], i, arr) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: i < arr.length - 1 ? `1px solid ${C.border}` : 'none', gap: 8 }}>
                  <span style={{ fontSize: 13, color: C.ts }}>{label}</span>
                  <span style={{ fontSize: 13, fontWeight: 500, color: C.tp, textAlign: 'right' }}>{value}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ── Screen 5: Reservation Submitted ───────────────────────────────────────────
function Screen5({
  reservation,
  rentalHours,
  onMakeAnother,
  showToast,
}: {
  reservation: Reservation;
  rentalHours: RentalHoursConfig;
  onMakeAnother: () => void;
  showToast: (msg: string) => void;
}) {
  const emailSentStatus = reservation.emailResult?.sent
    ? `Confirmation email automatically sent to ${reservation.user.email}.`
    : null;

  const fulfillmentSummary = summarizeFulfillment(reservation.items);
  const earliestItem = reservation.items.length > 0
    ? [...reservation.items].sort((a, b) => `${a.dateNeeded} ${a.pickupTime || ''}`.localeCompare(`${b.dateNeeded} ${b.pickupTime || ''}`))[0]
    : null;
  const latestItem = reservation.items.length > 0
    ? [...reservation.items].sort((a, b) => `${b.returnDate} ${b.returnTime || ''}`.localeCompare(`${a.returnDate} ${a.returnTime || ''}`))[0]
    : null;

  const draft = buildReceiptEmailDraft(reservation, rentalHours.label);

  const handleEmailReceipt = () => {
    if (!draft.to || !draft.to.includes('@')) {
      showToast('No email address is attached to this reservation. Use Copy or Print Receipt instead.');
      return;
    }
    window.location.href = buildMailtoHref({
      to: draft.to,
      subject: draft.subject,
      body: draft.text,
    });
    showToast(`Opened pre-filled email receipt for ${draft.to}.`);
  };

  const handleCopyReceipt = async () => {
    try {
      await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.text}`);
      showToast('Reservation receipt copied to clipboard.');
    } catch {
      showToast('Could not copy automatically. Use Print or Email Receipt.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div>
      <Stepper step={4} />
      <div style={{ maxWidth: 620, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <AlertBanner
          variant="success"
          title="Reservation submitted."
          body={`We received reservation #${reservation.id}. Inventory has been reserved immediately. Save your Reservation ID to check status anytime.`}
        />

        {emailSentStatus && (
          <AlertBanner variant="info" title="Email receipt sent" body={emailSentStatus} />
        )}

        <Card style={{ padding: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: C.tp, margin: '0 0 16px' }}>Reservation details</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {([
              ['Reservation ID', reservation.id],
              ['Fulfillment', fulfillmentSummary],
              ['Pickup / Delivery', earliestItem ? formatDateTimeFull(earliestItem.dateNeeded, earliestItem.pickupTime) : '—'],
              ['Return / Due', latestItem ? formatDateTimeFull(latestItem.returnDate, latestItem.returnTime) : '—'],
              ['Base Camp Hours', rentalHours.label],
              ['Ticket Status', null],
            ] as [string, string | null][]).map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${C.border}`, gap: 8 }}>
                <span style={{ fontSize: 13, color: C.ts }}>{label}</span>
                {value === null ? <StatusBadge status={reservation.status} /> : <span style={{ fontSize: 13, fontWeight: 500, color: C.tp, textAlign: 'right' }}>{value}</span>}
              </div>
            ))}
            <div style={{ paddingTop: 10 }}>
              <div style={{ fontSize: 13, color: C.ts, marginBottom: 8 }}>Items Reserved</div>
              {reservation.items.map((item, idx) => (
                <div key={`${item.itemId}-${idx}`} style={{ fontSize: 13, color: C.tp, display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                  <span>
                    {item.itemName} ({formatDateTimeShort(item.dateNeeded, item.pickupTime)} → {formatDateTimeShort(item.returnDate, item.returnTime)})
                  </span>
                  <span style={{ color: C.ts, fontWeight: 600, whiteSpace: 'nowrap' }}>× {item.quantity}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <AlertBanner
          variant="info"
          title="What's next?"
          body={`Outdoor Adventures Program staff will review your request and mark it Approved once staged. Questions? Contact ${OAP_CONTACT_EMAIL}.`}
        />

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Btn variant="primary" onClick={handleEmailReceipt}>
            <MailIcon size={14} /> Open Receipt in Email Client
          </Btn>
          <Btn variant="secondary" onClick={handleCopyReceipt}>Copy Receipt</Btn>
          <Btn variant="secondary" onClick={handlePrint}>Print Receipt</Btn>
          <Btn variant="ghost" onClick={onMakeAnother}>Make Another Reservation</Btn>
        </div>
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────
export function UserFlow({
  gearItems,
  setGearItems,
  userScreen,
  setUserScreen,
  userInfo,
  cart,
  setCart,
  reservations,
  setReservations,
  rentalHours,
  refreshRentalData,
  showToast,
}: UserFlowProps) {
  const [preselectedItem, setPreselectedItem] = useState<GearItem | null>(null);
  const [lastReservation, setLastReservation] = useState<Reservation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [showMyReservations, setShowMyReservations] = useState(false);

  const myReservationCount = useMemo(() => {
    return reservations.filter(
      r => r.user.bNumber.toUpperCase() === userInfo.bNumber.toUpperCase()
    ).length;
  }, [reservations, userInfo.bNumber]);

  const handleReserveFromCatalog = (item: GearItem) => {
    setPreselectedItem(item);
    setUserScreen(3);
  };

  const handleCancelMyReservation = async (id: string) => {
    if (cancellingId) return;
    setCancellingId(id);
    const target = reservations.find(r => r.id === id);
    try {
      const res = await cancelMyReservation(id);
      setReservations(
        reservations.map(r =>
          r.id === id
            ? {
                ...r,
                status: res.status ?? 'Denied',
                editHistory: res.historyEntry ? [...r.editHistory, res.historyEntry] : r.editHistory,
              }
            : r
        )
      );

      // Immediately restore cancelled units to available stock in UI
      if (target) {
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

      refreshRentalData().catch(() => undefined);
      showToast(`Reservation #${id} cancelled and inventory restored.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Could not cancel reservation #${id}.`);
    } finally {
      setCancellingId(null);
    }
  };

  const handleSubmit = async (notes: string) => {
    if (submitting || cart.length === 0) return;
    setSubmitting(true);
    try {
      const nextId = getNextReservationId(reservations);
      const created = await createReservation(
        {
          user: {
            userId: userInfo.userId,
            name: userInfo.fullName,
            bNumber: userInfo.bNumber,
            email: userInfo.email,
            userType: userInfo.userType,
          },
          items: cart.map(c => ({
            itemId: c.itemId,
            itemName: c.itemName,
            isSet: c.isSet,
            quantity: c.quantity,
            dateNeeded: c.dateNeeded,
            pickupTime: c.pickupTime,
            returnDate: c.returnDate,
            returnTime: c.returnTime,
            fulfillment: c.fulfillment,
            deliveryLocation: c.deliveryLocation,
          })),
          notes,
          sendEmail: true,
        },
        nextId
      );

      // Immediately decrement gearItems availability so stock is accurate right away
      const qtyByItem: Record<string, number> = {};
      cart.forEach(c => {
        qtyByItem[c.itemId] = (qtyByItem[c.itemId] ?? 0) + c.quantity;
      });
      setGearItems(
        gearItems.map(g =>
          qtyByItem[g.id]
            ? { ...g, availableQuantity: Math.max(0, g.availableQuantity - qtyByItem[g.id]) }
            : g
        )
      );

      setReservations([created, ...reservations]);
      setLastReservation(created);
      setCart([]);
      setUserScreen(5);
      refreshRentalData().catch(() => undefined);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit reservation. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (showMyReservations) {
    return (
      <MyReservationsView
        userInfo={userInfo}
        reservations={reservations}
        cancellingId={cancellingId}
        onCancelReservation={handleCancelMyReservation}
        onBackToCatalog={() => setShowMyReservations(false)}
      />
    );
  }

  if (userScreen <= 2) {
    return (
      <Screen2
        gearItems={gearItems}
        cart={cart}
        userInfo={userInfo}
        rentalHours={rentalHours}
        myReservationCount={myReservationCount}
        onOpenMyReservations={() => setShowMyReservations(true)}
        onReserveItem={handleReserveFromCatalog}
        onGoToCart={() => setUserScreen(4)}
      />
    );
  }

  if (userScreen === 3) {
    return (
      <Screen3
        gearItems={gearItems}
        cart={cart}
        setCart={setCart}
        userInfo={userInfo}
        rentalHours={rentalHours}
        preselectedItem={preselectedItem}
        onBack={() => setUserScreen(2)}
        onItemAdded={() => setUserScreen(4)}
        showToast={showToast}
      />
    );
  }

  if (userScreen === 4) {
    return (
      <Screen4
        cart={cart}
        setCart={setCart}
        userInfo={userInfo}
        rentalHours={rentalHours}
        submitting={submitting}
        onAddAnotherItem={() => {
          setPreselectedItem(null);
          setUserScreen(2);
        }}
        onSubmit={handleSubmit}
      />
    );
  }

  if (userScreen === 5 && lastReservation) {
    return (
      <Screen5
        reservation={lastReservation}
        rentalHours={rentalHours}
        onMakeAnother={() => {
          setUserScreen(2);
          setPreselectedItem(null);
        }}
        showToast={showToast}
      />
    );
  }

  return null;
}
