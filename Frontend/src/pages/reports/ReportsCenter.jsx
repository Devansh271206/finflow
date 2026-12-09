import React, { lazy } from 'react';
import TabbedPage from '../../components/TabbedPage';
import { usePermissionContext } from '../../context/PermissionContext';
import { useCompany } from '../../context/companyHooks';
import { REPORT_TABS, allowedTabs } from '../../config/navigation';

const ReportsHub = lazy(() => import('./ReportsHub'));
const Analytics = lazy(() => import('../Analytics'));

const RENDER = {
  reports: () => <ReportsHub />,
  charts: () => <Analytics />,
};

// Reports: downloadable reports, plus spending charts (Analytics module).
export default function ReportsCenter() {
  const can = usePermissionContext()?.can || (() => false);
  const { isModuleOn } = useCompany();
  const tabs = allowedTabs(REPORT_TABS, can, isModuleOn).map((t) => ({ ...t, render: RENDER[t.key] }));
  // Nothing allowed: fall back to the hub, which explains it.
  return <TabbedPage tabs={tabs.length ? tabs : [{ key: 'reports', label: 'Reports', render: RENDER.reports }]} />;
}
