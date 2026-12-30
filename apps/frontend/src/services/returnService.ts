import { companyApi, type CompanyApi } from "../contexts/RecordCompany";

export interface ReturnReason {
  id: string;
  reason: string;
  description?: string;
  categoryId?: string;
  isActive: boolean;
  createdAt: string;
  category?: ReturnReasonCategory;
}

export interface ReturnReasonCategory {
  id: string;
  name: string;
  defaultRole: "CUSTOMER" | "STORE" | "SHIPPING" | "OTHER";
  isActive: boolean;
  createdAt: string;
  reasons?: ReturnReason[];
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ReturnWhatsappStatus =
  | "NOT_SENT"
  | "PENDING"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED";

export interface ReturnWhatsappLogItem {
  id: string;
  orderId?: string | null;
  eventType: string;
  rawEventType?: string | null;
  status: Exclude<ReturnWhatsappStatus, "NOT_SENT">;
  recipientPhone?: string | null;
  content?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  failedAt?: string | null;
  failureReason?: string | null;
  errorCode?: string | null;
  createdAt: string;
}

export interface ReturnWhatsappSummary {
  status: ReturnWhatsappStatus;
  totalCount: number;
  sentCount: number;
  failedCount: number;
  pendingCount: number;
  hasReturnNotification: boolean;
  latestLog: ReturnWhatsappLogItem | null;
  latestReturnLog: ReturnWhatsappLogItem | null;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  customerId: string;
  reasonId?: string;
  adminNotes?: string;
  customerNotes?: string;
  refundAmount?: number;
  assignedTo?: string;
  responsibleParty?: "CUSTOMER" | "STORE" | "SHIPPING" | "OTHER" | null;
  isReviewed: boolean;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewedByName?: string | null;
  reviewedByIsAi?: boolean;
  rejectionReason?: string;
  trackingNumber?: string;
  shippingReturnCost?: number;
  settlementAmount?: number;
  returnTypeId?: string;
  shippingCompanyId?: string;
  returnType?: ReturnType;
  shippingCompany?: {
    id: string;
    name: string;
    slug?: string;
  };
  createdAt: string;
  customer?: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    successScore: number;
    customerRating: string;
  };
  order?: {
    orderNumber: string;
    total: number;
    currency: string;
    turboTrackingNumber?: string;
    shippingCost?: number;
    shipping?: number;
    codDepositAmount?: number;
    codDepositPaid?: boolean;
    codDepositRefunded?: boolean;
  };
  reason?: ReturnReason;
  assignedUser?: {
    firstName: string;
    lastName: string;
  };
  whatsappLogs?: ReturnWhatsappLogItem[];
  whatsappSummary?: ReturnWhatsappSummary;
}

export type ReturnTypeCode = "SENDER_PAYS" | "RECIPIENT_PAYS" | "CANCELLED" | "CUSTOM" | "EXCHANGE";
export type ReturnTypeCostModel = "FULL" | "NONE" | "FIXED";

export interface ReturnType {
  id: string;
  companyId: string;
  shippingCompanyId?: string;
  name: string;
  code: ReturnTypeCode;
  costModel: ReturnTypeCostModel;
  fixedAmount?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  shippingCompany?: {
    id: string;
    name: string;
    slug?: string;
  };
}

export interface ReturnShippingCompany {
  id: string;
  name: string;
  slug?: string;
  isActive: boolean;
  returnTypes: ReturnType[];
}

export type ReturnListSortBy = "createdAt" | "refundAmount" | "settlementAmount";
export type ReturnListSortOrder = "asc" | "desc";

export const returnService = {
  getRequests: (
    params?: {
      status?: string;
      orderId?: string;
      customerId?: string;
      isReviewed?: boolean | string;
      search?: string;
      orderStatus?: string;
      whatsappStatus?: string;
      dateFrom?: string;
      dateTo?: string;
      startDate?: string;
      responsibleParty?: string;
      reasonId?: string;
      sortBy?: ReturnListSortBy;
      sortOrder?: ReturnListSortOrder;
      page?: number;
      limit?: number;
    },
    api: CompanyApi = companyApi(),
  ) =>
    api.get<PaginatedResponse<ReturnRequest>>(
      "/returns/requests",
      { params },
    ),
  getRequest: (id: string, api: CompanyApi = companyApi()) =>
    api.get<ReturnRequest>(`/returns/requests/${id}`),
  createRequest: (data: any, api: CompanyApi = companyApi()) =>
    api.post("/returns/requests", data),
  updateRequest: (id: string, data: any, api: CompanyApi = companyApi()) =>
    api.put(`/returns/requests/${id}`, data),

  // Categories
  getCategories: (api: CompanyApi = companyApi()) =>
    api.get<ReturnReasonCategory[]>("/returns/categories"),
  createCategory: (
    data: { name: string; defaultRole: string },
    api: CompanyApi = companyApi(),
  ) => api.post("/returns/categories", data),
  updateCategory: (id: string, data: any, api: CompanyApi = companyApi()) =>
    api.put(`/returns/categories/${id}`, data),
  deleteCategory: (id: string, api: CompanyApi = companyApi()) =>
    api.delete(`/returns/categories/${id}`),

  // Reasons (Updated with categoryId)
  getReasons: (api: CompanyApi = companyApi()) =>
    api.get<ReturnReason[]>("/returns/reasons"),
  createReason: (
    data: {
      reason: string;
      description?: string;
      categoryId?: string;
    },
    api: CompanyApi = companyApi(),
  ) => api.post("/returns/reasons", data),
  updateReason: (id: string, data: any, api: CompanyApi = companyApi()) =>
    api.put(`/returns/reasons/${id}`, data),
  deleteReason: (id: string, api: CompanyApi = companyApi()) =>
    api.delete(`/returns/reasons/${id}`),

  // Settings
  getSettings: (api: CompanyApi = companyApi()) =>
    api.get<ReturnSettingsData>("/returns/settings"),
  updateSettings: (data: any, api: CompanyApi = companyApi()) =>
    api.put<ReturnSettingsData>("/returns/settings", data),
  getRatingHealth: (api: CompanyApi = companyApi()) =>
    api.get<{ success: boolean; data: CustomerRatingHealthData }>("/returns/settings/rating-health"),

  // Details & Logs
  addContactAttempt: (
    id: string,
    data: { method: string; result: string; notes?: string },
    api: CompanyApi = companyApi(),
  ) => api.post(`/returns/requests/${id}/contact`, data),
  getContactHistory: (id: string, api: CompanyApi = companyApi()) =>
    api.get<ContactAttempt[]>(`/returns/requests/${id}/contacts`),
  getActivityLog: (id: string, api: CompanyApi = companyApi()) =>
    api.get<ActivityLog[]>(`/returns/requests/${id}/activity`),

  // Return Types (أنواع المرتجع حسب شركة الشحن)
  getReturnTypes: (
    params?: { shippingCompanyId?: string; activeOnly?: boolean },
    api: CompanyApi = companyApi(),
  ) =>
    api.get<{ success: boolean; data: ReturnType[] }>("/returns/return-types", {
      params,
    }),
  createReturnType: (
    data: {
      name: string;
      code: ReturnTypeCode;
      costModel: ReturnTypeCostModel;
      fixedAmount?: number;
      shippingCompanyId?: string;
    },
    api: CompanyApi = companyApi(),
  ) => api.post<{ success: boolean; data: ReturnType }>("/returns/return-types", data),
  updateReturnType: (
    id: string,
    data: {
      name?: string;
      code?: ReturnTypeCode;
      costModel?: ReturnTypeCostModel;
      fixedAmount?: number | null;
      shippingCompanyId?: string;
      isActive?: boolean;
    },
    api: CompanyApi = companyApi(),
  ) => api.put<{ success: boolean; data: ReturnType }>(`/returns/return-types/${id}`, data),
  deleteReturnType: (id: string, api: CompanyApi = companyApi()) =>
    api.delete<{ success: boolean }>(`/returns/return-types/${id}`),
  getReturnShippingCompanies: (
    params?: { activeOnly?: boolean },
    api: CompanyApi = companyApi(),
  ) =>
    api.get<{ success: boolean; data: ReturnShippingCompany[] }>(
      "/returns/return-shipping-companies",
      { params },
    ),
};

export interface ContactAttempt {
  id: string;
  method: string;
  result: string;
  notes?: string;
  createdAt: string;
  user?: { firstName: string; lastName: string };
}

export interface ActivityLog {
  id: string;
  action: string;
  details: any;
  createdAt: string;
  user?: {
    id?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    role?: string;
  };
  returnRequestSummary?: {
    orderNumber?: string;
    turboTrackingNumber?: string;
    status?: string;
    isReviewed?: boolean;
  };
}

export interface ReviewDisplayConfig {
  showOrderColumn: boolean;
  showCustomerColumn: boolean;
  showCustomerRating: boolean;
  showCustomerSuccessScore: boolean;
  showCustomerPhone: boolean;
  showReasonColumn: boolean;
  showResponsiblePartyColumn: boolean;
  showReviewColumn: boolean;
  showDateColumn: boolean;
  showActionsColumn: boolean;
  showTrackingColumn?: boolean;
  showFinancialColumn?: boolean;
  showWhatsappColumn?: boolean;
  visibleOrderStatuses?: string[];
  ordersStartDate?: string;
}

export interface ReturnSettingsData {
  id: string;
  companyId: string;
  excellentThreshold: number;
  goodThreshold: number;
  minOrdersForRating: number;
  autoApproveScore: number;
  enableAutoApproval: boolean;
  reviewDisplayConfig: ReviewDisplayConfig;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerRatingHealthData {
  companyId: string;
  totalCustomers: number;
  ratedCustomers: number;
  unratedCustomers: number;
  breakdown: {
    EXCELLENT: number;
    GOOD: number;
    AVERAGE: number;
    POOR: number;
    UNKNOWN: number;
  };
  rulesVersion: string;
  lastRunAt: string | null;
  failureCount: number;
  status: "HEALTHY" | "WARNING" | "CRITICAL";
  activeThresholds: {
    excellentThreshold: number;
    goodThreshold: number;
    averageThreshold: number;
    minOrdersForRating: number;
  };
}
