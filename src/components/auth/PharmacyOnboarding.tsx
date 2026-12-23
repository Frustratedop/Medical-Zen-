import React, { useRef, useState } from 'react';
import { Store, LogOut, AlertCircle, Download, ShieldCheck } from 'lucide-react';
import { usePharmacy } from '../../services/store.tsx';
import { useFirebaseAuth } from '../../services/firebaseAuth.tsx';
import { useI18n } from '../../i18n/index.tsx';
import { isValidGstin, isValidPincode } from '../../domain/rules.ts';
import { BackendCallError } from '../../domain/callableErrors.ts';

export const PharmacyOnboarding: React.FC = () => {
  const {
    currentUser,
    createPharmacy,
    legacySessionSummary,
    exportLegacySession,
    clearLegacySession,
  } = usePharmacy();
  const { signOut } = useFirebaseAuth();
  const { t } = useI18n();

  const [name, setName] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [drugLicenceNo, setDrugLicenceNo] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('MZ');

  const [submitting, setSubmitting] = useState(false);
  const [createdRedirecting, setCreatedRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorMeta, setErrorMeta] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const requestIdRef = useRef<string | null>(null);

  const getOrCreateRequestId = () => {
    if (!requestIdRef.current) {
      requestIdRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '')
          : `req_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    }
    return requestIdRef.current;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || createdRedirecting) return;
    setError(null);
    setErrorMeta(null);

    const cleanName = name.trim();
    const cleanAddress = addressLine.trim();
    const cleanCity = city.trim();
    const cleanState = state.trim();
    const cleanPincode = pincode.trim();
    const cleanPhone = phone.trim().replace(/\s+/g, '');
    const cleanGstin = gstin.trim().toUpperCase();
    const cleanDl = drugLicenceNo.trim();
    const cleanPrefix = invoicePrefix.trim().toUpperCase();

    if (cleanName.length < 2 || cleanName.length > 100) {
      setError('Enter a valid pharmacy name (2 to 100 characters).');
      return;
    }
    if (cleanAddress.length < 3 || cleanAddress.length > 200) {
      setError('Enter a valid street address (3 to 200 characters).');
      return;
    }
    if (cleanCity.length < 2 || cleanCity.length > 50) {
      setError('Enter a valid city name (2 to 50 characters).');
      return;
    }
    if (cleanState.length < 2 || cleanState.length > 50) {
      setError('Enter a valid state name (2 to 50 characters).');
      return;
    }
    if (!isValidPincode(cleanPincode)) {
      setError('Enter a valid 6-digit Indian pincode.');
      return;
    }
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      setError('Enter a valid contact phone number (10 to 15 digits).');
      return;
    }
    if (cleanGstin && !isValidGstin(cleanGstin)) {
      setError('GSTIN must be a valid 15-character format or left blank.');
      return;
    }
    if (cleanDl.length > 50) {
      setError('Drug Licence No. must be 50 characters or fewer.');
      return;
    }
    if (!/^[A-Z]{2,6}$/.test(cleanPrefix)) {
      setError('Invoice prefix must be 2 to 6 uppercase letters (e.g., MZ).');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await createPharmacy({
        name: cleanName,
        addressLine: cleanAddress,
        city: cleanCity,
        state: cleanState,
        pincode: cleanPincode,
        phone: cleanPhone,
        gstin: cleanGstin || null,
        drugLicenceNo: cleanDl || null,
        invoicePrefix: cleanPrefix,
        requestId: getOrCreateRequestId(),
      } as any);
      requestIdRef.current = null;
      setCreatedRedirecting(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to register pharmacy.');
      if (err instanceof BackendCallError && err.diagnostics) {
        const parts = [`Code: ${err.code}`, `Function: ${err.diagnostics.functionName}`];
        if (err.diagnostics.region) parts.push(`Region: ${err.diagnostics.region}`);
        if (err.diagnostics.projectId) parts.push(`Project: ${err.diagnostics.projectId}`);
        setErrorMeta(parts.join(' • '));
      }
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl p-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">{t('onboarding.title')}</h1>
              <p className="text-xs text-slate-500">
                {t('onboarding.signedInAs', { email: currentUser?.email || '' })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 min-h-[44px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('nav.signOut')}</span>
          </button>
        </div>

        <div className="bg-teal-50/70 border border-teal-200 rounded-2xl p-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-teal-950">Single-Owner Pharmacy Workspace</p>
            <p className="text-xs text-teal-900/80 leading-relaxed">
              Every Medical Zen store is bound directly to its verified Pharmacy Owner account. Staff invitations and secondary staff accounts are disabled.
            </p>
          </div>
        </div>

        {legacySessionSummary.hasData && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
            <p className="text-xs font-bold text-amber-900">
              Legacy Browser Session Data Detected ({legacySessionSummary.productsCount} products,{' '}
              {legacySessionSummary.batchesCount} batches)
            </p>
            <p className="text-xs text-amber-800">
              Create or join your cloud pharmacy first, then you can import or export your previous session records from Settings.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={exportLegacySession}
                className="px-3 py-1.5 bg-amber-900 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 min-h-[36px]"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON Backup
              </button>
              <button
                type="button"
                onClick={clearLegacySession}
                className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 text-xs font-semibold rounded-lg min-h-[36px]"
              >
                Dismiss Legacy Cache
              </button>
            </div>
          </div>
        )}

        {/* Create New Pharmacy Form */}
        <form
          noValidate
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">{t('onboarding.registerTitle')}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('onboarding.registerDesc')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pharmacy Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Shree Sai Medical & General Stores"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Street Address *
              </label>
              <input
                type="text"
                required
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="Shop No, Building, Road"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">City *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mumbai"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">State *</label>
              <input
                type="text"
                required
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="Maharashtra"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                6-Digit Pincode *
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="400053"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Phone *
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9820012345"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GSTIN (Optional)
              </label>
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="27AABCU9603R1ZM"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Drug Licence No. (Optional)
              </label>
              <input
                type="text"
                value={drugLicenceNo}
                onChange={(e) => setDrugLicenceNo(e.target.value)}
                placeholder="MH-MZ-2026-..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Invoice Prefix (2-6 letters) *
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                placeholder="MZ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 uppercase"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="leading-relaxed">{error}</p>
                {errorMeta && (
                  <p className="text-[11px] font-mono text-rose-700/90 break-all">{errorMeta}</p>
                )}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || createdRedirecting}
            className="w-full py-3 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-xs transition min-h-[44px]"
          >
            {createdRedirecting
              ? 'Opening Your Pharmacy...'
              : submitting
                ? 'Creating Cloud Pharmacy...'
                : 'Create Pharmacy & Start'}
          </button>
        </form>
      </div>
    </div>
  );
};
