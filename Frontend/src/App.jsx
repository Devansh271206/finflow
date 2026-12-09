import React, { Component, Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { PermissionProvider } from './context/PermissionContext';
import { DepartmentProvider } from './context/DepartmentContext';
import { EmployeeProvider } from './context/EmployeeContext';
import DashboardLayout from './layouts/DashboardLayout';
import { CompanyProvider } from './context/CompanyContext';
import CompanyGate from './components/auth/CompanyGate';
import PlatformProtectedRoute from './components/auth/PlatformProtectedRoute';

// Pages: each one is its own download (React.lazy), so the first visit
// doesn't fetch the code for all 30+ pages. Login stays in the main bundle.
// Once the app is up, the rest are fetched in the background
// (preloadPages), so clicking to another page doesn't wait for its code.
const pageLoaders = [];
function page(loader) {
  pageLoaders.push(loader);
  return lazy(loader);
}
function preloadPages() {
  pageLoaders.forEach((load) => load().catch(() => {}));
}
import Login from './pages/Login';
const Register = page(() => import('./pages/Register'));
const ForgotPassword = page(() => import('./pages/ForgotPassword'));
const ResetPassword = page(() => import('./pages/ResetPassword'));
const OnboardingWizard = page(() => import('./pages/onboarding/OnboardingWizard'));
const InviteJoin = page(() => import('./pages/InviteJoin'));
const JoinCompany = page(() => import('./pages/JoinCompany'));
const Welcome = page(() => import('./pages/Welcome'));
const Dashboard = page(() => import('./pages/Dashboard'));
const Transactions = page(() => import('./pages/Transactions'));
const Budgets = page(() => import('./pages/Budgets'));
const Analytics = page(() => import('./pages/Analytics'));
const Goals = page(() => import('./pages/Goals'));
const Profile = page(() => import('./pages/Profile'));
const Settings = page(() => import('./pages/Settings'));
const CompanySettings = page(() => import('./pages/CompanySettings'));
const Departments = page(() => import('./pages/Departments'));
const TeamManagement = page(() => import('./pages/TeamManagement'));
const Employees = page(() => import('./pages/Employees'));
const EmployeeDetails = page(() => import('./pages/EmployeeDetails'));
const EmployeePortal = page(() => import('./pages/portal/EmployeePortal'));
const Vendors = page(() => import('./pages/Vendors'));
const Payroll = page(() => import('./pages/Payroll'));
const LeaveRequests = page(() => import('./pages/LeaveRequests'));
const LeaveApprovals = page(() => import('./pages/LeaveApprovals'));
const Calendar = page(() => import('./pages/Calendar'));
const NotificationCenter = page(() => import('./pages/NotificationCenter'));
const ActivityFeed = page(() => import('./pages/ActivityFeed'));
const ReportsHub = page(() => import('./pages/reports/ReportsHub'));
const ReportViewer = page(() => import('./pages/reports/ReportViewer'));
const PlatformDashboard = page(() => import('./pages/platform/PlatformDashboard'));
const Organizations = page(() => import('./pages/platform/Organizations'));
const OrganizationDetail = page(() => import('./pages/platform/OrganizationDetail'));
const PlatformAnalytics = page(() => import('./pages/platform/PlatformAnalytics'));
const PlatformSettings = page(() => import('./pages/platform/PlatformSettings'));

// Protected Route Wrapper
const ProtectedRoute = ({ children }) => {
  const { user, authReady } = useApp();

  if (!authReady) {
    return null;
  }

  if (!user?.isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <CompanyGate>
      <DashboardLayout>{children}</DashboardLayout>
    </CompanyGate>
  );
};

// Shown inside the layout while a page's code downloads.
const PageLoading = () => (
  <div className="flex items-center justify-center py-24" role="status" aria-label="Loading page">
    <div className="h-7 w-7 rounded-full border-2 border-[#10b981]/30 border-t-[#10b981] animate-spin" />
  </div>
);

// Animated Page Transition Wrapper
const PageTransition = ({ children }) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.35, ease: 'easeInOut' }}
    >
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </motion.div>
  );
};

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error.message || 'Something went wrong.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#020617] text-white flex items-center justify-center p-6">
          <div className="max-w-md rounded-3xl border border-rose-500/20 bg-[#111827] p-8 text-center">
            <h1 className="text-xl font-bold">We hit an unexpected issue.</h1>
            <p className="mt-2 text-sm text-slate-400">Please refresh the page or return to the dashboard.</p>
            <p className="mt-4 text-xs text-rose-300">{this.state.message}</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const AnimatedRoutes = () => {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        {/* Auth routes */}
        <Route path="/login" element={<PageTransition><Login /></PageTransition>} />
        <Route path="/register" element={<PageTransition><Register /></PageTransition>} />
        <Route path="/forgot-password" element={<PageTransition><ForgotPassword /></PageTransition>} />
        <Route path="/reset-password" element={<PageTransition><ResetPassword /></PageTransition>} />
        <Route path="/onboarding" element={<PageTransition><OnboardingWizard /></PageTransition>} />
        {/* Workspace invitation accept page — public; handles auth internally */}
        <Route path="/invite" element={<PageTransition><InviteJoin /></PageTransition>} />
        {/* New joinee: join an existing company by code, or create an account for an invite */}
        <Route path="/join" element={<PageTransition><JoinCompany /></PageTransition>} />
        {/* Signed in but in no company yet: create one or join one (Welcome checks auth itself) */}
        <Route path="/welcome" element={<PageTransition><Welcome /></PageTransition>} />

        {/* Dashboard layouts */}
        <Route path="/dashboard" element={
          <ProtectedRoute>
            <PageTransition><Dashboard /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/transactions" element={
          <ProtectedRoute>
            <PageTransition><Transactions /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/budgets" element={
          <ProtectedRoute>
            <PageTransition><Budgets /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/analytics" element={
          <ProtectedRoute>
            <PageTransition><Analytics /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/goals" element={
          <ProtectedRoute>
            <PageTransition><Goals /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/departments" element={
          <ProtectedRoute>
            <PageTransition><Departments /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/team" element={
          <ProtectedRoute>
            <PageTransition><TeamManagement /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/employees" element={
          <ProtectedRoute>
            <PageTransition><Employees /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/employees/:id" element={
          <ProtectedRoute>
            <PageTransition><EmployeeDetails /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/portal" element={
          <ProtectedRoute>
            <PageTransition><EmployeePortal /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/vendors" element={
          <ProtectedRoute>
            <PageTransition><Vendors /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/payroll" element={
          <ProtectedRoute>
            <PageTransition><Payroll /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/leave-requests" element={
          <ProtectedRoute>
            <PageTransition><LeaveRequests /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/leave-approvals" element={
          <ProtectedRoute>
            <PageTransition><LeaveApprovals /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/calendar" element={
          <ProtectedRoute>
            <PageTransition><Calendar /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/notifications" element={
          <ProtectedRoute>
            <PageTransition><NotificationCenter /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/activity" element={
          <ProtectedRoute>
            <PageTransition><ActivityFeed /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/reports" element={
          <ProtectedRoute>
            <PageTransition><ReportsHub /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/reports/:reportId" element={
          <ProtectedRoute>
            <PageTransition><ReportViewer /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/profile" element={
          <ProtectedRoute>
            <PageTransition><Profile /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/company" element={
          <ProtectedRoute>
            <PageTransition><CompanySettings /></PageTransition>
          </ProtectedRoute>
        } />
        <Route path="/settings" element={
          <ProtectedRoute>
            <PageTransition><Settings /></PageTransition>
          </ProtectedRoute>
        } />

        {/* Platform Administration — separate route tree, separate guard
            (PlatformProtectedRoute, not ProtectedRoute), separate layout
            (PlatformAdminLayout, not DashboardLayout). Never nested
            under or mixed with the routes above. */}
        <Route path="/platform" element={
          <PlatformProtectedRoute>
            <PageTransition><PlatformDashboard /></PageTransition>
          </PlatformProtectedRoute>
        } />
        <Route path="/platform/organizations" element={
          <PlatformProtectedRoute>
            <PageTransition><Organizations /></PageTransition>
          </PlatformProtectedRoute>
        } />
        <Route path="/platform/organizations/:id" element={
          <PlatformProtectedRoute>
            <PageTransition><OrganizationDetail /></PageTransition>
          </PlatformProtectedRoute>
        } />
        <Route path="/platform/analytics" element={
          <PlatformProtectedRoute>
            <PageTransition><PlatformAnalytics /></PageTransition>
          </PlatformProtectedRoute>
        } />
        <Route path="/platform/settings" element={
          <PlatformProtectedRoute>
            <PageTransition><PlatformSettings /></PageTransition>
          </PlatformProtectedRoute>
        } />

        {/* Fallbacks */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AnimatePresence>
  );
};

function App() {
  useEffect(() => {
    const timer = setTimeout(preloadPages, 2000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceProvider>
          <PermissionProvider>
            <CompanyProvider>
            <DepartmentProvider>
              <EmployeeProvider>
                <BrowserRouter>
                  <AnimatedRoutes />
                </BrowserRouter>
              </EmployeeProvider>
            </DepartmentProvider>
            </CompanyProvider>
          </PermissionProvider>
        </WorkspaceProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;