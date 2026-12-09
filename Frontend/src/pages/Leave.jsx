import React, { lazy } from 'react';
import TabbedPage from '../components/TabbedPage';
import { usePermissionContext } from '../context/PermissionContext';
import { useCompany } from '../context/companyHooks';
import { LEAVE_TABS, allowedTabs } from '../config/navigation';

const LeaveRequests = lazy(() => import('./LeaveRequests'));
const LeaveApprovals = lazy(() => import('./LeaveApprovals'));

const RENDER = {
  mine: () => <LeaveRequests />,
  approvals: () => <LeaveApprovals />,
};

// Leave: your own requests and balances, plus approvals for approvers.
export default function Leave() {
  const can = usePermissionContext()?.can || (() => false);
  const { isModuleOn } = useCompany();
  const tabs = allowedTabs(LEAVE_TABS, can, isModuleOn).map((t) => ({ ...t, render: RENDER[t.key] }));
  return <TabbedPage tabs={tabs} />;
}
