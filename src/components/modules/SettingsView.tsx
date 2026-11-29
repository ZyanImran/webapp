import React, { useEffect, useState } from 'react';
import { Save, Shield, Trash2, Upload, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { sanitizeImageUrl } from '../../lib/format';
import {
  deleteStaffInviteDoc,
  saveShopSettingsDoc,
  saveStaffInviteDoc,
  toggleStaffActiveDoc,
  updateStaffRoleDoc,
  uploadImageFile,
} from '../../services/firestoreService';
import type { UserProfile, UserRole } from '../../types';
import { ImageWithFallback } from '../ui/ImageWithFallback';

export function SettingsView() {
  const { user } = useAuth();
  const { settings, staffUsers, staffInvites } = useStoreData();
  const { notify, confirm } = useToast();

  const [shopName, setShopName] = useState(settings.shopName);
  const [shopAddress, setShopAddress] = useState(settings.shopAddress);
  const [contactNumber, setContactNumber] = useState(settings.contactNumber);
  const [email, setEmail] = useState(settings.email);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl);
  const [currency, setCurrency] = useState(settings.currency || 'BDT');
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol || '৳');
  const [timezone, setTimezone] = useState(settings.timezone || 'Asia/Dhaka');
  const [taxRate, setTaxRate] = useState(String(settings.taxRate ?? 5));
  const [taxLabel, setTaxLabel] = useState(settings.taxLabel || 'VAT');
  const [deliveryFee, setDeliveryFee] = useState(String(settings.deliveryFee ?? 60));
  const [freeDeliveryThreshold, setFreeDeliveryThreshold] = useState(
    String(settings.freeDeliveryThreshold ?? 1500)
  );
  const [invoiceFooter, setInvoiceFooter] = useState(settings.invoiceFooter || '');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Staff Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'manager' | 'cashier'>('cashier');
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    setShopName(settings.shopName);
    setShopAddress(settings.shopAddress);
    setContactNumber(settings.contactNumber);
    setEmail(settings.email);
    setLogoUrl(settings.logoUrl);
    setCurrency(settings.currency || 'BDT');
    setCurrencySymbol(settings.currencySymbol || '৳');
    setTimezone(settings.timezone || 'Asia/Dhaka');
    setTaxRate(String(settings.taxRate ?? 5));
    setTaxLabel(settings.taxLabel || 'VAT');
    setDeliveryFee(String(settings.deliveryFee ?? 60));
    setFreeDeliveryThreshold(String(settings.freeDeliveryThreshold ?? 1500));
    setInvoiceFooter(settings.invoiceFooter || '');
  }, [settings]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadImageFile(file, 'branding');
      setLogoUrl(url);
      notify('success', 'Logo uploaded', 'Save settings to apply the new shop logo.');
    } catch (err) {
      notify('error', 'Upload failed', extractErrorMessage(err));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const rateNum = Number(taxRate);
    if (!shopName.trim()) {
      notify('error', 'Shop name required', 'Enter your shop name.');
      return;
    }
    if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100) {
      notify('error', 'Invalid tax rate', 'Tax rate must be between 0 and 100.');
      return;
    }
    const cleanLogoUrl = sanitizeImageUrl(logoUrl);
    if (logoUrl.trim() && !cleanLogoUrl) {
      notify('error', 'Invalid logo URL', 'Logo URL must start with https://, http://, or /assets/.');
      return;
    }

    const feeNum = Number(deliveryFee || 0);
    const thresholdNum = Number(freeDeliveryThreshold || 0);
    if (!Number.isFinite(feeNum) || feeNum < 0 || !Number.isFinite(thresholdNum) || thresholdNum < 0) {
      notify('error', 'Invalid delivery fee', 'Delivery fee and threshold must be 0 or greater.');
      return;
    }

    setSavingSettings(true);
    try {
      await saveShopSettingsDoc({
        shopName: shopName.trim().slice(0, 120),
        shopAddress: shopAddress.trim().slice(0, 300),
        contactNumber: contactNumber.trim().slice(0, 40),
        email: email.trim().slice(0, 160),
        logoUrl: cleanLogoUrl.slice(0, 1000),
        currency: currency.trim().slice(0, 12) || 'BDT',
        currencySymbol: currencySymbol.trim().slice(0, 8) || '৳',
        timezone: timezone.trim().slice(0, 64) || 'Asia/Dhaka',
        taxRate: rateNum,
        taxLabel: taxLabel.trim().slice(0, 30) || 'VAT',
        deliveryFee: feeNum,
        freeDeliveryThreshold: thresholdNum,
        invoiceFooter: invoiceFooter.trim().slice(0, 300),
        updatedBy: user.uid,
      });
      notify('success', 'Settings saved', 'Shop profile, currency, and tax configuration updated.');
    } catch (err) {
      notify('error', 'Save failed', extractErrorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRoleChange = async (staff: UserProfile, newRole: UserRole) => {
    if (staff.uid === user?.uid && newRole !== 'admin') {
      notify('warning', 'Cannot demote yourself', 'Keep at least one active administrator.');
      return;
    }
    try {
      await updateStaffRoleDoc(staff.id, newRole);
      notify('success', 'Role updated', `${staff.displayName} is now ${newRole}.`);
    } catch (err) {
      notify('error', 'Update failed', extractErrorMessage(err));
    }
  };

  const handleToggleActive = async (staff: UserProfile) => {
    if (staff.uid === user?.uid) {
      notify('warning', 'Cannot deactivate self', 'You cannot disable your own active session.');
      return;
    }
    try {
      await toggleStaffActiveDoc(staff.id, !staff.isActive);
      notify(
        'success',
        staff.isActive ? 'Staff deactivated' : 'Staff activated',
        `${staff.displayName} access updated.`
      );
    } catch (err) {
      notify('error', 'Update failed', extractErrorMessage(err));
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const normalizedEmail = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      notify('error', 'Invalid email', 'Enter a valid staff email address.');
      return;
    }

    setInviting(true);
    try {
      await saveStaffInviteDoc(normalizedEmail, inviteRole, user.uid);
      setInviteEmail('');
      notify(
        'success',
        'Role pre-assigned',
        `${normalizedEmail} will automatically receive the ${inviteRole} role upon sign-in.`
      );
    } catch (err) {
      notify('error', 'Invite failed', extractErrorMessage(err));
    } finally {
      setInviting(false);
    }
  };

  const handleDeleteInvite = async (id: string) => {
    const ok = await confirm({
      title: 'Remove Role Assignment',
      message: `Remove pre-assigned role for ${id}?`,
      confirmLabel: 'Remove',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await deleteStaffInviteDoc(id);
      notify('success', 'Removed', `Pre-assignment for ${id} removed.`);
    } catch (err) {
      notify('error', 'Failed', extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Shop Profile & Billing Settings */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="mb-5 pb-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Shop Profile, Currency &amp; Tax Settings
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Printed on customer invoices and used across POS calculations.
          </p>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <ImageWithFallback
              src={logoUrl}
              alt={shopName}
              className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
              fallbackClassName="w-16 h-16 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0"
            />
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shop Logo (Upload or URL)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={1000}
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingLogo}
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shop Name *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Number</label>
              <input
                type="text"
                maxLength={40}
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shop Email</label>
              <input
                type="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Asia/Dhaka">Asia/Dhaka (BST, UTC+6)</option>
                <option value="UTC">UTC</option>
                <option value="Asia/Kolkata">Asia/Kolkata</option>
                <option value="Asia/Singapore">Asia/Singapore</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Shop Address</label>
              <input
                type="text"
                maxLength={300}
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency Code</label>
                <input
                  type="text"
                  maxLength={12}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Symbol</label>
                <input
                  type="text"
                  maxLength={8}
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tax Label</label>
                <input
                  type="text"
                  maxLength={30}
                  value={taxLabel}
                  onChange={(e) => setTaxLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tax Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Delivery Fee ({currencySymbol || '৳'})
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Free Delivery Threshold ({currencySymbol || '৳'})
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={freeDeliveryThreshold}
                  onChange={(e) => setFreeDeliveryThreshold(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Footer Message</label>
              <input
                type="text"
                maxLength={300}
                value={invoiceFooter}
                onChange={(e) => setInvoiceFooter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingSettings || uploadingLogo}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Staff & Role Access Control (RBAC) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-700" />
              Staff Accounts &amp; Role Permissions
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enforced server-side via Cloud Firestore Security Rules.
            </p>
          </div>
        </div>

        {/* Pre-assign Role by Email */}
        <form onSubmit={handleCreateInvite} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="Pre-assign role for staff email (e.g. manager@shop.com)"
            className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as 'admin' | 'manager' | 'cashier')}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="cashier">Cashier</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="submit"
            disabled={inviting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            {inviting ? 'Assigning...' : 'Pre-Assign Role'}
          </button>
        </form>

        {staffInvites.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              Pending Pre-Assigned Emails
            </div>
            <div className="divide-y divide-slate-100 text-sm">
              {staffInvites.map((inv) => (
                <div key={inv.id} className="px-4 py-2.5 flex items-center justify-between">
                  <div className="text-xs">
                    <span className="font-medium text-slate-900">{inv.email}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="capitalize text-emerald-700 font-medium">{inv.role}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteInvite(inv.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Remove invite"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active Staff Directory */}
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Staff Member</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffUsers.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{st.displayName}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{st.email}</td>
                    <td className="py-2.5 px-4">
                      <select
                        value={st.role}
                        onChange={(e) => handleRoleChange(st, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-white"
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="cashier">Cashier</option>
                        <option value="customer">Customer</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      {st.isActive ? (
                        <span className="text-emerald-700">Active</span>
                      ) : (
                        <span className="text-red-700">Inactive</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={st.uid === user?.uid}
                        onClick={() => handleToggleActive(st)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md"
                      >
                        {st.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
