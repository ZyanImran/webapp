import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../lib/firebase';
import { toJsDate } from '../lib/format';
import type {
  Category,
  Customer,
  InventoryMovement,
  Order,
  OrderItem,
  Payment,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  ShopSettings,
  StaffInvite,
  Supplier,
  UserProfile,
} from '../types';
import { isStaffRole, useAuth } from './AuthContext';

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: 'Freshly Smart Groceries',
  shopAddress: 'House 24, Road 7, Dhanmondi, Dhaka 1205',
  contactNumber: '+880 1711-000000',
  email: 'orders@freshlygrocery.com',
  logoUrl: '/src/assets/images/grocery_shop_logo_1795655564420.jpg',
  currency: 'BDT',
  currencySymbol: '৳',
  timezone: 'Asia/Dhaka',
  taxRate: 5,
  taxLabel: 'VAT',
  deliveryFee: 60,
  freeDeliveryThreshold: 1500,
  invoiceFooter: 'Thank you for shopping with Freshly Smart Groceries!',
  updatedBy: 'system',
  updatedAt: null,
};

interface StoreDataContextValue {
  loading: boolean;
  catalogLoading: boolean;
  dataError: string | null;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  sales: Sale[];
  saleItems: SaleItem[];
  orders: Order[];
  orderItems: OrderItem[];
  inventoryMovements: InventoryMovement[];
  payments: Payment[];
  staffUsers: UserProfile[];
  staffInvites: StaffInvite[];
  settings: ShopSettings;
  seedStarterCatalog: () => Promise<void>;
}

const StoreDataContext = createContext<StoreDataContextValue | null>(null);

export function StoreDataProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, authReady } = useAuth();
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);

  // Public Storefront Subscriptions: categories, products, and shop settings
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setCatalogLoading(false);
      return;
    }

    setCatalogLoading(true);
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'shop'),
        (snap) => {
          if (snap.exists()) {
            setSettings({
              ...DEFAULT_SHOP_SETTINGS,
              ...(snap.data() as ShopSettings),
            });
          }
        },
        (error) => {
          console.warn('Could not read shop settings:', error);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'categories'), orderBy('name', 'asc')),
        (snap) => {
          setCategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) })));
        },
        (error) => {
          setDataError(error instanceof Error ? error.message : 'Failed to load categories');
          setCatalogLoading(false);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'products'), orderBy('name', 'asc')),
        (snap) => {
          setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
          setCatalogLoading(false);
        },
        (error) => {
          setDataError(error instanceof Error ? error.message : 'Failed to load products');
          setCatalogLoading(false);
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, []);

  // Authenticated User & Staff Subscriptions
  useEffect(() => {
    if (!isFirebaseConfigured || !authReady) return;

    if (!user || !user.emailVerified || !profile || !profile.isActive) {
      setCustomers([]);
      setSuppliers([]);
      setPurchases([]);
      setPurchaseItems([]);
      setSales([]);
      setSaleItems([]);
      setOrders([]);
      setOrderItems([]);
      setInventoryMovements([]);
      setPayments([]);
      setStaffUsers([]);
      setStaffInvites([]);
      setLoading(false);
      return;
    }

    const role = profile.role;
    const staff = isStaffRole(role);
    const unsubs: (() => void)[] = [];

    if (!staff) {
      // Verified Customer: subscribe only to own orders and order items
      setCustomers([]);
      setSuppliers([]);
      setPurchases([]);
      setPurchaseItems([]);
      setSales([]);
      setSaleItems([]);
      setInventoryMovements([]);
      setPayments([]);
      setStaffUsers([]);
      setStaffInvites([]);
      setLoading(true);

      unsubs.push(
        onSnapshot(
          query(collection(db, 'orders'), where('userId', '==', user.uid)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
              .sort((a, b) => toJsDate(b.createdAt).getTime() - toJsDate(a.createdAt).getTime());
            setOrders(list);
            setLoading(false);
          },
          (error) => {
            setLoading(false);
            handleFirestoreError(error, OperationType.LIST, 'orders');
          }
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'orderItems'), where('userId', '==', user.uid)),
          (snap) => {
            setOrderItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItem, 'id'>) })));
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, 'orderItems');
          }
        )
      );

      return () => {
        unsubs.forEach((u) => u());
      };
    }

    // Active Staff Member: load staff operational collections
    setLoading(true);
    setDataError(null);

    const attachError = (path: string) => (error: unknown) => {
      setDataError(error instanceof Error ? error.message : 'Firestore read failed');
      setLoading(false);
      handleFirestoreError(error, OperationType.LIST, path);
    };

    // Seed default settings if admin & missing
    if (role === 'admin') {
      unsubs.push(
        onSnapshot(
          doc(db, 'settings', 'shop'),
          async (snap) => {
            if (!snap.exists()) {
              try {
                await setDoc(doc(db, 'settings', 'shop'), {
                  ...DEFAULT_SHOP_SETTINGS,
                  updatedBy: user.uid,
                  updatedAt: serverTimestamp(),
                });
              } catch (err) {
                handleFirestoreError(err, OperationType.CREATE, 'settings/shop');
              }
            }
          },
          () => {}
        )
      );
    }

    // Customers
    unsubs.push(
      onSnapshot(
        query(collection(db, 'customers'), orderBy('fullName', 'asc')),
        (snap) => {
          setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) })));
        },
        attachError('customers')
      )
    );

    // Sales & SaleItems
    unsubs.push(
      onSnapshot(
        query(collection(db, 'sales'), orderBy('createdAt', 'desc')),
        (snap) => {
          setSales(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Sale, 'id'>) })));
          setLoading(false);
        },
        attachError('sales')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'saleItems'), orderBy('createdAt', 'desc')),
        (snap) => {
          setSaleItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleItem, 'id'>) })));
        },
        attachError('saleItems')
      )
    );

    // Online Orders & OrderItems
    unsubs.push(
      onSnapshot(
        query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
        (snap) => {
          setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })));
        },
        attachError('orders')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'orderItems'), orderBy('createdAt', 'desc')),
        (snap) => {
          setOrderItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItem, 'id'>) })));
        },
        attachError('orderItems')
      )
    );

    // Inventory Movements & Payments
    unsubs.push(
      onSnapshot(
        query(collection(db, 'inventoryMovements'), orderBy('createdAt', 'desc')),
        (snap) => {
          setInventoryMovements(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryMovement, 'id'>) }))
          );
        },
        attachError('inventoryMovements')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'payments'), orderBy('createdAt', 'desc')),
        (snap) => {
          setPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) })));
        },
        attachError('payments')
      )
    );

    // Admin & Manager only: Suppliers, Purchases, PurchaseItems
    if (role === 'admin' || role === 'manager') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'suppliers'), orderBy('supplierName', 'asc')),
          (snap) => {
            setSuppliers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) })));
          },
          attachError('suppliers')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'purchases'), orderBy('createdAt', 'desc')),
          (snap) => {
            setPurchases(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Purchase, 'id'>) })));
          },
          attachError('purchases')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'purchaseItems'), orderBy('createdAt', 'desc')),
          (snap) => {
            setPurchaseItems(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseItem, 'id'>) }))
            );
          },
          attachError('purchaseItems')
        )
      );
    }

    // Admin only: Staff Users & Staff Invites
    if (role === 'admin') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), orderBy('createdAt', 'desc')),
          (snap) => {
            setStaffUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) })));
          },
          attachError('users')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'staffInvites'), orderBy('createdAt', 'desc')),
          (snap) => {
            setStaffInvites(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffInvite, 'id'>) }))
            );
          },
          attachError('staffInvites')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, profile]);

  const seedStarterCatalog = useCallback(async () => {
    if (!user || !profile || (profile.role !== 'admin' && profile.role !== 'manager')) {
      throw new Error('Only Administrators or Managers can initialize starter catalog items.');
    }

    const produceImg = '/src/assets/images/fresh_produce_pack_1795655564755.jpg';
    const pantryImg = '/src/assets/images/pantry_staples_pack_1795655565210.jpg';

    // Phase 1: Categories + Suppliers + Customers
    const batch1 = writeBatch(db);
    const catDefs = [
      { id: 'cat_produce', name: 'Fresh Produce', description: 'Daily farm-fresh vegetables, greens, and seasonal fruits.', imageUrl: produceImg },
      { id: 'cat_pantry', name: 'Rice, Lentils & Oil', description: 'Everyday Bangladeshi pantry staples, grains, and cooking oils.', imageUrl: pantryImg },
      { id: 'cat_dairy', name: 'Dairy & Eggs', description: 'Fresh milk, yogurt, butter, and farm eggs.', imageUrl: produceImg },
      { id: 'cat_beverages', name: 'Tea & Beverages', description: 'Premium Sylhet tea, coffee, and bottled drinks.', imageUrl: pantryImg },
    ];

    for (const c of catDefs) {
      batch1.set(doc(db, 'categories', c.id), {
        name: c.name,
        description: c.description,
        imageUrl: c.imageUrl,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch1.set(doc(db, 'suppliers', 'sup_greenvalley'), {
      supplierName: 'Green Valley Agro',
      companyName: 'Green Valley Agro Ltd.',
      contactPerson: 'Kamrul Hasan',
      phone: '+880 1812-334455',
      email: 'supply@greenvalleyagro.bd',
      address: 'Karwan Bazar Wholesale Hub, Dhaka',
      totalSupplied: 0,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'suppliers', 'sup_padmafoods'), {
      supplierName: 'Padma Staples Co.',
      companyName: 'Padma Grain & Oil Mills',
      contactPerson: 'Farhana Rahman',
      phone: '+880 1911-556677',
      email: 'orders@padmafoods.bd',
      address: 'Chawk Bazar Trade Center, Dhaka',
      totalSupplied: 0,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'customers', 'cust_anika'), {
      fullName: 'Anika Tabassum',
      phone: '+880 1715-889900',
      email: 'anika.t@example.com',
      address: 'Road 11, Banani, Dhaka',
      totalPurchases: 0,
      totalSpent: 0,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'customers', 'cust_rafiq'), {
      fullName: 'Rafiqul Islam',
      phone: '+880 1614-223344',
      email: 'rafiq.islam@example.com',
      address: 'Sector 4, Uttara, Dhaka',
      totalPurchases: 0,
      totalSpent: 0,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch1.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories/suppliers/customers');
    }

    // Phase 2: Products
    const batch2 = writeBatch(db);
    const prodDefs = [
      { id: 'prod_miniket', name: 'Miniket Premium Rice (5 kg)', barcode: '8901001001', categoryId: 'cat_pantry', categoryName: 'Rice, Lentils & Oil', description: 'Polished aged Miniket rice.', purchasePrice: 340, sellingPrice: 395, discountPercent: 5, isFeatured: true, stock: 45, minStock: 10, unit: 'pack', imageUrl: pantryImg },
      { id: 'prod_lentils', name: 'Deshi Red Lentils / Mosur Dal (1 kg)', barcode: '8901001002', categoryId: 'cat_pantry', categoryName: 'Rice, Lentils & Oil', description: 'Cleaned whole red lentils.', purchasePrice: 125, sellingPrice: 150, discountPercent: 0, isFeatured: true, stock: 60, minStock: 15, unit: 'kg', imageUrl: pantryImg },
      { id: 'prod_soybean_oil', name: 'Fortified Soybean Oil (2 Ltr)', barcode: '8901001003', categoryId: 'cat_pantry', categoryName: 'Rice, Lentils & Oil', description: 'Vitamin-A enriched cooking oil.', purchasePrice: 315, sellingPrice: 348, discountPercent: 8, isFeatured: true, stock: 8, minStock: 12, unit: 'ltr', imageUrl: pantryImg },
      { id: 'prod_tomatoes', name: 'Fresh Vine Tomatoes', barcode: '8901002001', categoryId: 'cat_produce', categoryName: 'Fresh Produce', description: 'Locally harvested ripe tomatoes.', purchasePrice: 45, sellingPrice: 65, discountPercent: 12, isFeatured: true, stock: 34, minStock: 10, unit: 'kg', imageUrl: produceImg },
      { id: 'prod_potatoes', name: 'Diamond Potatoes', barcode: '8901002002', categoryId: 'cat_produce', categoryName: 'Fresh Produce', description: 'Grade-A washed potatoes.', purchasePrice: 32, sellingPrice: 48, discountPercent: 0, isFeatured: false, stock: 80, minStock: 20, unit: 'kg', imageUrl: produceImg },
      { id: 'prod_milk', name: 'Fresh Pasteurized Milk (1 Ltr)', barcode: '8901003001', categoryId: 'cat_dairy', categoryName: 'Dairy & Eggs', description: 'Chilled full-cream dairy milk.', purchasePrice: 78, sellingPrice: 95, discountPercent: 0, isFeatured: true, stock: 6, minStock: 12, unit: 'ltr', imageUrl: produceImg },
      { id: 'prod_eggs', name: 'Farm Brown Eggs (1 Dozen)', barcode: '8901003002', categoryId: 'cat_dairy', categoryName: 'Dairy & Eggs', description: 'Pack of 12 fresh farm eggs.', purchasePrice: 132, sellingPrice: 155, discountPercent: 10, isFeatured: true, stock: 28, minStock: 10, unit: 'dozen', imageUrl: produceImg },
      { id: 'prod_tea', name: 'Sylhet Gold Black Tea (400 g)', barcode: '8901004001', categoryId: 'cat_beverages', categoryName: 'Tea & Beverages', description: 'Single-estate Assam/Sylhet blend.', purchasePrice: 185, sellingPrice: 230, discountPercent: 15, isFeatured: false, stock: 24, minStock: 8, unit: 'pack', imageUrl: pantryImg },
    ];

    for (const p of prodDefs) {
      batch2.set(doc(db, 'products', p.id), {
        name: p.name,
        barcode: p.barcode,
        categoryId: p.categoryId,
        categoryName: p.categoryName,
        description: p.description,
        purchasePrice: p.purchasePrice,
        sellingPrice: p.sellingPrice,
        discountPercent: p.discountPercent,
        isFeatured: p.isFeatured,
        stock: p.stock,
        minStock: p.minStock,
        unit: p.unit,
        imageUrl: p.imageUrl,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (p.stock > 0) {
        batch2.set(doc(collection(db, 'inventoryMovements')), {
          productId: p.id,
          productName: p.name,
          type: 'stock_in',
          quantityChange: p.stock,
          previousStock: 0,
          newStock: p.stock,
          referenceId: p.id,
          reason: 'Starter catalog opening inventory',
          actorName: profile.displayName.slice(0, 100),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch2.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  }, [user, profile]);

  return (
    <StoreDataContext.Provider
      value={{
        loading,
        catalogLoading,
        dataError,
        categories,
        products,
        customers,
        suppliers,
        purchases,
        purchaseItems,
        sales,
        saleItems,
        orders,
        orderItems,
        inventoryMovements,
        payments,
        staffUsers,
        staffInvites,
        settings,
        seedStarterCatalog,
      }}
    >
      {children}
    </StoreDataContext.Provider>
  );
}

export function useStoreData() {
  const ctx = useContext(StoreDataContext);
  if (!ctx) {
    throw new Error('useStoreData must be used within StoreDataProvider');
  }
  return ctx;
}
