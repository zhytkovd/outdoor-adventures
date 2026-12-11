'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Btn, Card, DateInput, Modal, SelectInput, TextInput } from '@/components/rentals/ui';

const contributionTypes = ['Grant', 'Gear', 'Campaign', 'Other'] as const;
type ContributionType = typeof contributionTypes[number];
type DonorType = 'individual' | 'organization';

interface Donor {
  id: number;
  name: string;
  type: DonorType;
  email: string | null;
  phone: string | null;
  contact_name: string | null;
  notes: string | null;
}

interface Contribution {
  id: number;
  donor_id: number;
  donor_name: string;
  type: ContributionType;
  estimated_value: string | number;
  gear_items: number;
  gift_date: string;
}

export interface DonorReportData {
  donors: Donor[];
  contributions: Contribution[];
  donorStats: {
    total_support: number | string;
    gear_donated: number | string;
    total_donors: number | string;
  };
}

const reportsApi = '/api/reports';
const donorsApi = reportsApi + '/donors';
// The current backend registers donor detail handlers under /doners.
const donorDetailApi = reportsApi + '/doners';
const contributionsApi = reportsApi + '/contributions';

const emptyContributionForm = {
  id: null as number | null,
  donorId: '',
  type: 'Grant' as ContributionType,
  value: '',
  items: '',
  giftDate: '',
};
const emptyDonorForm = { id: null as number | null, name: '', type: 'individual' as DonorType };
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const giftDateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

async function mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', action: string, body?: object) {
  const response = await fetch(path, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (typeof result?.error === 'string') throw new Error(result.error);
    if (response.status === 404 || response.status === 405) {
      throw new Error('Could not ' + action + '. This action is unavailable on the server.');
    }
    throw new Error('Could not ' + action + ' (' + response.status + ').');
  }
  return result;
}

export function DonorReport({ data, loading, loadError, reload }: {
  data: DonorReportData | null;
  loading: boolean;
  loadError: string | null;
  reload: () => void;
}) {
  const [form, setForm] = useState<typeof emptyContributionForm | null>(null);
  const [donorForm, setDonorForm] = useState<typeof emptyDonorForm | null>(null);
  const [deletion, setDeletion] = useState<{ kind: 'donor' | 'contribution'; id: number; name: string } | null>(null);
  const [formError, setFormError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function save(action: () => Promise<void>, message: string, setError: (value: string) => void) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setStatus('');
    try {
      await action();
      setStatus(message);
      reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the change.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function openContribution(entry?: Contribution) {
    setFormError('');
    setStatus('');
    setForm(entry ? {
      id: entry.id,
      donorId: String(entry.donor_id),
      type: entry.type,
      value: String(entry.estimated_value),
      items: String(entry.gear_items),
      giftDate: entry.gift_date.slice(0, 10),
    } : emptyContributionForm);
  }

  function submitContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || !data) return;

    const donorId = Number(form.donorId);
    const value = form.value.trim() || '0';
    const items = form.items.trim() || '0';
    const giftDate = new Date(form.giftDate + 'T00:00:00Z');
    if (!data.donors.some(donor => donor.id === donorId)) {
      setFormError('Select or register a donor.');
      return;
    }
    if (form.giftDate < '1000-01-01' || !/^\d{4}-\d{2}-\d{2}$/.test(form.giftDate) ||
        Number.isNaN(giftDate.getTime()) || giftDate.toISOString().slice(0, 10) !== form.giftDate) {
      setFormError('Enter a valid gift date.');
      return;
    }
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
      setFormError('Enter up to ten dollar digits and two decimal places.');
      return;
    }
    if (!/^\d+$/.test(items) || Number(items) > 4_294_967_295) {
      setFormError('Enter a whole number of gear items from 0 to 4,294,967,295.');
      return;
    }

    const id = form.id;
    void save(async () => {
      await mutate(id ? contributionsApi + '/' + id : contributionsApi, id ? 'PUT' : 'POST',
        id ? 'update the contribution' : 'create the contribution', {
          donor_id: donorId,
          type: form.type,
          estimated_value: value,
          gear_items: Number(items),
          gift_date: form.giftDate,
        });
      setForm(null);
    }, id ? 'Contribution updated.' : 'Contribution saved.', setFormError);
  }

  function selectDonor(id: string) {
    const donor = data?.donors.find(entry => String(entry.id) === id);
    setDialogError('');
    setDonorForm(donor ? { id: donor.id, name: donor.name, type: donor.type } : emptyDonorForm);
  }

  function submitDonor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!donorForm || !data) return;
    const { id, type } = donorForm;
    const name = donorForm.name.trim();
    if (!name || name.length > 255) {
      setDialogError('Enter a donor name of up to 255 characters.');
      return;
    }
    const donor = data.donors.find(entry => entry.id === id);
    if (id && !donor) {
      setDialogError('This donor is no longer available.');
      return;
    }

    void save(async () => {
      if (donor) {
        const { email, phone, contact_name, notes } = donor;
        await mutate(donorDetailApi + '/' + donor.id, 'PUT', 'update the donor',
          { name, type, email, phone, contact_name, notes });
      } else {
        const created = await mutate(donorsApi, 'POST', 'register the donor', { name, type });
        if (!Number.isInteger(created?.donor_id) || created.donor_id <= 0) {
          throw new Error('The server did not return a donor ID.');
        }
        setForm(current => current && { ...current, donorId: String(created.donor_id) });
      }
      setDonorForm(null);
    }, id ? 'Donor updated.' : 'Donor registered.', setDialogError);
  }

  function confirmDeletion() {
    if (!deletion) return;
    const { kind, id } = deletion;
    const path = kind === 'donor' ? donorDetailApi : contributionsApi;
    void save(async () => {
      await mutate(path + '/' + id, 'DELETE', 'delete the ' + kind);
      if (kind === 'donor') {
        setForm(current => current?.donorId === String(id) ? { ...current, donorId: '' } : current);
        setDonorForm(null);
      } else {
        setForm(current => current?.id === id ? null : current);
      }
      setDeletion(null);
    }, kind === 'donor' ? 'Donor deleted.' : 'Contribution deleted.', setDialogError);
  }

  if (loading || loadError || !data?.donorStats) {
    return (
      <div className="space-y-3">
        {status && <p role="status" className="text-sm text-pine">{status}</p>}
        {loading ? <p role="status" className="text-sm text-text-s">Loading donor contributions...</p> : (
          <Card className="space-y-2 p-5">
            <p role="alert" className="text-sm text-clay">{loadError ?? 'Donor data is unavailable.'}</p>
            <Btn variant="secondary" size="sm" onClick={reload}>Retry</Btn>
          </Card>
        )}
      </div>
    );
  }

  const { donors, contributions, donorStats } = data;
  const donorOptions = donors.map(donor => ({ label: donor.name, value: String(donor.id) }));

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ['Total Support', currency.format(Number(donorStats.total_support))],
          ['Gear Donated', Number(donorStats.gear_donated).toLocaleString('en-US')],
          ['Donors', Number(donorStats.total_donors).toLocaleString('en-US')],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <div className="text-2xl font-bold text-text-p">{value}</div>
            <div className="mt-1 text-sm text-text-s">{label}</div>
          </Card>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-col px-5 py-4">
          <h3 className="font-semibold text-text-p">Donor Contributions</h3>
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" disabled={saving} onClick={() => selectDonor('')}>Manage Donors</Btn>
            {!form && <Btn disabled={saving} onClick={() => openContribution()}>Add Contribution</Btn>}
          </div>
        </div>
        {form && (
          <form onSubmit={submitContribution} className="space-y-4 border-b border-border-col p-5">
            <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1">
                <label className="grid gap-1 text-sm font-medium">Donor
                  <SelectInput value={form.donorId} onChange={donorId => setForm({ ...form, donorId })} options={donorOptions} placeholder="Select a donor" />
                </label>
                <div><Btn variant="ghost" size="sm" onClick={() => selectDonor('')}>Register Donor</Btn></div>
              </div>
              <label className="grid content-start gap-1 text-sm font-medium">Contribution type
                <SelectInput value={form.type} onChange={type => setForm({ ...form, type: type as ContributionType })} options={contributionTypes.map(value => ({ label: value, value }))} />
              </label>
              <label className="grid gap-1 text-sm font-medium">Estimated value (USD)
                <TextInput value={form.value} onChange={value => setForm({ ...form, value })} placeholder="0.00" />
              </label>
              <label className="grid gap-1 text-sm font-medium">Gear item count
                <TextInput value={form.items} onChange={items => setForm({ ...form, items })} placeholder="0" />
              </label>
              <label className="grid gap-1 text-sm font-medium">Gift date
                <DateInput value={form.giftDate} onChange={giftDate => setForm({ ...form, giftDate })} min="1000-01-01" max="9999-12-31" />
              </label>
            </fieldset>
            {formError && <p role="alert" className="text-sm text-clay">{formError}</p>}
            <div className="flex flex-wrap gap-2">
              <Btn type="submit" disabled={saving}>{form.id ? 'Update Contribution' : 'Save Contribution'}</Btn>
              <Btn variant="secondary" disabled={saving} onClick={() => setForm(null)}>Cancel</Btn>
            </div>
          </form>
        )}
        {status && <p role="status" className="px-5 py-3 text-sm text-pine">{status}</p>}
        {contributions.length === 0 ? (
          <p className="p-5 text-sm text-text-s">No contributions have been recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-table-hd text-left text-xs text-text-s">
                  {['Donor', 'Type', 'Estimated value', 'Gear items', 'Gift date', 'Actions'].map(label => (
                    <th key={label} scope="col" className="px-5 py-3 font-medium">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-col">
                {contributions.map(entry => (
                  <tr key={entry.id}>
                    <th scope="row" className="px-5 py-3 text-left font-medium">{entry.donor_name}</th>
                    <td className="px-5 py-3">{entry.type}</td>
                    <td className="px-5 py-3">{currency.format(Number(entry.estimated_value))}</td>
                    <td className="px-5 py-3">{entry.gear_items}</td>
                    <td className="whitespace-nowrap px-5 py-3">{giftDateFormat.format(new Date(entry.gift_date.slice(0, 10) + 'T00:00:00Z'))}</td>
                    <td className="px-5 py-3">
                      <div className="flex gap-2">
                        <Btn variant="secondary" size="sm" disabled={saving} onClick={() => openContribution(entry)}>Edit</Btn>
                        <Btn variant="ghost" size="sm" disabled={saving} onClick={() => {
                          setDialogError('');
                          setDeletion({ kind: 'contribution', id: entry.id, name: entry.donor_name });
                        }}>Delete</Btn>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {donorForm && !deletion && (
        <Modal title="Manage Donors" onClose={() => { if (!saving) setDonorForm(null); }}>
          <form onSubmit={submitDonor} className="space-y-4">
            <fieldset disabled={saving} className="grid gap-4">
              {donors.length > 0 && (
                <label className="grid gap-1 text-sm font-medium">Donor
                  <SelectInput value={donorForm.id?.toString() ?? ''} onChange={selectDonor} options={donorOptions} placeholder="New donor" />
                </label>
              )}
              <label className="grid gap-1 text-sm font-medium">Donor name
                <TextInput value={donorForm.name} onChange={name => setDonorForm({ ...donorForm, name })} />
              </label>
              <label className="grid gap-1 text-sm font-medium">Donor type
                <SelectInput value={donorForm.type} onChange={type => setDonorForm({ ...donorForm, type: type as DonorType })} options={[
                  { label: 'Individual', value: 'individual' },
                  { label: 'Organization', value: 'organization' },
                ]} />
              </label>
            </fieldset>
            {dialogError && <p role="alert" className="text-sm text-clay">{dialogError}</p>}
            <div className="flex flex-wrap gap-2">
              <Btn type="submit" disabled={saving}>{donorForm.id ? 'Update Donor' : 'Register Donor'}</Btn>
              {donorForm.id !== null && (
                <Btn variant="destructive" disabled={saving} onClick={() => {
                  const donor = donors.find(entry => entry.id === donorForm.id);
                  if (!donor) return;
                  setDialogError('');
                  setDeletion({ kind: 'donor', id: donor.id, name: donor.name });
                }}>Delete Donor</Btn>
              )}
              <Btn variant="secondary" disabled={saving} onClick={() => setDonorForm(null)}>Cancel</Btn>
            </div>
          </form>
        </Modal>
      )}

      {deletion && (
        <Modal
          title={deletion.kind === 'donor' ? 'Delete Donor' : 'Delete Contribution'}
          onClose={() => { if (!saving) { setDeletion(null); setDialogError(''); } }}
          footer={
            <>
              <Btn variant="secondary" disabled={saving} onClick={() => { setDeletion(null); setDialogError(''); }}>Cancel</Btn>
              <Btn variant="destructive" disabled={saving} onClick={confirmDeletion}>Delete</Btn>
            </>
          }
        >
          <p className="text-sm text-text-p">
            {deletion.kind === 'donor' ? 'Delete ' + deletion.name + '?' : 'Delete the contribution from ' + deletion.name + '?'}
          </p>
          {dialogError && <p role="alert" className="mt-3 text-sm text-clay">{dialogError}</p>}
        </Modal>
      )}
    </div>
  );
}
