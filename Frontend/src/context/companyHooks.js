import { useContext } from 'react';
import CompanyContext from './CompanyContext';

/** The active company's settings and helpers (see CompanyContext.jsx). */
export const useCompany = () => useContext(CompanyContext) || {
  company: null,
  isHeadAdmin: false,
  isModuleOn: () => true,
  isCardVisible: () => true,
  refresh: () => {},
};

/** For dashboards: `const show = useDashboardCards('executive'); show('kpis')`. */
export function useDashboardCards(role) {
  const { isCardVisible } = useCompany();
  return (cardId) => isCardVisible(role, cardId);
}

