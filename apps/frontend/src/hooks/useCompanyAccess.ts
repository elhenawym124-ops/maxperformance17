import { useAuth } from "./useAuthSimple";
import { companyAccess } from "../utils/companyAccess";

export const useCompanyAccess = () => companyAccess(useAuth().user);
