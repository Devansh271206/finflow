import { useCompany } from '../../context/companyHooks';

/** Who fills in a new joinee's employee details (docs/new-joinee-flow.md). */
export const DETAILS_OPTIONS = [
  { value: 'joiner', label: 'The new joinee fills them in' },
  { value: 'hr', label: 'HR fills them in' },
];

/** The company's default (Company → Work policy). */
export function useDefaultDetailsBy() {
  const { company } = useCompany();
  return company?.settings?.joiner_details === 'hr' ? 'hr' : 'joiner';
}
