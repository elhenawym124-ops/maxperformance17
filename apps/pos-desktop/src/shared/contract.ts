/** What the interface and the main process say to each other. */

export type PaymentMethod = 'CASH' | 'CARD' | 'WALLET' | 'INSTAPAY';

export type Mode = 'RETAIL' | 'CAFE';
export type ServiceType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  companyId: string;
}

export interface AuthState {
  isLoggedIn: boolean;
  user: AuthUser | null;
  serverUrl: string;
}

export interface Company {
  id: string;
  name: string;
}

export interface Register {
  id: string;
  name: string;
  code: string;
  mode: Mode;
}

export interface PosSettings {
  taxRate: number;
  pricesIncludeTax: boolean;
  allowNegativeStock: boolean;
  allowOfflineSales: boolean;
  /** Also lets a cashier take back what the kitchen has. */
  cashierCanReturn: boolean;
  maxCashierDiscountPercent: number;
  /** Added to dine-in orders only. */
  serviceChargeRate: number;
  tableNames: string[];
  treasuryAccountId: string | null;
  receiptHeader: string | null;
  receiptFooter: string | null;
}

export interface Bootstrap {
  company: { id: string; name: string };
  settings: PosSettings;
  /** What this register opens as. */
  mode: Mode;
  /** What the company's subscription allows. */
  modes: Mode[];
  register: Register | null;
  registers: Register[];
  canManage: boolean;
  treasuryAccounts: { id: string; name: string }[];
  modifierGroups: ModifierGroup[];
}

export interface Modifier {
  id: string;
  name: string;
  additionalPrice: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  selectionType: 'SINGLE' | 'MULTIPLE';
  isRequired: boolean;
  minSelection: number;
  maxSelection: number;
  /** Both empty = every product. */
  productIds: string[];
  categoryIds: string[];
  options: (Modifier & { isDefault: boolean })[];
}

/** One line of a restaurant order. */
export interface TabLine {
  lineId: string;
  productId: string;
  variantId: string | null;
  name: string;
  /** Extras included. */
  price: number;
  qty: number;
  /** How many of them the kitchen already has. */
  sentQty: number;
  modifiers: Modifier[];
  notes: string;
  categoryId: string | null;
  /** The server has checked this price. */
  priced: boolean;
}

export interface TabDetails {
  tableName: string | null;
  serviceType: ServiceType;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
}

export interface Tab extends TabDetails {
  id: string;
  version: number;
  orderNo: string | null;
  createdAt: string;
  total: number;
  lines: TabLine[];
}

export interface KitchenTicket {
  id: string;
  kind: 'NEW' | 'VOID';
  orderNo: string | null;
  tableName: string | null;
  serviceType: ServiceType;
  customerName: string | null;
  by: string;
  at: string;
  lines: { name: string; qty: number; modifiers: string[]; notes: string; categoryId: string | null }[];
  /** Printed again on request: the kitchen may have it already. */
  copy?: boolean;
}

/** The part of a ticket that did not come out, and where it should have. */
export interface UnprintedTicket {
  ticket: KitchenTicket;
  stations: string[];
}

export interface TabSave extends TabDetails {
  version: number;
  lines: { lineId: string; productId: string; variantId: string | null; name: string; qty: number; modifierIds: string[]; notes: string }[];
  /** Also send what the kitchen does not have yet. The same id gets the same ticket. */
  ticketId?: string;
  /** Names this change, so it is applied once even if it has to be sent again. */
  opId?: string;
}

export interface TabAnswer {
  tab: Tab;
  ticket: KitchenTicket | null;
}

export interface Variant {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  /** null = the product's own price. */
  price: number | null;
  stock: number;
  trackInventory: boolean;
}

export interface Product {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price: number;
  stock: number;
  trackInventory: boolean;
  mainImage: string | null;
  category: { id: string; name: string } | null;
  variants: Variant[];
  removed: boolean;
}

export interface CatalogPage {
  products: Product[];
  nextCursor: string | null;
  serverTime: string;
}

export interface Payment {
  method: PaymentMethod;
  amount: number;
}

/** Added to a sale made while offline: what was true on this machine at that moment. */
export interface OfflineSale {
  soldOffline: true;
  soldAt: string;
  cashierId: string;
  taxRate: number;
  pricesIncludeTax: boolean;
  serviceChargeRate: number;
  orderNo: string | null;
  tableName: string | null;
}

export interface SaleRequest extends Partial<OfflineSale> {
  clientSaleId: string;
  registerId: string;
  clientShiftId: string;
  receiptNumber: string;
  cart: {
    productId: string; variantId: string | null; name: string; qty: number; price: number;
    selectedModifiers?: { id: string }[]; itemNotes?: string;
  }[];
  serviceType?: ServiceType;
  customer?: { name: string; phone: string };
  /** Pays this part of an open order; the cart is then only what the device showed. */
  tab?: { id: string; version: number; lines: { lineId: string; qty: number }[] };
  discount: number;
  total: number;
  payments: Payment[];
  cashReceived: number | null;
}

export interface SaleResult {
  receiptNumber: string;
  orderNo: string | null;
  kitchenTicket: KitchenTicket | null;
  soldAt: string;
}

export interface Shift {
  id: string;
  clientShiftId: string;
  cashierId: string;
  cashierName: string;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash: number | null;
  countedCash: number | null;
  difference: number | null;
  totals: ShiftTotals | null;
}

export interface ShiftTotals {
  salesCount: number;
  salesTotal: number;
  discountTotal: number;
  payments: Partial<Record<string, number>>;
  refunds: Partial<Record<string, number>>;
  cashIn: number;
  cashOut: number;
}

export interface ReceiptLine {
  name: string;
  qty: number;
  price: number;
  modifiers?: string[];
}

export interface Receipt {
  company: string;
  header: string | null;
  footer: string | null;
  receiptNumber: string;
  soldAt: string;
  cashier: string;
  lines: ReceiptLine[];
  /** Restaurant only. */
  orderNo?: string | null;
  tableName?: string | null;
  serviceType?: ServiceType;
  customer?: { name: string | null; phone: string | null; address: string | null };
  /** The check brought to the table before paying. */
  unpaid?: boolean;
  subtotal: number;
  discount: number;
  serviceCharge: number;
  tax: number;
  taxRate: number;
  pricesIncludeTax: boolean;
  total: number;
  payments: Payment[];
  cashReceived: number | null;
  change: number;
  /** Goods brought back and put towards this sale. */
  credit?: number;
}

/** A past sale, as far as a return needs it. */
export interface SaleDetail {
  id: string;
  receiptNumber: string;
  orderNo: string | null;
  soldAt: string;
  subtotal: number;
  total: number;
  payments: Payment[];
  items: { id: string; name: string; price: number; qty: number; returned: number }[];
}

export interface RecentSale {
  receiptNumber: string;
  orderNo: string | null;
  total: number;
  soldAt: string;
  items: string;
}

export interface ReturnRequest {
  clientReturnId: string;
  saleId: string;
  method: PaymentMethod;
  reason: string;
  items: { orderItemId: string; quantity: number; restock: boolean }[];
}

export interface ReturnSlip {
  company: string;
  receiptNumber: string;
  at: string;
  cashier: string;
  lines: ReceiptLine[];
  amount: number;
  method: PaymentMethod;
  reason: string;
  exchange: boolean;
}

export interface ReportQuery {
  from: string;
  to: string;
  registerId?: string;
}

export interface Report {
  totals: {
    salesCount: number; subtotal: number; discount: number; serviceCharge: number; tax: number; total: number;
    returnsCount: number; returned: number; net: number;
  };
  methods: { method: string; sold: number; returned: number }[];
  cashiers: { id: string | null; name: string; count: number; total: number; discount: number; returned: number }[];
  shifts: (Shift & { register: string })[];
  voids: { id: string; name: string; quantity: number; amount: number; reason: string; userName: string | null; createdAt: string }[];
  products: { id: string | null; name: string; quantity: number; total: number; returned: number }[];
  times: { label: string; count: number; total: number }[];
}

/** A printer in the kitchen or at the bar, and what goes to it. */
export interface Station {
  name: string;
  printerName: string | null;
  paperWidth: 80 | 58;
  narrow?: boolean;
  /** Empty = everything no other station takes. */
  categoryIds: string[];
}

export type LabelSize = '38x25' | '50x25' | '50x30' | '58x40';

export interface Label {
  name: string;
  /** The size or colour. */
  detail: string | null;
  code: string;
  /** null = not printed. */
  price: number | null;
}

/** Kept on this machine only. */
export interface DeviceSettings {
  registerId: string | null;
  printerName: string | null;
  paperWidth: 80 | 58;
  /** The driver's paper is only as wide as the head, so a full-width page loses its edge. */
  narrow: boolean;
  autoPrint: boolean;
  openDrawer: boolean;
  labelPrinterName: string | null;
  labelSize: LabelSize;
  /** None = kitchen tickets come out of the receipt printer. */
  stations: Station[];
}

export const DEFAULT_DEVICE: DeviceSettings = {
  registerId: null,
  printerName: null,
  paperWidth: 80,
  narrow: false,
  autoPrint: true,
  openDrawer: true,
  labelPrinterName: null,
  labelSize: '38x25',
  stations: [],
};

/** Something this machine did and the server refused: kept until it is accepted. */
export interface ParkedOp {
  id: string;
  label: string;
  message: string;
  at: string;
}

export interface SyncStatus {
  online: boolean;
  /** Waiting to be sent. */
  queued: number;
  parked: ParkedOp[];
  /** Why sending stopped although there is a connection. */
  blocked: string | null;
}

/** A recorded sale a manager should look at. */
export interface ReviewSale {
  id: string;
  receiptNumber: string;
  total: number;
  soldAt: string;
  reasons: string[];
}

export interface AppError {
  message: string;
  code?: string;
  status: number;
  /** The server may have done it: ask again with the same id, never with a new one. */
  uncertain?: boolean;
  details?: { tab?: Tab };
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export interface CashierApi {
  version(): Promise<Result<string>>;
  authState(): Promise<Result<AuthState>>;
  login(input: { email: string; password: string; serverUrl: string }): Promise<Result<AuthUser>>;
  logout(): Promise<Result<null>>;
  companies(): Promise<Result<Company[]>>;
  switchCompany(id: string): Promise<Result<AuthUser>>;
  device(): Promise<Result<DeviceSettings>>;
  saveDevice(patch: Partial<DeviceSettings>): Promise<Result<DeviceSettings>>;
  printers(): Promise<Result<string[]>>;

  bootstrap(): Promise<Result<Bootstrap>>;
  catalog(query: { cursor?: string; since?: string }): Promise<Result<CatalogPage>>;
  createRegister(input: { name: string; code: string; mode: Mode }): Promise<Result<Register>>;
  saveSettings(patch: Partial<PosSettings>): Promise<Result<PosSettings>>;

  tabs(): Promise<Result<Tab[]>>;
  saveTab(id: string, tab: TabSave): Promise<Result<TabAnswer>>;
  voidLine(id: string, input: { version: number; lineId: string; quantity: number; reason: string; ticketId: string }): Promise<Result<TabAnswer>>;

  currentShift(): Promise<Result<Shift | null>>;
  openShift(input: { clientShiftId: string; openingCash: number }): Promise<Result<Shift>>;
  moveCash(shiftId: string, input: { clientMovementId: string; type: 'IN' | 'OUT'; amount: number; reason: string }): Promise<Result<null>>;
  closeShift(shiftId: string, input: { countedCash: number; notes: string }): Promise<Result<Shift>>;

  /** A sale whose answer never came, possibly from before a restart. */
  pendingSale(): Promise<Result<{ request: SaleRequest; receipt: Receipt } | null>>;
  sell(request: SaleRequest, receipt: Receipt): Promise<Result<SaleResult>>;

  /** These three need the server: a return is checked against what was really sold. */
  findSale(receiptNumber: string): Promise<Result<SaleDetail>>;
  recentSales(): Promise<Result<RecentSale[]>>;
  createReturn(input: ReturnRequest): Promise<Result<{ amount: number }>>;
  report(query: ReportQuery): Promise<Result<Report>>;

  printReturn(slip: ReturnSlip): Promise<Result<null>>;
  printReceipt(receipt: Receipt): Promise<Result<null>>;
  /** What did not come out, if anything. */
  printTicket(ticket: KitchenTicket): Promise<Result<UnprintedTicket | null>>;
  printShift(shift: Shift, company: string): Promise<Result<null>>;
  /** To the label printer, one after the other. */
  printLabels(labels: Label[]): Promise<Result<null>>;
  openDrawer(): Promise<Result<null>>;

  /** The version waiting to be installed, if any. */
  update(): Promise<Result<string | null>>;
  installUpdate(): Promise<Result<null>>;

  status(): Promise<Result<SyncStatus>>;
  /** Sends what is waiting now, refused ones included. */
  syncNow(): Promise<Result<SyncStatus>>;
  salesToReview(): Promise<Result<ReviewSale[]>>;
  markReviewed(id: string): Promise<Result<null>>;

  onSignedOut(callback: () => void): () => void;
  onStatus(callback: (status: SyncStatus) => void): () => void;
  onUpdate(callback: (version: string) => void): () => void;
}

export const CHANNEL = 'cashier';
export const SIGNED_OUT = 'cashier:signed-out';
export const STATUS = 'cashier:status';
export const UPDATE = 'cashier:update';
