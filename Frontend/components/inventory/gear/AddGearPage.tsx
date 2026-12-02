<<<<<<< HEAD
import { useEffect, useState } from 'react'
import { Btn, Card, DateInput, Field, SelectInput, Textarea, TextInput } from '@/components/rentals/ui'
import { GearAppearanceFields, purchasePriceError } from './GearAppearanceFields'
import { headingStyle } from '../InventoryUi'
import type { AccessLevel, Gear, GearStatus, InventoryPage } from '../types'

export function AddGearPage({ navigate, onAdd }: { navigate: (p: InventoryPage, id?: number) => void; onAdd: (g: Omit<Gear, 'id'>) => void }) {
  const [form, setForm] = useState({
    name: '', category: '', subcategory: '', size: '', purchaseDate: '', illustrationType: '',
    condition: 'Good', status: 'Available' as GearStatus, description: '', access: 'Everyone' as AccessLevel
  })
  const [price, setPrice] = useState('')
  const [success, setSuccess] = useState(false)
=======
import { useEffect, useState } from "react";
import { Btn, Card } from "@/components/rentals/ui";
import { headingStyle } from "../InventoryUi";
import type { Category, Gear, InventoryPage } from "../types";
import { GearForm, type GearFormValues, validateGearForm } from "./GearForm";

type Props = {
  navigate: (p: InventoryPage, id?: number) => void;
  onAdd: (gear: Omit<Gear, "id">) => Promise<void>;
  categories: Category[];
};

const emptyGear: GearFormValues = {
  name: "",
  category: "",
  categoryId: undefined,
  subcategory: "",
  subcategoryId: null,
  size: "",
  purchaseDate: "",
  expirationDate: "",
  description: "",
  totalQuantity: 1,
  unitCost: 0,
  maintenanceCount: 0,
  condition: "good",
  access: "Everyone",
  status: "Available",
  needsCleaning: false,
  deliveryAllowed: false,
  isHighRisk: false,
};

export function AddGearPage({ navigate, onAdd, categories }: Props) {
  const [form, setForm] = useState<GearFormValues>({ ...emptyGear });
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
>>>>>>> origin

  useEffect(() => {
    if (!success) return;
    const timeout = setTimeout(() => navigate("gear"), 1500);
    return () => clearTimeout(timeout);
  }, [success, navigate]);

<<<<<<< HEAD
  const handleSubmit = () => {
    if (!form.name || !form.category || purchasePriceError(price)) return
    onAdd({ ...form, purchasePrice: price.trim() ? Number(price) : undefined })
    setSuccess(true)
  }
=======
  const handleSubmit = async () => {
    if (saving) return;

    const message = validateGearForm(form);

    if (message) {
      setError(message);
      return;
    }

    setError("");
    setSaving(true);

    try {
      await onAdd({ ...form, name: form.name.trim() });
      setSuccess(true);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Failed to create gear",
      );
    } finally {
      setSaving(false);
    }
  };
>>>>>>> origin

  if (success) {
    return (
      <Card className="max-w-sm mx-auto mt-20 p-8 text-center">
        <div className="w-14 h-14 bg-sage rounded-full flex items-center justify-center mx-auto mb-4 text-pine text-2xl">
          ✓
        </div>
        <h2 className="text-xl font-bold text-text-p mb-2">Gear Added!</h2>
        <p className="text-sm text-text-s">
          {form.name} has been added to inventory.
        </p>
        <div className="mt-5">
          <Btn onClick={() => navigate("gear")} variant="primary">
            View Gear Inventory
          </Btn>
        </div>
      </Card>
    );
  }

  return (
    <div className="w-full">
      <h1 style={headingStyle} className="mb-6">
        Add New Gear
      </h1>

<<<<<<< HEAD
      <Card className="p-6 space-y-4">
        <Field label="Name *">
          <TextInput
            placeholder="e.g., Sleeping Bag"
            value={form.name}
            onChange={value => setForm({ ...form, name: value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category *">
            <SelectInput
              value={form.category}
              onChange={value => setForm({ ...form, category: value })}
              placeholder="Select category..."
              options={['Camping', 'Hiking', 'Water Sports', 'Cooking', 'Climbing'].map(value => ({ label: value, value }))}
            />
          </Field>
          <Field label="Subcategory">
            <TextInput
              placeholder="e.g., Tents"
              value={form.subcategory}
              onChange={value => setForm({ ...form, subcategory: value })}
            />
          </Field>
          <Field label="Size">
            <TextInput
              placeholder="e.g., Medium"
              value={form.size}
              onChange={value => setForm({ ...form, size: value })}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Purchase Date">
            <DateInput
              value={form.purchaseDate}
              onChange={value => setForm({ ...form, purchaseDate: value })}
              min=""
            />
          </Field>
          <Field label="Access">
            <SelectInput
              value={form.access}
              onChange={value => setForm({ ...form, access: value as AccessLevel })}
              options={['Everyone', 'Staff only'].map(value => ({ label: value, value }))}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Condition">
            <SelectInput
              value={form.condition}
              onChange={condition => setForm({
                ...form,
                condition,
                status: condition === 'Needs Repair' && form.status === 'Available' ? 'Maintenance' : form.status,
              })}
              options={['Excellent', 'Good', 'Fair', 'Needs Repair'].map(value => ({ label: value, value }))}
            />
          </Field>
          <Field label="Status *">
            <SelectInput
              value={form.status}
              onChange={value => setForm({ ...form, status: value as GearStatus })}
              options={[...(form.condition === 'Needs Repair' ? [] : ['Available']), 'Maintenance', 'Inactive'].map(value => ({ label: value, value }))}
            />
          </Field>
        </div>
        <GearAppearanceFields
          price={price}
          illustration={form.illustrationType ?? ''}
          onPriceChange={setPrice}
          onIllustrationChange={illustrationType => setForm({ ...form, illustrationType })}
        />
        <Field label="Description">
          <Textarea
            placeholder="Enter details about the gear..."
            value={form.description}
            onChange={value => setForm({ ...form, description: value })}
          />
        </Field>
      </Card>
=======
      <div className={saving ? "pointer-events-none opacity-70" : ""}>
        <GearForm
          value={form}
          categories={categories}
          onChange={(changes) => {
            if (!saving) {
              setForm((previous) => ({ ...previous, ...changes }));
            }
          }}
        />
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
>>>>>>> origin

      <div className="flex gap-3 mt-5">
        <Btn
          onClick={() => {
            if (!saving) navigate("gear");
          }}
          variant="secondary"
        >
          Cancel
        </Btn>

        <Btn onClick={handleSubmit} variant="primary">
          {saving ? "Adding..." : "Add Gear"}
        </Btn>
      </div>
    </div>
  );
}
