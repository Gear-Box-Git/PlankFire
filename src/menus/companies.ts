import { COMPANIES, type CompanyId } from '../sim/rules';

const ids = Object.keys(COMPANIES) as CompanyId[];

/** Every company with its name, for a row of choices. */
export const COMPANY_CHOICES = ids.map(id => [id, COMPANIES[id].name] as [CompanyId, string]);

/** Any company, or any but one. */
export function anyCompany(not?: CompanyId): CompanyId {
  const from = ids.filter(c => c !== not);
  return from[Math.floor(Math.random() * from.length)];
}
