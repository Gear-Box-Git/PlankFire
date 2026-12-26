import { COMPANIES, type CompanyId } from '../sim/rules';

const ids = Object.keys(COMPANIES) as CompanyId[];

/** Any company, or any but one. */
export function anyCompany(not?: CompanyId): CompanyId {
  const from = ids.filter(c => c !== not);
  return from[Math.floor(Math.random() * from.length)];
}
