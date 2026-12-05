import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useWorkspaceContext } from "./WorkspaceContext";
import { getSelfEmployee, listEmployees } from "../services/employeeService";
import { useApp } from "./AppContext";
import { usePermissionContext } from "./PermissionContext";
import { useCompany } from "./companyHooks";

// The API caps list pages at 100 rows.
const PICKER_PAGE_SIZE = 100;

const EmployeeContext = createContext();

export const EmployeeProvider = ({ children }) => {
  const { activeWorkspaceId } = useWorkspaceContext() || {};
  // Reload when a different user signs in, and only ask for the employee
  // list when this user may read it and the Employees module is on (it
  // used to 403 on every page load for everyone else).
  const userId = useApp()?.user?.id || null;
  const { can, loading: permissionsLoading } = usePermissionContext() || {};
  const { isModuleOn } = useCompany();
  const canListEmployees = !permissionsLoading && Boolean(can?.("employees.read")) && isModuleOn("employees");
  
  // selfEmployee holds the current user's profile for the active workspace
  const [selfEmployee, setSelfEmployee] = useState(null);
  const [selfLoading, setSelfLoading] = useState(true);

  // activeEmployees holds a lightweight list of active employees for picker dropdowns
  const [activeEmployees, setActiveEmployees] = useState([]);
  const [listLoading, setListLoading] = useState(false);

  const refreshSelf = useCallback(async () => {
    if (!activeWorkspaceId) {
      setSelfEmployee(null);
      setSelfLoading(false);
      return;
    }
    setSelfLoading(true);
    const { data, error } = await getSelfEmployee();
    if (!error) {
      setSelfEmployee(data);
    } else {
      setSelfEmployee(null);
    }
    setSelfLoading(false);
  }, [activeWorkspaceId]);

  const refreshActiveEmployees = useCallback(async () => {
    if (!activeWorkspaceId || !canListEmployees) {
      setActiveEmployees([]);
      return;
    }
    setListLoading(true);
    // Active employees for dropdown pickers
    const { data, error } = await listEmployees({ status: 'active', pageSize: PICKER_PAGE_SIZE });
    if (!error && data?.items) {
      setActiveEmployees(data.items);
    } else {
      setActiveEmployees([]);
    }
    setListLoading(false);
  }, [activeWorkspaceId, canListEmployees]);

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      if (!activeWorkspaceId) {
        setSelfEmployee(null);
        setActiveEmployees([]);
        setSelfLoading(false);
        return;
      }
      
      setSelfLoading(true);
      setListLoading(true);

      const [selfRes, listRes] = await Promise.all([
        getSelfEmployee(),
        canListEmployees
          ? listEmployees({ status: 'active', pageSize: PICKER_PAGE_SIZE })
          : Promise.resolve({ data: { items: [] }, error: null }),
      ]);

      if (!cancelled) {
        setSelfEmployee(!selfRes.error ? selfRes.data : null);
        setActiveEmployees(!listRes.error && listRes.data?.items ? listRes.data.items : []);
        setSelfLoading(false);
        setListLoading(false);
      }
    }

    loadAll();

    return () => {
      cancelled = true;
    };
  }, [activeWorkspaceId, userId, canListEmployees]);

  const value = {
    selfEmployee,
    selfLoading,
    refreshSelf,
    activeEmployees,
    listLoading,
    refreshActiveEmployees,
  };

  return (
    <EmployeeContext.Provider value={value}>
      {children}
    </EmployeeContext.Provider>
  );
};

export const useEmployeeContext = () => useContext(EmployeeContext);

export default EmployeeContext;
