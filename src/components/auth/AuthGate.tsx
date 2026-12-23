import React, { useLayoutEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  RefreshCw,
  Languages,
  AlertCircle,
} from 'lucide-react';
import { useFirebaseAuth } from '../../services/firebaseAuth.tsx';
import { useI18n } from '../../i18n/index.tsx';
import { LandingPage } from '../../pages/LandingPage.tsx';
import { LoginPage } from '../../pages/LoginPage.tsx';

export const AuthGate: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    firebaseUser,
    authBusy,
    authError,
    refreshEmailVerification,
    signIn,
    signOut,
    clearAuthError,
  } = useFirebaseAuth();
  const { locale, setLocale, availableLocales, t } = useI18n();

  const isAuthRoute =
    location.pathname === '/login' ||
    location.pathname === '/signin' ||
    location.pathname === '/signup' ||
    location.pathname === '/register';

  useLayoutEffect(() => {
    if (isAuthRoute) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [isAuthRoute]);

  const languageBar = (
    <div className="flex items-center justify-end gap-1.5">
      <Languages className="w-3.5 h-3.5 text-slate-400" />
      <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
        {availableLocales.map((loc) => (
          <button
            key={loc.code}
            type="button"
            onClick={() => setLocale(loc.code)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md min-h-[32px] transition ${
              locale === loc.code
                ? 'bg-white text-teal-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {loc.nativeName}
          </button>
        ))}
      </div>
    </div>
  );

  // Case 1: Signed in, but email is not verified by Google
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
          {languageBar}
          <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {t('auth.verifiedEmailTitle')}
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {t('auth.verifiedEmailBody', { email: firebaseUser.email || '' })}
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
              <button
                type="button"
                onClick={clearAuthError}
                className="font-semibold hover:underline shrink-0"
              >
                {t('shell.dismiss')}
              </button>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => void signIn()}
              disabled={authBusy}
              className="w-full px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition min-h-[44px]"
            >
              {authBusy ? t('nav.signingIn') : 'Sign in with Verified Google Account'}
            </button>

            <button
              type="button"
              onClick={() => void refreshEmailVerification()}
              disabled={authBusy}
              className="w-full px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition min-h-[44px]"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{t('auth.recheckSession')}</span>
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              disabled={authBusy}
              className="w-full px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl transition min-h-[44px]"
            >
              {t('nav.signOut')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isAuthRoute) {
    return (
      <LoginPage
        onBackToHome={() => {
          if (location.state?.fromLanding) navigate(-1);
          else navigate('/', { replace: true });
        }}
      />
    );
  }

  const openLogin = () => navigate('/login', { state: { fromLanding: location.pathname === '/' } });
  return <LandingPage onSignIn={openLogin} onGetStarted={openLogin} />;
};
