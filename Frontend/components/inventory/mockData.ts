import type { Category, Gear } from './types'

export const initialCategories: Category[] = [
  { id: 1, name: 'Camping', description: 'Tents, sleeping bags, tarps, and shelter equipment.', itemCount: 12, icon: '⛺', subcategories: ['Tents', 'Sleep Systems', 'Shelter'] },
  { id: 2, name: 'Hiking', description: 'Backpacks, trekking poles, and trail essentials.', itemCount: 8, icon: '🥾', subcategories: ['Backpacks', 'Trekking Poles'] },
  { id: 3, name: 'Water Sports', description: 'Kayaks, canoes, paddles, and life vests.', itemCount: 5, icon: '🚣', subcategories: ['Kayaks', 'Safety Gear'] },
  { id: 4, name: 'Cooking', description: 'Camp stoves, cookware, and food storage.', itemCount: 9, icon: '🍳', subcategories: ['Stoves', 'Cookware'] },
  { id: 5, name: 'Climbing', description: 'Harnesses, ropes, carabiners, and helmets.', itemCount: 6, icon: '🧗', subcategories: ['Protection', 'Ropes'] },
  { id: 6, name: 'Navigation', description: 'Compasses, maps, and GPS devices.', itemCount: 4, icon: '🧭', subcategories: ['Maps', 'GPS'] },
]

export const initialGear: Gear[] = [
  { id: 1, name: 'Tent #14', category: 'Camping', subcategory: 'Tents', size: '2-Person', purchaseDate: '2024-01-05', condition: 'Good', status: 'Rented', description: 'Compact 2-person tent, great for weekend trips.', access: 'Everyone' },
  { id: 2, name: 'Tent #15', category: 'Camping', subcategory: 'Tents', size: '4-Person', purchaseDate: '2024-01-15', condition: 'Good', status: 'Available', description: 'Spacious 4-person tent, great for group trips.', access: 'Everyone' },
  { id: 3, name: 'Backpack #08', category: 'Hiking', subcategory: 'Backpacks', size: 'Medium', purchaseDate: '2024-02-03', condition: 'Good', status: 'Rented', description: '65L hiking backpack with frame support.', access: 'Everyone' },
  { id: 4, name: 'Kayak #03', category: 'Water Sports', subcategory: 'Kayaks', size: '—', purchaseDate: '2023-03-10', condition: 'Good', status: 'Available', description: 'Single-person sea kayak with paddle.', access: 'Staff only' },
  { id: 5, name: 'Stove #07', category: 'Cooking', subcategory: 'Stoves', size: '—', purchaseDate: '2024-01-05', condition: 'Needs Repair', status: 'Inactive', description: 'Portable camping stove. Currently not working and needs repair.', access: 'Everyone' },
  { id: 6, name: 'Sleeping Bag', category: 'Camping', subcategory: 'Sleep Systems', size: 'Standard', purchaseDate: '2023-12-01', condition: 'Fair', status: 'Rented', description: 'Rated to 20°F, suitable for three-season use.', access: 'Everyone' },
]
