export type InventoryPage =
  | "dashboard"
  | "gear"
  | "categories"
  | "reports"
  | "gear-details"
  | "add-gear"
  | "edit-gear";

export type RentalStatus =
  | "Trip Reserved"
  | "Active"
  | "Due Soon"
  | "Overdue"
  | "Returned";
export type GearStatus = "Available" | "Rented" | "Maintenance" | "Inactive";
type UserRole = "Student" | "Staff" | "Admin";
type UserStatus = "Active" | "Inactive";
export type AccessLevel = "Everyone" | "Staff only" | "Faculty only";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  rentals: number;
  joined: string;
}

export interface Subcategory {
  id: number;
  name: string;
  itemCount?: number;
}

export interface Category {
  id: number;
  name: string;
  code: string | null;
  description: string;
  itemCount: number;
  icon: string;
  subcategories: Subcategory[];
}

export interface Rental {
  id: number;
  student: string;
  gear: string;
  startDate: string;
  dueDate: string;
  status: RentalStatus;
  durationDays: number;
}

export interface Gear {
  id: number;
  name: string;
  category: string;
  categoryId?: number;
  subcategory: string;
  subcategoryId?: number | null;
  size: string;
  purchaseDate: string;
  condition: string;
  status: GearStatus;
  description: string;
  access: AccessLevel;
  totalQuantity: number;
  unitCost: number;
  expirationDate: string;
  maintenanceCount: number;
  needsCleaning: boolean;
  deliveryAllowed: boolean;
  isHighRisk: boolean;
}

// GET /api/dashboard response
export interface DashboardStats {
  reserved: number;
  active: number;
  dueSoon: number;
  overdue: number;
}

export interface DashboardRecentRental {
  reservation_id: number;
  student: string;
  gear: string | null;
  checkin_date: string | null;
  status: string;
}

export interface DashboardResponse {
  stats: DashboardStats;
  recentRentals: DashboardRecentRental[];
}

export interface ReportsRentalStats {
  totalRentals: number;
  uniqueItems: number;
  averageDuration: number;
}

export interface ReportsRentalStatusBreakdown {
  reserved: number;
  active: number;
  dueSoon: number;
  overdue: number;
  returned: number;
}

export interface ReportsGearStatusBreakdown {
  available: number;
  rented: number;
  maintenance: number;
  inactive: number;
}

export interface ReportsRentalHistory {
  reservation_id: number;
  student: string;
  gear: string | null;
  checkout_date: string | null;
  checkin_date: string | null;
  status: "approved" | "checked_out" | "returned";
}

export interface ReportsGearDemandItem {
  gear_id: number;
  name: string;
  timesRented: number;
  unitsRented: number;
}

export interface ReportsResponse {
  rentalStats: ReportsRentalStats;
  rentalStatusBreakdown: ReportsRentalStatusBreakdown;
  gearStatusBreakdown: ReportsGearStatusBreakdown;
  rentalHistory: ReportsRentalHistory[];
  gearDemand: {
    mostRented: ReportsGearDemandItem[];
    leastRented: ReportsGearDemandItem[];
  };
  activeUsers: number;
}
