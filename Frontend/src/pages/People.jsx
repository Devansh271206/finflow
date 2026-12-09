import React, { lazy } from 'react';
import TabbedPage from '../components/TabbedPage';
import { usePermissionContext } from '../context/PermissionContext';
import { useCompany } from '../context/companyHooks';
import { PEOPLE_TABS, allowedTabs } from '../config/navigation';

const Employees = lazy(() => import('./Employees'));
const Departments = lazy(() => import('./Departments'));
const TeamManagement = lazy(() => import('./TeamManagement'));

const RENDER = {
  employees: () => <Employees />,
  departments: () => <Departments />,
  access: () => <TeamManagement />,
};

// People: employee records, departments, and who can log in with which role.
export default function People() {
  const can = usePermissionContext()?.can || (() => false);
  const { isModuleOn } = useCompany();
  const tabs = allowedTabs(PEOPLE_TABS, can, isModuleOn).map((t) => ({ ...t, render: RENDER[t.key] }));
  return <TabbedPage tabs={tabs} />;
}
