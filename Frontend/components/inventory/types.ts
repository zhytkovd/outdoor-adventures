export type InventoryPage = 'dashboard' | 'gear' | 'categories' | 'reports'
  | 'gear-details' | 'add-gear' | 'edit-gear'

export type RentalStatus = 'Trip Reserved' | 'Active' | 'Due Soon' | 'Overdue' | 'Returned'
export type GearStatus = 'Available' | 'Rented' | 'Maintenance' | 'Inactive'
export type AccessLevel = 'Everyone' | 'Staff only'

export interface Category {
  id: number
  name: string
  description: string
  itemCount: number
  icon: string
  subcategories: string[]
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
  subcategory: string
  size: string
  purchaseDate: string
  purchasePrice?: number
  illustrationType?: string
  condition: string
  status: GearStatus
  description: string
  access: AccessLevel
}
