import React from 'react';
import { Navigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import usePlatformAdmin from '../../hooks/usePlatformAdmin';
import PlatformAdminLayout from '../../layouts/PlatformAdminLayout';

/**
 * Platform Protected Route
 * ------------------------------------------------------------------
 * Mirrors App.jsx's existing `ProtectedRoute` (auth check -> layout
 * wrap) but adds the platform-admin gate on top, and wraps children in
 * PlatformAdminLayout instead of DashboardLayout — the two nav trees
 * must never mix (PRD: "Never mix Platform pages with Organization
 * pages").
 *
 * There is no `is_platform_admin` flag on the Supabase auth session
 * itself (AppContext.jsx's `user` is built purely from
 * session.user.user_metadata — see that file — and platform-admin
 * status lives in the `profiles` table instead, checked server-side by
 * requirePlatformAdmin middleware). usePlatformAdmin asks
 * GET /api/platform/me; the server still checks the flag on every
 * platform request, so this only decides where to route.
 */
export function PlatformProtectedRoute({ children }) {
  const { user, authReady } = useApp();
  const { isPlatformAdmin, checking } = usePlatformAdmin();

  if (!authReady) return null;
  if (!user?.isAuthenticated) return <Navigate to="/login" replace />;
  if (checking) return null;
  if (!isPlatformAdmin) return <Navigate to="/dashboard" replace />;

  return <PlatformAdminLayout>{children}</PlatformAdminLayout>;
}

export default PlatformProtectedRoute;
