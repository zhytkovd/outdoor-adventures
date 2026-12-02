export type InventoryPage = 'dashboard' | 'gear' | 'categories' | 'reports'
  | 'gear-details' | 'add-gear' | 'edit-gear'

export type RentalStatus = 'Trip Reserved' | 'Active' | 'Due Soon' | 'Overdue' | 'Returned'
export type GearStatus = 'Available' | 'Rented' | 'Maintenance' | 'Inactive'
<<<<<<< HEAD
export type AccessLevel = 'Everyone' | 'Staff only'

=======
type UserRole = 'Student' | 'Staff' | 'Admin'
type UserStatus = 'Active' | 'Inactive'
export type AccessLevel = 'Everyone' | 'Staff only' | 'Faculty only'


export interface User {
  id: number
  name: string
  email: string
  role: UserRole
  status: UserStatus
  rentals: number
  joined: string
}

export interface Subcategory {
  id: number;
  name: string;
  itemCount?: number;
}

>>>>>>> origin
export interface Category {
    id: number
    name: string
    code: string | null
    description: string
    itemCount: number
    icon: string
    subcategories: Subcategory[]
}

export interface Rental {
  id: string
  renterId: string
  renter: string
  gear: string[]
  startDate: string
  dueDate: string
  status: RentalStatus
  durationDays: number
}

export interface Gear {
  id: number
  name: string
  category: string
  categoryId?: number
  subcategory: string
  subcategoryId?: number | null
  size: string
  purchaseDate: string
  purchasePrice?: number
  illustrationType?: string
  condition: string
  status: GearStatus
  description: string
  access: AccessLevel
  totalQuantity: number
  unitCost: number
  expirationDate: string
  maintenanceCount: number
  needsCleaning: boolean
  deliveryAllowed: boolean
  isHighRisk: boolean
}
