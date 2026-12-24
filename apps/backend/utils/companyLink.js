/**
 * A web app path that opens in this company, whichever one the reader has open.
 * The web app reads the parameter in useCompanyLink.ts.
 */
const inCompany = (path, companyId) => {
  if (!String(path).startsWith('/')) return path;
  const url = new URL(path, 'https://maxp.online');
  url.searchParams.set('switchCompany', String(companyId));
  return `${url.pathname}${url.search}${url.hash}`;
};

module.exports = { inCompany };
