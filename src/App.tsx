import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { StoreProvider, useStore } from './hooks/useStore';
import { ToastProvider } from './hooks/useToast';
import { missingConfig } from './lib/config';
import { TabBar } from './components/TabBar';
import { InstallPrompt } from './components/InstallPrompt';
import { LoginPage, NewPasswordPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { JoinPage } from './pages/JoinPage';
import { NewPropertyPage } from './pages/NewPropertyPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ExpenseFormPage } from './pages/ExpenseFormPage';
import { RentPage } from './pages/RentPage';
import { SettlePage } from './pages/SettlePage';
import { SetupPage } from './pages/SetupPage';
import { MorePage } from './pages/MorePage';
import { CheckPage } from './pages/CheckPage';
import { SCREEN_ROUTES } from './routes';

// The importer is only needed once, so it loads on demand.
const ImportPage = lazy(() => import('./pages/ImportPage').then((m) => ({ default: m.ImportPage })));

export default function App() {
  if (missingConfig.length) return <MissingKeys />;
  return (
    <ToastProvider>
      <StoreProvider>
        <HashRouter>
          <Gate />
        </HashRouter>
      </StoreProvider>
    </ToastProvider>
  );
}

function Splash({ text = 'Loading…' }: { text?: string }) {
  return (
    <div className="center-screen">
      <div className="splash"><div className="logo" aria-hidden>🏠</div><p className="muted">{text}</p></div>
    </div>
  );
}

function Gate() {
  const { authReady, session, passwordRecovery, clearRecovery, propertiesReady, properties, data, loadError, reload } = useStore();
  const loc = useLocation();
  if (!authReady) return <Splash />;
  if (passwordRecovery) return <NewPasswordPage onDone={clearRecovery} />;
  if (!session) return <LoginPage />;
  if (!propertiesReady) return <Splash />;

  const lazyImport = (
    <Suspense fallback={<Splash />}>
      <ImportPage />
    </Suspense>
  );
  if (!properties.length) {
    return (
      <Routes>
        <Route path="/import" element={lazyImport} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/property/new" element={<NewPropertyPage />} />
        <Route path="*" element={loc.pathname === '/' ? <OnboardingPage /> : <Navigate to="/" replace />} />
      </Routes>
    );
  }
  if (!data) {
    if (loadError) {
      return (
        <div className="center-screen">
          <div className="login"><p className="error">{loadError}</p><button className="btn" onClick={reload}>Try again</button></div>
        </div>
      );
    }
    return <Splash text="Loading your property…" />;
  }

  const withTabs = (el: ReactNode) => (
    <>
      <div className="with-tabs">{el}</div>
      <TabBar />
    </>
  );
  return (
    <>
      <Routes>
        <Route path="/" element={withTabs(<DashboardPage />)} />
        <Route path="/expenses" element={withTabs(<ExpensesPage />)} />
        <Route path="/expenses/new" element={<ExpenseFormPage key="new" />} />
        <Route path="/expenses/:id" element={<ExpenseFormPage />} />
        <Route path="/rent" element={withTabs(<RentPage />)} />
        <Route path="/settle" element={withTabs(<SettlePage />)} />
        <Route path="/setup" element={withTabs(<SetupPage />)} />
        <Route path="/more" element={withTabs(<MorePage />)} />
        <Route path="/check" element={<CheckPage />} />
        <Route path="/import" element={lazyImport} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/property/new" element={<NewPropertyPage />} />
        {SCREEN_ROUTES.map((r) => <Route key={r.path} path={r.path} element={r.tabs ? withTabs(r.element) : r.element} />)}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <InstallPrompt />
    </>
  );
}

function MissingKeys() {
  return (
    <div className="center-screen">
      <div className="login">
        <div className="logo" aria-hidden>🔧</div>
        <h1>Almost there</h1>
        <p>The app needs its Supabase address and public key. Add these two GitHub repository secrets, then re-run the deploy:</p>
        <ul>{missingConfig.map((k) => <li key={k}><code>{k}</code></li>)}</ul>
        <p className="muted small">See the README, step 2.</p>
      </div>
    </div>
  );
}
