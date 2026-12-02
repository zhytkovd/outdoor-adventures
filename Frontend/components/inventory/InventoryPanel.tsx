'use client'

import { useState } from 'react'
import { CategoriesPage } from './categories/CategoriesPage'
import { DashboardPage } from './dashboard/DashboardPage'
import { AddGearPage } from './gear/AddGearPage'
import { EditGearPage } from './gear/EditGearPage'
import { GearDetailsPage } from './gear/GearDetailsPage'
import { GearPage } from './gear/GearPage'
import { initialCategories, initialGear } from './mockData'
import { ReportsPage } from './reports/ReportsPage'
import { addDays, todayISO } from '@/app/rentals/api'
import type { Reservation } from '@/app/rentals/types'
import type { Category, Gear, InventoryPage, Rental, RentalStatus } from './types'

function summarizeReservations(reservations: Reservation[]): Rental[] {
  const today = todayISO()
  const dueSoon = addDays(today, 2)
  return [...reservations].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).flatMap(reservation => {
    if (reservation.status === 'Denied' || reservation.status === 'Pending' || !reservation.items.length) return []
    const startDate = reservation.checkoutDate || reservation.items.map(item => item.dateNeeded).sort()[0]
    const dueDate = reservation.items.map(item => item.returnDate).sort()[0]
    const endDate = reservation.checkinDate || reservation.items.map(item => item.returnDate).sort().at(-1)!
    let status: RentalStatus = 'Trip Reserved'
    if (reservation.status === 'Returned') status = 'Returned'
    if (reservation.status === 'Checked Out') {
      status = dueDate < today ? 'Overdue' : dueDate <= dueSoon ? 'Due Soon' : 'Active'
    }
    return [{
      id: reservation.id,
      renterId: reservation.userId || reservation.user.bNumber,
      renter: reservation.user.name,
      gear: reservation.items.map(item => item.itemName),
      startDate,
      dueDate,
      status,
      durationDays: Math.max(0, (Date.parse(endDate) - Date.parse(startDate)) / 86400000),
    }]
  })
}

export function InventoryPanel({ page, selectedId, navigate, reservations, reservationLoad, openReservations }: {
  reservations: Reservation[]
  reservationLoad: 'loading' | 'ready' | 'unavailable'
  openReservations: () => void
  page: InventoryPage | null
  selectedId: number | null
  navigate: (page: InventoryPage, id?: number) => void
}) {
  const [gear, setGear] = useState<Gear[]>(initialGear)
  const [categories, setCategories] = useState<Category[]>(initialCategories)

  const rentals = summarizeReservations(reservations)
  const selectedGear = gear.find(g => g.id === selectedId)

  const addGear = (g: Omit<Gear, 'id'>) => {
    setGear(prev => [...prev, { ...g, id: Date.now() }])
  }

  const saveGear = (updated: Gear) => {
    setGear(prev => prev.map(g => g.id === updated.id ? updated : g))
  }

  const deleteGear = (id: number) => {
    setGear(prev => prev.filter(g => g.id !== id))
  }

  const renderPage = () => {
    switch (page) {
      case 'dashboard':
        return <DashboardPage rentals={reservationLoad === 'ready' ? rentals : null} openReservations={openReservations} />
      case 'gear':
        return <GearPage gear={gear} navigate={navigate} />
      case 'gear-details':
        return selectedGear
          ? <GearDetailsPage gearItem={selectedGear} navigate={navigate} />
          : <GearPage gear={gear} navigate={navigate} />
      case 'add-gear':
        return <AddGearPage navigate={navigate} onAdd={addGear} />
      case 'edit-gear':
        return selectedGear
          ? <EditGearPage gearItem={selectedGear} navigate={navigate} onSave={saveGear} onDelete={deleteGear} />
          : <GearPage gear={gear} navigate={navigate} />
      case 'categories':
        return <CategoriesPage categories={categories} setCategories={setCategories} gear={gear} />
      case 'reports':
        return <ReportsPage rentals={rentals} showRentalData={reservationLoad === 'ready'} gear={gear} />
      case null:
        return null
    }
  }

  if (page === null) return null

  return (
    <div className="min-w-0">
      {page !== 'dashboard' && <p className="mb-3 text-sm text-text-s">Gear and categories use sample data. Changes last until you sign out or reload.</p>}
      {(page === 'dashboard' || page === 'reports') && reservationLoad !== 'ready' && (
        <p role="status" className="mb-3 text-sm text-text-s">
          {reservationLoad === 'loading' ? 'Loading reservations...' : 'Reservation data is unavailable.'}
        </p>
      )}
      {renderPage()}
    </div>
  )
}
