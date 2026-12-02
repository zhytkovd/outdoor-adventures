<<<<<<< HEAD
import { useEffect, useState } from 'react'
import { Btn, Card, DateInput, Field, Modal, SelectInput, Textarea, TextInput } from '@/components/rentals/ui'
import { GearAppearanceFields, purchasePriceError } from './GearAppearanceFields'
import { headingStyle } from '../InventoryUi'
import type { AccessLevel, Gear, GearStatus, InventoryPage } from '../types'
import { GearIllustration } from '@/components/rentals/illustrations'
import { gearIllustrationType } from './gearNames'

export function EditGearPage({
  gearItem, navigate, onSave, onDelete
}: {
  gearItem: Gear
  navigate: (p: InventoryPage, id?: number) => void
  onSave: (g: Gear) => void
  onDelete: (id: number) => void
}) {
  const [form, setForm] = useState({ ...gearItem })
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showStatusConfirm, setShowStatusConfirm] = useState(false)
  const [pendingStatus, setPendingStatus] = useState<GearStatus>(gearItem.status)
  const [price, setPrice] = useState(gearItem.purchasePrice?.toString() ?? '')
  const [success, setSuccess] = useState(false)
=======
import { useEffect, useState } from "react";
import { Btn, Card, Modal } from "@/components/rentals/ui";
import { headingStyle } from "../InventoryUi";
import type { Category, Gear, InventoryPage } from "../types";
import { GearForm, validateGearForm } from "./GearForm";

type Props = {
  gearItem: Gear;
  navigate: (p: InventoryPage, id?: number) => void;
  onSave: (gear: Gear) => Promise<void>;
  categories: Category[];
};

export function EditGearPage({
  gearItem,
  navigate,
  onSave,
  categories,
}: Props) {
  const [form, setForm] = useState<Gear>({ ...gearItem });
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
>>>>>>> origin

  useEffect(() => {
    setForm({ ...gearItem });
    setShowStatusConfirm(false);
    setSuccess(false);
    setError("");
  }, [gearItem.id]);

  useEffect(() => {
    if (!success) return;
    const timeout = setTimeout(() => navigate("gear"), 1500);
    return () => clearTimeout(timeout);
  }, [success, navigate]);

  const handleSave = async () => {
    if (saving) return;

    const message = validateGearForm(form);

    if (message) {
      setError(message);
      return;
    }

    setError("");
    setSaving(true);

<<<<<<< HEAD
  const handleSave = () => {
    if (purchasePriceError(price)) return
    onSave({ ...form, purchasePrice: price.trim() ? Number(price) : undefined })
    setSuccess(true)
  }

  const handleDelete = () => {
    onDelete(gearItem.id)
    navigate('gear')
  }
=======
    try {
      await onSave({ ...form, name: form.name.trim() });
      setSuccess(true);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Failed to update gear",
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
        <h2 className="text-xl font-bold text-text-p mb-2">Gear Updated!</h2>
        <p className="text-sm text-text-s">{form.name} has been updated.</p>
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
        Edit Gear
      </h1>

<<<<<<< HEAD
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-4 pb-4 border-b border-border-col">
          <div className="w-16 h-16 bg-sage rounded-lg border border-sage flex items-center justify-center">
            <GearIllustration type={form.illustrationType || gearIllustrationType(form.name)} />
          </div>
          <div>
            <div className="text-xs text-text-dis uppercase font-medium mb-1">Name *</div>
            <TextInput
            value={form.name}
              onChange={value => setForm({ ...form, name: value })}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category *">
            <SelectInput
              value={form.category}
              onChange={value => setForm({ ...form, category: value })}
              options={['Camping', 'Hiking', 'Water Sports', 'Cooking', 'Climbing'].map(value => ({ label: value, value }))}
            />
          </Field>
          <Field label="Size">
            <TextInput
              value={form.size}
              onChange={value => setForm({ ...form, size: value })}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Purchase Date">
            <DateInput
              min=""
              value={form.purchaseDate}
              onChange={value => setForm({ ...form, purchaseDate: value })}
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
              onChange={value => handleStatusChange(value as GearStatus)}
              options={[...(form.condition === 'Needs Repair' ? [] : ['Available']), 'Rented', 'Maintenance', 'Inactive'].map(value => ({ label: value, value }))}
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
          onDeactivateRequest={() => {
            if (!saving) setShowStatusConfirm(true);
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

        {form.status !== "Inactive" && (
          <Btn
            onClick={() => {
              if (!saving) setShowStatusConfirm(true);
            }}
            variant="destructive"
          >
            Deactivate Gear
          </Btn>
        )}

        <Btn onClick={handleSave} variant="primary">
          {saving ? "Saving..." : "Save Changes"}
        </Btn>
      </div>

      {showStatusConfirm && (
        <Modal
          title="Deactivate Gear?"
          onClose={() => setShowStatusConfirm(false)}
          footer={
            <>
              <Btn
                onClick={() => setShowStatusConfirm(false)}
                variant="secondary"
              >
                Cancel
              </Btn>
              <Btn
                onClick={() => {
                  setForm((previous) => ({ ...previous, status: "Inactive" }));
                  setShowStatusConfirm(false);
                }}
                variant="destructive"
              >
                Yes, Mark as Inactive
              </Btn>
            </>
          }
        >
<<<<<<< HEAD
        <p className="text-sm text-text-s mb-5">
          Are you sure you want to mark <strong>{form.name}</strong> as Inactive?
          <br /><br />
          This item will be excluded from available gear in the sample inventory.
        </p>
        </Modal>
      )}

      {showDeleteConfirm && (
        <Modal
          title="Delete Gear?"
          onClose={() => setShowDeleteConfirm(false)}
          footer={<>
              <Btn
                onClick={() => setShowDeleteConfirm(false)}
                variant="secondary"
              >
                Cancel
              </Btn>
              <Btn
                onClick={handleDelete}
                variant="destructive"
              >
                Delete
              </Btn>
          </>}
        >
        <p className="text-sm text-text-s mb-5">
          Are you sure you want to permanently delete <strong>{form.name}</strong>? This action cannot be undone.
        </p>
=======
          <p className="text-sm text-text-s">
            Mark <strong>{form.name}</strong> as inactive? Click Save Changes to
            apply this change. The gear will remain in inventory but should no
            longer be offered for new rentals.
          </p>
>>>>>>> origin
        </Modal>
      )}
    </div>
  );
}
