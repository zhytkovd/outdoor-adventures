import { Field, SelectInput, TextInput } from '@/components/rentals/ui'

const illustrations = [
  ['Kayak', 'kayak'], ['Tent', 'tent'], ['Backpack', 'backpack'], ['Sleeping Bag', 'sleeping-bag'],
  ['Headlamp', 'headlamp'], ['Trekking Poles', 'trekking-poles'], ['Cooler', 'cooler'],
  ['Life Vest', 'life-vest'], ['Camp Stove', 'camp-stove'], ['Paddle', 'paddle'],
  ['Harness', 'harness'], ['Snowshoes', 'snowshoes'],
].map(([label, value]) => ({ label, value }))

export function purchasePriceError(price: string) {
  return price.trim() && (!/^\d+(\.\d{1,2})?$/.test(price.trim()) || !Number.isFinite(Number(price)))
    ? 'Enter a nonnegative dollar amount with up to two decimal places.'
    : undefined
}

export function GearAppearanceFields({
  price, illustration, onPriceChange, onIllustrationChange,
}: {
  price: string
  illustration: string
  onPriceChange: (value: string) => void
  onIllustrationChange: (value: string) => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Purchase Price (USD)" error={purchasePriceError(price)}>
        <TextInput value={price} onChange={onPriceChange} placeholder="e.g., 49.99" />
      </Field>
      <Field label="Gear Icon">
        <SelectInput value={illustration} onChange={onIllustrationChange}
          options={[{ label: 'Automatic (based on gear name)', value: '' }, ...illustrations]} />
      </Field>
    </div>
  )
}
