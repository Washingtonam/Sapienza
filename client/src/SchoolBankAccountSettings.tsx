import { useEffect, useState } from 'react';
import { saveSchoolBankAccount, type SchoolSettings } from './api';

export function SchoolBankAccountSettings({ settings, onSettingsChange }: { settings: SchoolSettings; onSettingsChange: (settings: SchoolSettings) => void }) {
  const [bankName, setBankName] = useState(settings.bankName ?? '');
  const [bankAccountName, setBankAccountName] = useState(settings.bankAccountName ?? '');
  const [bankAccountNumber, setBankAccountNumber] = useState(settings.bankAccountNumber ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setBankName(settings.bankName ?? '');
    setBankAccountName(settings.bankAccountName ?? '');
    setBankAccountNumber(settings.bankAccountNumber ?? '');
  }, [settings.bankName, settings.bankAccountName, settings.bankAccountNumber]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await saveSchoolBankAccount({ bankName, bankAccountName, bankAccountNumber });
      onSettingsChange(result.settings);
      setNotice('School bank details saved. They will appear on invoices and in the family fees view.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save school bank details');
    } finally {
      setSaving(false);
    }
  }

  return <section className="bursar-workspace">
    <div className="bursar-heading"><div><small>SUPER ADMIN SETTINGS</small><h2>School bank details</h2></div></div>
    <p className="muted">These details are shown to families on approved invoices. Verify them carefully before saving.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="bursar-notice" role="status">{notice}</p>}
    <form className="bursar-form" onSubmit={(event) => void submit(event)}>
      <label>Bank name<input value={bankName} onChange={(event) => setBankName(event.target.value)} autoComplete="organization" maxLength={120} required /></label>
      <label>Account name<input value={bankAccountName} onChange={(event) => setBankAccountName(event.target.value)} maxLength={120} required /></label>
      <label>Account number<input value={bankAccountNumber} onChange={(event) => setBankAccountNumber(event.target.value)} inputMode="text" maxLength={34} autoComplete="off" required /></label>
      <button className="primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save bank details'}</button>
    </form>
  </section>;
}
