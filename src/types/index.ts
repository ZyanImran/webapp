export type UserRole = 'admin' | 'manager' | 'cashier' | 'customer';

export type NavSection =
  | 'dashboard'
  | 'orders'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'customers'
  | 'suppliers'
  | 'purchases'
  | 'pos'
  | 'invoices'
  | 'reports'
  | 'settings';

export type ProductUnit = 'pcs' | 'kg' | 'g' | 'ltr' | 'ml' | 'pack' | 'box' | 'dozen';

export type PaymentMethod = 'Cash' | 'Mobile Banking' | 'Card' | 'Cash on Delivery';
export type PaymentStatus = 'Paid' | 'Unpaid' | 'Partially Paid';

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  phone?: string;
  address?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StaffInvite {
  id: string;
  email: string;
  role: 'admin' | 'manager' | 'cashier';
  assignedBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Product {
  id: string;
  name: string;
  barcode: string;
  categoryId: string;
  categoryName: string;
  description: string;
  purchasePrice: number;
  sellingPrice: number;
  discountPercent?: number;
  isFeatured?: boolean;
  stock: number;
  minStock: number;
  unit: ProductUnit;
  imageUrl: string;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  totalPurchases: number;
  totalSpent: number;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Supplier {
  id: string;
  supplierName: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  totalSupplied: number;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Purchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: PaymentStatus;
  notes: string;
  purchaseDate: string;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  createdBy: string;
  createdAt: unknown;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderType?: 'pos' | 'online';
  orderId?: string;
  saleDate: string;
  cashierName: string;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  unitPrice: number;
  purchasePrice: number;
  quantity: number;
  lineTotal: number;
  saleDate: string;
  createdBy: string;
  createdAt: unknown;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Packed'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  paymentMethod: 'Cash on Delivery';
  paymentStatus: 'Paid' | 'Unpaid';
  status: OrderStatus;
  orderType: 'online';
  stockDeducted: boolean;
  linkedSaleId: string;
  itemCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface OrderItem {
  id: string;
  orderId: string;
  userId: string;
  productId: string;
  productName: string;
  unitPrice: number;
  discountPercent: number;
  sellingPrice: number;
  quantity: number;
  lineTotal: number;
  unit: ProductUnit;
  imageUrl: string;
  createdAt: unknown;
}

export interface StoreCartEntry {
  productId: string;
  quantity: number;
}

export interface CustomerCart {
  items: StoreCartEntry[];
  wishlistIds: string[];
  updatedAt: unknown;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  createdAt: unknown;
}

export type InventoryMovementType = 'stock_in' | 'stock_out' | 'adjustment' | 'purchase' | 'sale';

export interface InventoryMovement {
  id: string;
  productId: string;
  productName: string;
  type: InventoryMovementType;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  referenceId: string;
  reason: string;
  actorName: string;
  createdBy: string;
  createdAt: unknown;
}

export interface Payment {
  id: string;
  referenceType: 'sale' | 'purchase';
  referenceId: string;
  referenceNumber: string;
  partyName: string;
  amount: number;
  paymentMethod: PaymentMethod | 'Bank Transfer';
  paymentDate: string;
  notes: string;
  createdBy: string;
  createdAt: unknown;
}

export interface ShopSettings {
  shopName: string;
  shopAddress: string;
  contactNumber: string;
  email: string;
  logoUrl: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
  taxRate: number;
  taxLabel: string;
  deliveryFee?: number;
  freeDeliveryThreshold?: number;
  invoiceFooter: string;
  updatedBy: string;
  updatedAt: unknown;
}

export interface CartItem {
  product: Product;
  quantity: number;
}
