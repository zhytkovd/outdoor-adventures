export type UserRole = 'user' | 'staff' | 'logistics' | 'users';
// Matches users.role in Backend/database/schema.sql.
// Only 'oap' (Outdoor Adventure Program staff) can manage reservations and gear;
// 'faculty' and 'staff' are college employees who rent gear.
export type BereaRole = 'student' | 'faculty' | 'staff' | 'oap';

export const ROLE_LABELS: Record<BereaRole, string> = {
  student: 'Student',
  faculty: 'Faculty',
  staff: 'Staff',
  oap: 'OAP Staff',
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role as BereaRole] ?? role;
}
export type ReservationStatus = 'Pending' | 'Approved' | 'Checked Out' | 'Returned' | 'Denied';
export type Fulfillment = 'Pickup' | 'Delivery';
export type GearCondition = 'Good' | 'Minor wear' | 'Damaged';

export interface UserInfo {
  userId: string;
  bNumber: string;
  email: string;
  fullName: string;
  userType: BereaRole;
}

export interface Category {
  categoryId: string;
  name: string;
  description: string;
}

export interface GearSet {
  setId: string;
  name: string;
  description: string;
  gearIds: string[];
}

export interface GearHistoryEntry {
  date: string;
  event: string;
  amount: number;
  staffId?: string;
}

export interface GearItem {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  category: string;
  totalQuantity: number;
  availableQuantity: number;
  unitCost: number;
  purchaseDate: string;
  expirationDate?: string;
  deliveryAllowed: boolean;
  facultyOnly: boolean;
  isHighRisk: boolean;
  isSet: boolean;
  setItems?: string[];
  condition: GearCondition;
  needsCleaning: boolean;
  maintenanceCount: number;
  gearHistory: GearHistoryEntry[];
  illustrationType: string;
}

export interface CartItem {
  cartId: string;
  itemId: string;
  itemName: string;
  isSet?: boolean;
  quantity: number;
  dateNeeded: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  fulfillment: Fulfillment;
  deliveryLocation?: string;
}

export interface ReservationItem {
  itemId: string;
  itemName: string;
  isSet?: boolean;
  quantity: number;
  dateNeeded: string;
  pickupTime?: string;
  returnDate: string;
  returnTime?: string;
  fulfillment: Fulfillment;
  deliveryLocation?: string;
}

export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  error?: string;
}

export interface EditHistoryEntry {
  timestamp: string;
  staffId: string;
  staffName: string;
  action: string;
}

export interface Reservation {
  id: string;
  userId: string;
  staffId?: string;
  user: {
    userId: string;
    name: string;
    bNumber: string;
    email: string;
    userType: BereaRole;
  };
  items: ReservationItem[];
  status: ReservationStatus;
  notes: string;
  conditionNotes: string;
  denialReason?: string;
  submittedAt: string;
  checkoutDate?: string;
  checkinDate?: string;
  returnCondition?: GearCondition;
  needsCleaning?: boolean;
  editHistory: EditHistoryEntry[];
  emailResult?: EmailSendResult | null;
}

export interface PublicReservationLookup {
  id: string;
  status: ReservationStatus;
  submittedAt: string;
  pickupDate: string;
  pickupTime?: string;
  returnDate: string;
  returnTime?: string;
  checkoutDate?: string;
  checkinDate?: string;
  fulfillment: Fulfillment;
  totalGearCount: number;
  itemSummaryText: string;
}

export interface CreateReservationPayload {
  user: {
    userId: string;
    name: string;
    bNumber: string;
    email: string;
    userType: BereaRole;
  };
  items: ReservationItem[];
  notes: string;
  initialStatus?: ReservationStatus;
  isManual?: boolean;
  sendEmail?: boolean;
}

export interface RentalUserAnalyticsRenter {
  bNumber: string;
  name: string;
  email: string;
  role: BereaRole;
  reservationCount: number;
}

export interface RentalUserAnalytics {
  activeAccountsCount: number;
  activeRentersNow: number;
  uniqueRentersInRange: number;
  totalReservationsInRange: number;
  byRole: {
    student: number;
    faculty: number;
    staff: number;
  };
  range: {
    startDate: string | null;
    endDate: string | null;
  };
  renters: RentalUserAnalyticsRenter[];
}

export interface RentalHoursConfig {
  daysOfWeek: number[]; // 0=Sun .. 6=Sat
  openTime: string;     // "HH:MM" (24-hour)
  closeTime: string;    // "HH:MM" (24-hour)
  label: string;        // e.g. "Mon–Thu, 6:00 PM – 9:00 PM"
}
