import React, { createContext, useCallback, useEffect, useState } from 'react';
import { useApp } from './AppContext';
import { useWorkspaceContext } from './WorkspaceContext';
import { getCompanySettings } from '../services/companySettingsService';
import { DASHBOARD_CARDS, MODULES } from '../config/companyModules';

const CompanyContext = createContext(null);

/**
 * CompanyProvider
 * ------------------------------------------------------------------
 * The active workspace's company settings (GET /api/company): profile,
 * company code, work policy, which modules are on and which dashboard
 * cards each role sees. Refetched when the workspace or the signed-in
 * user changes; Company Settings calls refresh() after saving.
 *
 * Until the settings load (or if they can't), every module and card is
 * treated as on, so a slow or failed request never hides the app.
 */
export const CompanyProvider = ({ children }) => {
  const { activeWorkspaceId } = useWorkspaceContext() || {};
  const userId = useApp()?.user?.id || null;
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!activeWorkspaceId || !userId) {
      setCompany(null);
      return;
    }
    setLoading(true);
    const { data, error } = await getCompanySettings();
    setCompany(error ? null : data);
    setLoading(false);
  }, [activeWorkspaceId, userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const isModuleOn = useCallback(
    (key) => {
      if (!key || !company) return true;
      return company.enabled_modules.includes(key);
    },
    [company]
  );

  const isCardVisible = useCallback(
    (role, cardId) => {
      const card = DASHBOARD_CARDS[role]?.cards.find((c) => c.id === cardId);
      if (card?.module && !isModuleOn(card.module)) return false;
      const hidden = company?.dashboard_hidden_cards?.[role] || [];
      return !hidden.includes(cardId);
    },
    [company, isModuleOn]
  );

  const value = {
    company,
    loading,
    refresh,
    isHeadAdmin: Boolean(company?.is_head_admin),
    isModuleOn,
    isCardVisible,
    modules: MODULES,
  };

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
};

export default CompanyContext;
