import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import { LanguageProvider } from './context/LanguageContext'
import { NotifyProvider } from './context/NotifyContext'
import { AuthScreen }    from './components/AuthScreen'
import { Onboarding }    from './components/Onboarding'
import { Layout }        from './components/Layout'
import { Dashboard }     from './components/Dashboard'
import { WorkerView }        from './components/WorkerView'
import { CustomerView }      from './components/CustomerView'
import { MaintenancePage }   from './components/MaintenancePage'
import { RefreshCw }     from 'lucide-react'

// Owner-only pages + landing: split out so the customer tracking page and
// dashboard load fast on mobile data
const InventoryPage    = lazy(() => import('./components/InventoryPage').then(m => ({ default: m.InventoryPage })))
const WorkersPage      = lazy(() => import('./components/WorkersPage').then(m => ({ default: m.WorkersPage })))
const LandingPage      = lazy(() => import('./components/LandingPage').then(m => ({ default: m.LandingPage })))
const WorkshopSettings = lazy(() => import('./components/WorkshopSettings').then(m => ({ default: m.WorkshopSettings })))
const FinancePage      = lazy(() => import('./components/FinancePage').then(m => ({ default: m.FinancePage })))
const PayrollPage      = lazy(() => import('./components/PayrollPage').then(m => ({ default: m.PayrollPage })))
const QuotationsPage   = lazy(() => import('./components/QuotationsPage').then(m => ({ default: m.QuotationsPage })))
const LeadsPage        = lazy(() => import('./components/LeadsPage').then(m => ({ default: m.LeadsPage })))
const EnquiryPage      = lazy(() => import('./components/EnquiryPage').then(m => ({ default: m.EnquiryPage })))
const GuidePage        = lazy(() => import('./components/GuidePage').then(m => ({ default: m.GuidePage })))
const LegalPage        = lazy(() => import('./components/LegalPage').then(m => ({ default: m.LegalPage })))

const MAINTENANCE = import.meta.env.VITE_MAINTENANCE === 'true'

function Spinner() {
  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center">
      <RefreshCw className="w-6 h-6 text-mute animate-spin" />
    </div>
  )
}

function AppRoutes() {
  const { user, workshop, role, loading } = useApp()
  if (loading) return <Spinner />

  return (
    <Suspense fallback={<Spinner />}>
    <Routes>
      {/* Always-public: customer status page per workshop */}
      <Route path="/w/:slug" element={<CustomerView />} />
      {/* Always-public: ask that workshop for a price */}
      <Route path="/w/:slug/tanya" element={<EnquiryPage />} />

      {/* Always-public: Privacy Notice and Terms of Service (BM / EN) */}
      <Route path="/privasi" element={<LegalPage kind="privacy" />} />
      <Route path="/terma"   element={<LegalPage kind="terms" />} />
      <Route path="/privacy" element={<Navigate to="/privasi" replace />} />
      <Route path="/terms"   element={<Navigate to="/terma" replace />} />

      {/* Landing page — show when not logged in, redirect when logged in */}
      <Route path="/" element={!user ? <LandingPage /> : <Navigate to="/dashboard" replace />} />

      {/* Auth pages redirect away if already logged in */}
      <Route path="/login"    element={!user ? <AuthScreen /> : <Navigate to="/dashboard" replace />} />
      <Route path="/register" element={!user ? <AuthScreen /> : <Navigate to="/dashboard" replace />} />

      {/* Not logged in */}
      {!user && <Route path="*" element={<Navigate to="/login" replace />} />}

      {/* Logged in, no workshop yet → onboarding */}
      {user && !workshop && (
        <>
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="*" element={<Navigate to="/onboarding" replace />} />
        </>
      )}

      {/* Worker: read-only job sheet */}
      {user && workshop && role === 'worker' && (
        <Route path="*" element={<WorkerView />} />
      )}

      {/* Owner: full dashboard */}
      {user && workshop && role === 'owner' && (
        <>
          <Route path="/dashboard" element={<Layout><Dashboard /></Layout>} />
          <Route path="/leads" element={<Layout><LeadsPage /></Layout>} />
          <Route path="/quotations" element={<Layout><QuotationsPage /></Layout>} />
          <Route path="/inventory" element={<Layout><InventoryPage /></Layout>} />
          <Route path="/finance"   element={<Layout><FinancePage /></Layout>} />
          <Route path="/workers"   element={<Layout><WorkersPage /></Layout>} />
          <Route path="/payroll"   element={<Layout><PayrollPage /></Layout>} />
          <Route path="/settings"  element={<Layout><WorkshopSettings /></Layout>} />
          <Route path="/guide"     element={<Layout><GuidePage /></Layout>} />
          <Route path="*"          element={<Navigate to="/dashboard" replace />} />
        </>
      )}
    </Routes>
    </Suspense>
  )
}

export default function App() {
  if (MAINTENANCE) return <MaintenancePage />
  return (
    <BrowserRouter>
      <LanguageProvider>
        <NotifyProvider>
          <AppProvider>
            <AppRoutes />
          </AppProvider>
        </NotifyProvider>
      </LanguageProvider>
    </BrowserRouter>
  )
}
