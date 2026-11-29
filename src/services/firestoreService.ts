import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentSnapshot,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  uploadImageFile,
} from '../lib/firebase';
import {
  generateInvoiceNumber,
  generateOrderNumber,
  generatePurchaseNumber,
  getDateInTimezone,
  getDiscountedPrice,
  sanitizeImageUrl,
} from '../lib/format';
import type {
  CartItem,
  Customer,
  InventoryMovementType,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductUnit,
  Sale,
  SaleItem,
  ShopSettings,
  StoreCartEntry,
  UserRole,
} from '../types';

export { uploadImageFile };

export async function saveCategoryDoc(params: {
  id?: string;
  name: string;
  description: string;
  imageUrl: string;
  userId: string;
  linkedProducts?: Product[];
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, 80);
  const payload = {
    name: cleanName,
    description: params.description.trim().slice(0, 500),
    imageUrl: sanitizeImageUrl(params.imageUrl).slice(0, 1000),
    updatedAt: serverTimestamp(),
  };

  if (params.id) {
    try {
      const productsToSync = (params.linkedProducts || []).filter(
        (p) => p.categoryId === params.id && p.categoryName !== cleanName
      );
      if (productsToSync.length === 0) {
        await updateDoc(doc(db, 'categories', params.id), payload);
      } else {
        const firstBatch = writeBatch(db);
        firstBatch.update(doc(db, 'categories', params.id), payload);
        const firstChunk = productsToSync.slice(0, 450);
        for (const p of firstChunk) {
          firstBatch.update(doc(db, 'products', p.id), {
            categoryName: cleanName,
            updatedAt: serverTimestamp(),
          });
        }
        await firstBatch.commit();

        for (let i = 450; i < productsToSync.length; i += 450) {
          const chunk = productsToSync.slice(i, i + 450);
          const nextBatch = writeBatch(db);
          for (const p of chunk) {
            nextBatch.update(doc(db, 'products', p.id), {
              categoryName: cleanName,
              updatedAt: serverTimestamp(),
            });
          }
          await nextBatch.commit();
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `categories/${params.id}`);
    }
  } else {
    try {
      await addDoc(collection(db, 'categories'), {
        ...payload,
        createdBy: params.userId,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'categories');
    }
  }
}

export async function deleteCategoryDoc(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function reassignProductsAndDeleteCategory(params: {
  oldCategoryId: string;
  newCategoryId: string;
  newCategoryName: string;
  linkedProducts: Product[];
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const p of params.linkedProducts) {
      batch.update(doc(db, 'products', p.id), {
        categoryId: params.newCategoryId,
        categoryName: params.newCategoryName,
        updatedAt: serverTimestamp(),
      });
    }
    batch.delete(doc(db, 'categories', params.oldCategoryId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${params.oldCategoryId}`);
  }
}

export async function saveProductDoc(params: {
  id?: string;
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
  userId: string;
  actorName?: string;
  stockAdjustmentReason?: string;
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, 120);
  const roundedStock = Number(Math.max(0, params.stock).toFixed(4));
  const actor = (params.actorName || 'Staff').trim().slice(0, 100) || 'Staff';
  const safeDiscount = Number(
    Math.min(90, Math.max(0, Number(params.discountPercent) || 0)).toFixed(2)
  );
  const payload = {
    name: cleanName,
    barcode: params.barcode.trim().slice(0, 64),
    categoryId: params.categoryId,
    categoryName: params.categoryName.slice(0, 80),
    description: params.description.trim().slice(0, 1000),
    purchasePrice: Number(Math.max(0, params.purchasePrice).toFixed(2)),
    sellingPrice: Number(Math.max(0, params.sellingPrice).toFixed(2)),
    discountPercent: safeDiscount,
    isFeatured: Boolean(params.isFeatured),
    stock: roundedStock,
    minStock: Number(Math.max(0, params.minStock).toFixed(4)),
    unit: params.unit,
    imageUrl: sanitizeImageUrl(params.imageUrl).slice(0, 1000),
    updatedAt: serverTimestamp(),
  };

  if (params.id) {
    const editId = params.id;
    const productRef = doc(db, 'products', editId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(productRef);
        if (!snap.exists()) throw new Error('Product no longer exists.');
        const prevStock = Number(snap.data().stock || 0);
        const delta = Number((roundedStock - prevStock).toFixed(4));

        tx.update(productRef, payload);

        if (Math.abs(delta) >= 0.0001) {
          tx.set(doc(collection(db, 'inventoryMovements')), {
            productId: editId,
            productName: cleanName,
            type: 'adjustment' as InventoryMovementType,
            quantityChange: delta,
            previousStock: prevStock,
            newStock: roundedStock,
            referenceId: editId,
            reason: (
              params.stockAdjustmentReason?.trim() ||
              'Manual stock adjustment in Product Editor'
            ).slice(0, 300),
            actorName: actor,
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.UPDATE, `products/${editId}`);
      }
      throw err;
    }
  } else {
    const productRef = doc(collection(db, 'products'));
    try {
      await runTransaction(db, async (tx) => {
        tx.set(productRef, {
          ...payload,
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        });

        if (roundedStock >= 0.0001) {
          tx.set(doc(collection(db, 'inventoryMovements')), {
            productId: productRef.id,
            productName: cleanName,
            type: 'stock_in' as InventoryMovementType,
            quantityChange: roundedStock,
            previousStock: 0,
            newStock: roundedStock,
            referenceId: productRef.id,
            reason: (
              params.stockAdjustmentReason?.trim() ||
              'Initial opening stock on product creation'
            ).slice(0, 300),
            actorName: actor,
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'products');
      }
      throw err;
    }
  }
}

export async function deleteProductDoc(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function adjustInventoryTx(params: {
  product: Product;
  moveType: 'stock_in' | 'stock_out' | 'adjustment';
  quantity: number;
  reason: string;
  actorName: string;
  userId: string;
}): Promise<void> {
  const productRef = doc(db, 'products', params.product.id);
  const movementRef = doc(collection(db, 'inventoryMovements'));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      if (!snap.exists()) throw new Error('Product no longer exists.');

      const currentStock = Number(snap.data().stock || 0);
      let newStock = currentStock;
      let quantityChange = 0;

      if (params.moveType === 'stock_in') {
        newStock = Number((currentStock + params.quantity).toFixed(4));
        quantityChange = Number(params.quantity.toFixed(4));
      } else if (params.moveType === 'stock_out') {
        if (params.quantity > currentStock) {
          throw new Error(`Cannot deduct ${params.quantity}. Available stock is ${currentStock}.`);
        }
        newStock = Number((currentStock - params.quantity).toFixed(4));
        quantityChange = Number((-params.quantity).toFixed(4));
      } else {
        if (Math.abs(params.quantity - currentStock) < 0.0001) {
          throw new Error('New stock count matches current stock; no adjustment needed.');
        }
        newStock = Number(params.quantity.toFixed(4));
        quantityChange = Number((newStock - currentStock).toFixed(4));
      }

      if (newStock < 0) {
        throw new Error('Negative stock is strictly prohibited.');
      }
      if (Math.abs(quantityChange) < 0.0001) {
        throw new Error('Quantity change is too small; minimum adjustment is 0.0001.');
      }

      tx.update(productRef, {
        stock: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(movementRef, {
        productId: params.product.id,
        productName: params.product.name,
        type: params.moveType as InventoryMovementType,
        quantityChange,
        previousStock: currentStock,
        newStock,
        referenceId: '',
        reason: params.reason.trim().slice(0, 300),
        actorName: params.actorName.slice(0, 100),
        createdBy: params.userId,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.WRITE, `products/${params.product.id}`);
    }
    throw err;
  }
}

export async function saveCustomerDoc(params: {
  id?: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  userId: string;
}): Promise<string> {
  const basePayload = {
    fullName: params.fullName.trim().slice(0, 120),
    phone: params.phone.trim().slice(0, 30),
    email: params.email.trim().slice(0, 160),
    address: params.address.trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };

  if (params.id) {
    try {
      await updateDoc(doc(db, 'customers', params.id), basePayload);
      return params.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `customers/${params.id}`);
    }
  } else {
    try {
      const ref = await addDoc(collection(db, 'customers'), {
        ...basePayload,
        totalPurchases: 0,
        totalSpent: 0,
        createdBy: params.userId,
        createdAt: serverTimestamp(),
      });
      return ref.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'customers');
    }
  }
}

export async function deleteCustomerDoc(customerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
  }
}

export async function saveSupplierDoc(params: {
  id?: string;
  supplierName: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  userId: string;
}): Promise<void> {
  const payload = {
    supplierName: params.supplierName.trim().slice(0, 120),
    companyName: params.companyName.trim().slice(0, 120),
    contactPerson: params.contactPerson.trim().slice(0, 120),
    phone: params.phone.trim().slice(0, 30),
    email: params.email.trim().slice(0, 160),
    address: params.address.trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };

  if (params.id) {
    try {
      await updateDoc(doc(db, 'suppliers', params.id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `suppliers/${params.id}`);
    }
  } else {
    try {
      await addDoc(collection(db, 'suppliers'), {
        ...payload,
        totalSupplied: 0,
        createdBy: params.userId,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'suppliers');
    }
  }
}

export async function deleteSupplierDoc(supplierId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'suppliers', supplierId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `suppliers/${supplierId}`);
  }
}

export async function createPurchaseTx(params: {
  supplierId: string;
  supplierName: string;
  items: { productId: string; quantity: number; unitCost: number }[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod | 'Bank Transfer';
  notes: string;
  timezone: string;
  actorName: string;
  userId: string;
}): Promise<string> {
  const purchaseNumber = generatePurchaseNumber(params.timezone);
  const purchaseDate = getDateInTimezone(new Date(), params.timezone);
  const purchaseRef = doc(collection(db, 'purchases'));
  const supplierRef = doc(db, 'suppliers', params.supplierId);
  const initialPaymentMethod = params.paymentMethod || 'Bank Transfer';

  try {
    await runTransaction(db, async (tx) => {
      const supSnap = await tx.get(supplierRef);
      if (!supSnap.exists()) throw new Error('Supplier not found.');

      const productSnaps: DocumentSnapshot[] = [];
      let authSubtotal = 0;
      for (const item of params.items) {
        if (!Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unitCost) || item.unitCost < 0) {
          throw new Error('Invalid purchase line item quantity or unit cost.');
        }
        const pSnap = await tx.get(doc(db, 'products', item.productId));
        if (!pSnap.exists()) throw new Error(`Product ${item.productId} not found.`);
        productSnaps.push(pSnap);
        authSubtotal += Number((item.quantity * item.unitCost).toFixed(2));
      }
      authSubtotal = Number(authSubtotal.toFixed(2));
      const authDiscount = Number(Math.min(authSubtotal, Math.max(0, params.discount)).toFixed(2));
      const authTotal = Number(Math.max(0, authSubtotal - authDiscount).toFixed(2));

      let authPaid = authTotal;
      let authStatus: PaymentStatus = params.paymentStatus;
      if (params.paymentStatus === 'Unpaid') {
        authPaid = 0;
        authStatus = authTotal <= 0 ? 'Paid' : 'Unpaid';
      } else if (params.paymentStatus === 'Partially Paid') {
        if (authTotal <= 0 || !Number.isFinite(params.paidAmount) || params.paidAmount <= 0) {
          throw new Error('Partial payment amount must be greater than 0.');
        }
        if (params.paidAmount >= authTotal) {
          authPaid = authTotal;
          authStatus = 'Paid';
        } else {
          authPaid = Number(params.paidAmount.toFixed(2));
          authStatus = 'Partially Paid';
        }
      } else {
        authPaid = authTotal;
        authStatus = 'Paid';
      }
      const authDue = Number(Math.max(0, authTotal - authPaid).toFixed(2));

      tx.set(purchaseRef, {
        purchaseNumber,
        supplierId: params.supplierId,
        supplierName: params.supplierName.slice(0, 120),
        subtotal: authSubtotal,
        discount: authDiscount,
        totalAmount: authTotal,
        paidAmount: authPaid,
        dueAmount: authDue,
        paymentStatus: authStatus,
        notes: params.notes.trim().slice(0, 500),
        purchaseDate,
        createdBy: params.userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const prevSupplied = Number(supSnap.data().totalSupplied || 0);
      tx.update(supplierRef, {
        totalSupplied: Number((prevSupplied + authTotal).toFixed(2)),
        updatedAt: serverTimestamp(),
      });

      params.items.forEach((line, idx) => {
        const pSnap = productSnaps[idx];
        const pData = pSnap.data();
        if (!pData) throw new Error('Product snapshot missing.');
        const prevStock = Number(pData.stock || 0);
        const qty = Number(line.quantity.toFixed(4));
        const unitCost = Number(line.unitCost.toFixed(2));
        const newStock = Number((prevStock + qty).toFixed(4));

        tx.update(doc(db, 'products', line.productId), {
          stock: newStock,
          purchasePrice: unitCost,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(collection(db, 'purchaseItems')), {
          purchaseId: purchaseRef.id,
          productId: line.productId,
          productName: String(pData.name),
          quantity: qty,
          unitCost,
          lineTotal: Number((qty * unitCost).toFixed(2)),
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(collection(db, 'inventoryMovements')), {
          productId: line.productId,
          productName: String(pData.name),
          type: 'purchase',
          quantityChange: qty,
          previousStock: prevStock,
          newStock,
          referenceId: purchaseRef.id,
          reason: `Stock received via ${purchaseNumber} (${params.supplierName})`,
          actorName: params.actorName.slice(0, 100),
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        });
      });

      if (authPaid > 0) {
        tx.set(doc(collection(db, 'payments')), {
          referenceType: 'purchase',
          referenceId: purchaseRef.id,
          referenceNumber: purchaseNumber,
          partyName: params.supplierName.slice(0, 120),
          amount: authPaid,
          paymentMethod: initialPaymentMethod,
          paymentDate: purchaseDate,
          notes: `Initial payment for ${purchaseNumber}`,
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        });
      }
    });
    return purchaseNumber;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.WRITE, 'purchases');
    }
    throw err;
  }
}

export async function completePosSaleTx(params: {
  cart: CartItem[];
  customerId: string;
  customerName: string;
  customerPhone: string;
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  timezone: string;
  cashierName: string;
  userId: string;
}): Promise<{ sale: Sale; items: SaleItem[] }> {
  const invoiceNumber = generateInvoiceNumber(params.timezone);
  const saleDate = getDateInTimezone(new Date(), params.timezone);
  const saleRef = doc(collection(db, 'sales'));
  const builtSaleItems: SaleItem[] = [];
  const hasRegisteredCustomer = Boolean(params.customerId && params.customerId !== 'walk-in');

  let finalSubtotal = 0;
  let finalDiscount = 0;
  let finalTaxAmount = 0;
  let finalTotalAmount = 0;
  let finalPaidAmount = 0;
  let finalDueAmount = 0;
  let finalPaymentStatus: PaymentStatus = params.paymentStatus;
  let resolvedCustomerId = hasRegisteredCustomer ? params.customerId : 'walk-in';
  let resolvedCustomerName = params.customerName;
  let resolvedCustomerPhone = params.customerPhone;

  try {
    await runTransaction(db, async (tx) => {
      const productSnaps: DocumentSnapshot[] = [];
      let authSubtotal = 0;

      for (const item of params.cart) {
        if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
          throw new Error(`Invalid quantity for "${item.product.name}".`);
        }
        const pSnap = await tx.get(doc(db, 'products', item.product.id));
        if (!pSnap.exists()) {
          throw new Error(`Product "${item.product.name}" no longer exists.`);
        }
        const pData = pSnap.data();
        const liveStock = Number(pData?.stock || 0);
        if (liveStock < item.quantity) {
          throw new Error(
            `Insufficient stock for "${pData?.name}". Available: ${liveStock}, Requested: ${item.quantity}.`
          );
        }
        const unitPrice = Number(pData?.sellingPrice || 0);
        authSubtotal += Number((unitPrice * item.quantity).toFixed(2));
        productSnaps.push(pSnap);
      }

      authSubtotal = Number(authSubtotal.toFixed(2));
      finalSubtotal = authSubtotal;
      finalDiscount = Number(Math.min(authSubtotal, Math.max(0, params.discount)).toFixed(2));
      const taxableBase = Math.max(0, finalSubtotal - finalDiscount);
      const safeTaxRate = Math.min(100, Math.max(0, Number(params.taxRate) || 0));
      finalTaxAmount = Number(((taxableBase * safeTaxRate) / 100).toFixed(2));
      finalTotalAmount = Number((taxableBase + finalTaxAmount).toFixed(2));

      if (params.paymentStatus === 'Unpaid') {
        finalPaidAmount = 0;
        finalDueAmount = finalTotalAmount;
        finalPaymentStatus = finalTotalAmount <= 0 ? 'Paid' : 'Unpaid';
      } else if (params.paymentStatus === 'Partially Paid') {
        if (finalTotalAmount <= 0 || !Number.isFinite(params.paidAmount) || params.paidAmount <= 0) {
          throw new Error('Partial payment amount must be greater than 0.');
        }
        if (params.paidAmount >= finalTotalAmount) {
          finalPaidAmount = finalTotalAmount;
          finalDueAmount = 0;
          finalPaymentStatus = 'Paid';
        } else {
          finalPaidAmount = Number(params.paidAmount.toFixed(2));
          finalDueAmount = Number((finalTotalAmount - finalPaidAmount).toFixed(2));
          finalPaymentStatus = 'Partially Paid';
        }
      } else {
        finalPaidAmount = finalTotalAmount;
        finalDueAmount = 0;
        finalPaymentStatus = 'Paid';
      }

      let custSnap: DocumentSnapshot | null = null;
      if (hasRegisteredCustomer) {
        custSnap = await tx.get(doc(db, 'customers', params.customerId));
        if (custSnap.exists()) {
          resolvedCustomerName = String(custSnap.data()?.fullName || params.customerName);
          resolvedCustomerPhone = String(custSnap.data()?.phone || params.customerPhone);
        } else {
          resolvedCustomerId = 'walk-in';
          resolvedCustomerName = 'Walk-in Customer';
          resolvedCustomerPhone = '';
        }
      }

      tx.set(saleRef, {
        invoiceNumber,
        customerId: resolvedCustomerId,
        customerName: resolvedCustomerName.slice(0, 120),
        customerPhone: resolvedCustomerPhone.slice(0, 30),
        subtotal: finalSubtotal,
        discount: finalDiscount,
        taxAmount: finalTaxAmount,
        totalAmount: finalTotalAmount,
        paidAmount: finalPaidAmount,
        dueAmount: finalDueAmount,
        paymentMethod: params.paymentMethod,
        paymentStatus: finalPaymentStatus,
        orderType: 'pos',
        orderId: '',
        saleDate,
        cashierName: params.cashierName.slice(0, 100),
        createdBy: params.userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      params.cart.forEach((item, idx) => {
        const pSnap = productSnaps[idx];
        const pData = pSnap.data();
        if (!pData) throw new Error('Product snapshot missing.');
        const prevStock = Number(pData.stock || 0);
        const qty = Number(item.quantity.toFixed(4));
        const newStock = Number((prevStock - qty).toFixed(4));
        const unitPrice = Number(pData.sellingPrice);
        const purchasePrice = Number(pData.purchasePrice);
        const lineTotal = Number((unitPrice * qty).toFixed(2));

        tx.update(doc(db, 'products', item.product.id), {
          stock: newStock,
          updatedAt: serverTimestamp(),
        });

        const itemRef = doc(collection(db, 'saleItems'));
        const saleItemPayload = {
          saleId: saleRef.id,
          productId: item.product.id,
          productName: String(pData.name),
          unitPrice,
          purchasePrice,
          quantity: qty,
          lineTotal,
          saleDate,
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        };
        tx.set(itemRef, saleItemPayload);

        builtSaleItems.push({
          id: itemRef.id,
          ...saleItemPayload,
          createdAt: new Date(),
        });

        tx.set(doc(collection(db, 'inventoryMovements')), {
          productId: item.product.id,
          productName: String(pData.name),
          type: 'sale',
          quantityChange: Number((-qty).toFixed(4)),
          previousStock: prevStock,
          newStock,
          referenceId: saleRef.id,
          reason: `POS Sale ${invoiceNumber}`,
          actorName: params.cashierName.slice(0, 100),
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        });
      });

      if (resolvedCustomerId !== 'walk-in' && custSnap && custSnap.exists()) {
        const prevPurchases = Number(custSnap.data()?.totalPurchases || 0);
        const prevSpent = Number(custSnap.data()?.totalSpent || 0);
        tx.update(doc(db, 'customers', resolvedCustomerId), {
          totalPurchases: prevPurchases + 1,
          totalSpent: Number((prevSpent + finalTotalAmount).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }

      if (finalPaidAmount > 0) {
        tx.set(doc(collection(db, 'payments')), {
          referenceType: 'sale',
          referenceId: saleRef.id,
          referenceNumber: invoiceNumber,
          partyName: resolvedCustomerName.slice(0, 120),
          amount: finalPaidAmount,
          paymentMethod: params.paymentMethod,
          paymentDate: saleDate,
          notes: `POS checkout ${invoiceNumber}`,
          createdBy: params.userId,
          createdAt: serverTimestamp(),
        });
      }
    });

    const createdSale: Sale = {
      id: saleRef.id,
      invoiceNumber,
      customerId: resolvedCustomerId,
      customerName: resolvedCustomerName,
      customerPhone: resolvedCustomerPhone,
      subtotal: finalSubtotal,
      discount: finalDiscount,
      taxAmount: finalTaxAmount,
      totalAmount: finalTotalAmount,
      paidAmount: finalPaidAmount,
      dueAmount: finalDueAmount,
      paymentMethod: params.paymentMethod,
      paymentStatus: finalPaymentStatus,
      orderType: 'pos',
      orderId: '',
      saleDate,
      cashierName: params.cashierName,
      createdBy: params.userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    return { sale: createdSale, items: builtSaleItems };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.WRITE, 'sales');
    }
    throw err;
  }
}

export async function createOnlineOrderTx(params: {
  userId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  items: StoreCartEntry[];
  settings: ShopSettings;
}): Promise<{ order: Order; items: OrderItem[] }> {
  if (!params.items.length) {
    throw new Error('Your cart is empty.');
  }

  const orderNumber = generateOrderNumber(params.settings.timezone || 'Asia/Dhaka');
  const orderRef = doc(collection(db, 'orders'));
  const builtItems: OrderItem[] = [];

  let subtotal = 0;
  let discount = 0;
  let taxAmount = 0;
  let deliveryFee = 0;
  let totalAmount = 0;
  let totalItemCount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const resolvedRows: {
        productId: string;
        productName: string;
        unitPrice: number;
        discountPercent: number;
        sellingPrice: number;
        quantity: number;
        lineTotal: number;
        unit: ProductUnit;
        imageUrl: string;
      }[] = [];

      for (const entry of params.items) {
        if (!Number.isFinite(entry.quantity) || entry.quantity <= 0) {
          throw new Error('Invalid cart quantity.');
        }
        const pSnap = await tx.get(doc(db, 'products', entry.productId));
        if (!pSnap.exists()) {
          throw new Error('One or more products in your cart are no longer available.');
        }
        const pData = pSnap.data();
        const liveStock = Number(pData?.stock || 0);
        if (liveStock < entry.quantity) {
          throw new Error(
            `Only ${liveStock} ${pData?.unit || 'units'} of "${pData?.name}" available right now.`
          );
        }
        const unitPrice = Number(pData?.sellingPrice || 0);
        const discountPct = Number(pData?.discountPercent || 0);
        const effectiveUnitPrice = getDiscountedPrice(unitPrice, discountPct);
        const qty = Number(entry.quantity.toFixed(4));
        const grossLine = Number((unitPrice * qty).toFixed(2));
        const netLine = Number((effectiveUnitPrice * qty).toFixed(2));

        subtotal += grossLine;
        discount += Math.max(0, Number((grossLine - netLine).toFixed(2)));
        totalItemCount += qty >= 1 ? Math.round(qty) : 1;

        resolvedRows.push({
          productId: entry.productId,
          productName: String(pData?.name || 'Product').slice(0, 120),
          unitPrice,
          discountPercent: discountPct,
          sellingPrice: effectiveUnitPrice,
          quantity: qty,
          lineTotal: netLine,
          unit: (pData?.unit || 'pcs') as ProductUnit,
          imageUrl: sanitizeImageUrl(pData?.imageUrl).slice(0, 1000),
        });
      }

      subtotal = Number(subtotal.toFixed(2));
      discount = Number(discount.toFixed(2));
      const netMerchandise = Math.max(0, Number((subtotal - discount).toFixed(2)));
      const taxRate = Math.min(100, Math.max(0, Number(params.settings.taxRate || 0)));
      taxAmount = Number(((netMerchandise * taxRate) / 100).toFixed(2));

      const configuredFee = Math.max(0, Number(params.settings.deliveryFee ?? 60));
      const freeThreshold = Math.max(0, Number(params.settings.freeDeliveryThreshold ?? 1500));
      deliveryFee =
        freeThreshold > 0 && netMerchandise >= freeThreshold ? 0 : Number(configuredFee.toFixed(2));
      totalAmount = Number((netMerchandise + taxAmount + deliveryFee).toFixed(2));
      totalItemCount = Math.max(1, Math.min(100, totalItemCount));

      const cleanOrderPayload = {
        orderNumber,
        userId: params.userId,
        customerName: params.customerName.trim().slice(0, 120),
        customerPhone: params.customerPhone.trim().slice(0, 30),
        deliveryAddress: params.deliveryAddress.trim().slice(0, 300),
        deliveryInstructions: params.deliveryInstructions.trim().slice(0, 300),
        subtotal,
        discount,
        taxAmount,
        deliveryFee,
        totalAmount,
        paymentMethod: 'Cash on Delivery' as const,
        paymentStatus: 'Unpaid' as const,
        status: 'Pending' as OrderStatus,
        orderType: 'online' as const,
        stockDeducted: false,
        linkedSaleId: '',
        itemCount: totalItemCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(orderRef, cleanOrderPayload);

      for (const row of resolvedRows) {
        const itemRef = doc(collection(db, 'orderItems'));
        const itemPayload = {
          orderId: orderRef.id,
          userId: params.userId,
          productId: row.productId,
          productName: row.productName,
          unitPrice: row.unitPrice,
          discountPercent: row.discountPercent,
          sellingPrice: row.sellingPrice,
          quantity: row.quantity,
          lineTotal: row.lineTotal,
          unit: row.unit,
          imageUrl: row.imageUrl,
          createdAt: serverTimestamp(),
        };
        tx.set(itemRef, itemPayload);
        builtItems.push({
          id: itemRef.id,
          ...itemPayload,
          createdAt: new Date(),
        });
      }
    });

    const createdOrder: Order = {
      id: orderRef.id,
      orderNumber,
      userId: params.userId,
      customerName: params.customerName.trim(),
      customerPhone: params.customerPhone.trim(),
      deliveryAddress: params.deliveryAddress.trim(),
      deliveryInstructions: params.deliveryInstructions.trim(),
      subtotal,
      discount,
      taxAmount,
      deliveryFee,
      totalAmount,
      paymentMethod: 'Cash on Delivery',
      paymentStatus: 'Unpaid',
      status: 'Pending',
      orderType: 'online',
      stockDeducted: false,
      linkedSaleId: '',
      itemCount: totalItemCount,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    return { order: createdOrder, items: builtItems };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    }
    throw err;
  }
}

export async function cancelOwnPendingOrderTx(orderId: string): Promise<void> {
  const orderRef = doc(db, 'orders', orderId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order not found.');
      if (snap.data().status !== 'Pending') {
        throw new Error('Only pending orders can be cancelled by the customer.');
      }
      tx.update(orderRef, {
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
    throw err;
  }
}

export async function updateOnlineOrderStatusTx(params: {
  order: Order;
  items: OrderItem[];
  nextStatus: OrderStatus;
  nextPaymentStatus?: 'Paid' | 'Unpaid';
  matchingCustomer?: Customer;
  timezone: string;
  actorName: string;
  userId: string;
}): Promise<void> {
  const orderRef = doc(db, 'orders', params.order.id);
  const saleDate = getDateInTimezone(new Date(), params.timezone);
  const invoiceNumber = generateInvoiceNumber(params.timezone);

  const shouldDeductStockNow =
    !params.order.stockDeducted &&
    params.nextStatus !== 'Pending' &&
    params.nextStatus !== 'Cancelled';
  const shouldRestoreStockNow =
    params.order.stockDeducted && params.nextStatus === 'Cancelled';

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order no longer exists.');
      const liveOrder = orderSnap.data() as Omit<Order, 'id'>;

      const productSnaps: DocumentSnapshot[] = [];
      if (shouldDeductStockNow || shouldRestoreStockNow) {
        for (const item of params.items) {
          const pSnap = await tx.get(doc(db, 'products', item.productId));
          if (!pSnap.exists()) {
            throw new Error(`Product "${item.productName}" no longer exists in catalog.`);
          }
          if (shouldDeductStockNow) {
            const avail = Number(pSnap.data()?.stock || 0);
            if (avail < item.quantity) {
              throw new Error(
                `Insufficient stock for "${item.productName}". Available: ${avail}, Ordered: ${item.quantity}.`
              );
            }
          }
          productSnaps.push(pSnap);
        }
      }

      let linkedSaleSnap: DocumentSnapshot | null = null;
      if (liveOrder.linkedSaleId) {
        linkedSaleSnap = await tx.get(doc(db, 'sales', liveOrder.linkedSaleId));
      }

      let customerSnap: DocumentSnapshot | null = null;
      if (shouldDeductStockNow && params.matchingCustomer) {
        customerSnap = await tx.get(doc(db, 'customers', params.matchingCustomer.id));
      }

      const targetPaymentStatus: 'Paid' | 'Unpaid' =
        params.nextPaymentStatus ||
        (params.nextStatus === 'Delivered' ? 'Paid' : liveOrder.paymentStatus);

      let nextLinkedSaleId = liveOrder.linkedSaleId || '';
      let nextStockDeducted = liveOrder.stockDeducted;

      if (shouldDeductStockNow) {
        const saleRef = doc(collection(db, 'sales'));
        nextLinkedSaleId = saleRef.id;
        nextStockDeducted = true;

        let resolvedCustomerId = 'walk-in';
        if (customerSnap && customerSnap.exists()) {
          resolvedCustomerId = customerSnap.id;
          const prevPurchases = Number(customerSnap.data()?.totalPurchases || 0);
          const prevSpent = Number(customerSnap.data()?.totalSpent || 0);
          tx.update(doc(db, 'customers', customerSnap.id), {
            totalPurchases: prevPurchases + 1,
            totalSpent: Number((prevSpent + liveOrder.totalAmount).toFixed(2)),
            updatedAt: serverTimestamp(),
          });
        } else {
          const newCustRef = doc(collection(db, 'customers'));
          resolvedCustomerId = newCustRef.id;
          tx.set(newCustRef, {
            fullName: liveOrder.customerName.slice(0, 120),
            phone: liveOrder.customerPhone.slice(0, 30),
            email: '',
            address: liveOrder.deliveryAddress.slice(0, 300),
            totalPurchases: 1,
            totalSpent: Number(liveOrder.totalAmount.toFixed(2)),
            createdBy: params.userId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const isPaid = targetPaymentStatus === 'Paid';
        tx.set(saleRef, {
          invoiceNumber,
          customerId: resolvedCustomerId,
          customerName: liveOrder.customerName.slice(0, 120),
          customerPhone: liveOrder.customerPhone.slice(0, 30),
          subtotal: liveOrder.subtotal,
          discount: liveOrder.discount,
          taxAmount: liveOrder.taxAmount,
          totalAmount: liveOrder.totalAmount,
          paidAmount: isPaid ? liveOrder.totalAmount : 0,
          dueAmount: isPaid ? 0 : liveOrder.totalAmount,
          paymentMethod: 'Cash on Delivery',
          paymentStatus: targetPaymentStatus,
          orderType: 'online',
          orderId: params.order.id,
          saleDate,
          cashierName: params.actorName.slice(0, 100),
          createdBy: params.userId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        params.items.forEach((item, idx) => {
          const pSnap = productSnaps[idx];
          const pData = pSnap.data();
          if (!pData) return;
          const prevStock = Number(pData.stock || 0);
          const qty = Number(item.quantity.toFixed(4));
          const newStock = Number((prevStock - qty).toFixed(4));
          const purchasePrice = Number(pData.purchasePrice || 0);

          tx.update(doc(db, 'products', item.productId), {
            stock: newStock,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(collection(db, 'saleItems')), {
            saleId: saleRef.id,
            productId: item.productId,
            productName: item.productName,
            unitPrice: item.sellingPrice,
            purchasePrice,
            quantity: qty,
            lineTotal: item.lineTotal,
            saleDate,
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });

          tx.set(doc(collection(db, 'inventoryMovements')), {
            productId: item.productId,
            productName: item.productName,
            type: 'sale',
            quantityChange: Number((-qty).toFixed(4)),
            previousStock: prevStock,
            newStock,
            referenceId: saleRef.id,
            reason: `Online Order ${liveOrder.orderNumber} (${params.nextStatus})`,
            actorName: params.actorName.slice(0, 100),
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });
        });

        if (isPaid && liveOrder.totalAmount > 0) {
          tx.set(doc(collection(db, 'payments')), {
            referenceType: 'sale',
            referenceId: saleRef.id,
            referenceNumber: invoiceNumber,
            partyName: liveOrder.customerName.slice(0, 120),
            amount: liveOrder.totalAmount,
            paymentMethod: 'Cash on Delivery',
            paymentDate: saleDate,
            notes: `COD payment collected for ${liveOrder.orderNumber}`,
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });
        }
      } else if (shouldRestoreStockNow) {
        nextStockDeducted = false;
        params.items.forEach((item, idx) => {
          const pSnap = productSnaps[idx];
          const pData = pSnap.data();
          if (!pData) return;
          const prevStock = Number(pData.stock || 0);
          const qty = Number(item.quantity.toFixed(4));
          const newStock = Number((prevStock + qty).toFixed(4));

          tx.update(doc(db, 'products', item.productId), {
            stock: newStock,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(collection(db, 'inventoryMovements')), {
            productId: item.productId,
            productName: item.productName,
            type: 'stock_in',
            quantityChange: qty,
            previousStock: prevStock,
            newStock,
            referenceId: params.order.id,
            reason: `Stock restored — Online Order ${liveOrder.orderNumber} cancelled`,
            actorName: params.actorName.slice(0, 100),
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });
        });
      } else if (
        linkedSaleSnap &&
        linkedSaleSnap.exists() &&
        targetPaymentStatus === 'Paid' &&
        linkedSaleSnap.data()?.paymentStatus !== 'Paid'
      ) {
        const sData = linkedSaleSnap.data();
        const total = Number(sData?.totalAmount || liveOrder.totalAmount);
        const due = Math.max(0, Number(sData?.dueAmount || total));
        tx.update(doc(db, 'sales', linkedSaleSnap.id), {
          paidAmount: total,
          dueAmount: 0,
          paymentStatus: 'Paid',
          updatedAt: serverTimestamp(),
        });
        if (due > 0) {
          tx.set(doc(collection(db, 'payments')), {
            referenceType: 'sale',
            referenceId: linkedSaleSnap.id,
            referenceNumber: String(sData?.invoiceNumber || liveOrder.orderNumber),
            partyName: liveOrder.customerName.slice(0, 120),
            amount: due,
            paymentMethod: 'Cash on Delivery',
            paymentDate: saleDate,
            notes: `COD payment collected on delivery (${liveOrder.orderNumber})`,
            createdBy: params.userId,
            createdAt: serverTimestamp(),
          });
        }
      }

      tx.update(orderRef, {
        status: params.nextStatus,
        paymentStatus: targetPaymentStatus,
        stockDeducted: nextStockDeducted,
        linkedSaleId: nextLinkedSaleId,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${params.order.id}`);
    }
    throw err;
  }
}

export async function saveCustomerCartDoc(
  userId: string,
  items: StoreCartEntry[],
  wishlistIds: string[]
): Promise<void> {
  try {
    await setDoc(doc(db, 'customerCarts', userId), {
      items: items.slice(0, 50).map((it) => ({
        productId: it.productId,
        quantity: Number(Math.max(1, it.quantity).toFixed(4)),
      })),
      wishlistIds: Array.from(new Set(wishlistIds)).slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customerCarts/${userId}`);
  }
}

export async function subscribeNewsletterDoc(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase().slice(0, 160);
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  try {
    await addDoc(collection(db, 'newsletterSubscribers'), {
      email: cleanEmail,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'newsletterSubscribers');
  }
}

export async function settleDuePaymentTx(params: {
  referenceType: 'sale' | 'purchase';
  referenceId: string;
  referenceNumber: string;
  partyName: string;
  amount: number;
  paymentMethod: PaymentMethod | 'Bank Transfer';
  timezone: string;
  userId: string;
}): Promise<void> {
  const collectionName = params.referenceType === 'sale' ? 'sales' : 'purchases';
  const docRef = doc(db, collectionName, params.referenceId);
  const paymentRef = doc(collection(db, 'payments'));
  const today = getDateInTimezone(new Date(), params.timezone);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        throw new Error(
          params.referenceType === 'sale' ? 'Invoice not found.' : 'Purchase order not found.'
        );
      }
      const curPaid = Number(snap.data().paidAmount || 0);
      const total = Number(snap.data().totalAmount || 0);
      const nextPaid = Number(Math.min(total, curPaid + params.amount).toFixed(2));
      const nextDue = Number(Math.max(0, total - nextPaid).toFixed(2));
      const nextStatus: PaymentStatus = nextDue <= 0.009 ? 'Paid' : 'Partially Paid';

      tx.update(docRef, {
        paidAmount: nextPaid,
        dueAmount: nextDue,
        paymentStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(paymentRef, {
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        referenceNumber: params.referenceNumber,
        partyName: params.partyName.slice(0, 120),
        amount: params.amount,
        paymentMethod: params.paymentMethod,
        paymentDate: today,
        notes: `Due settlement for ${params.referenceNumber}`,
        createdBy: params.userId,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.UPDATE, `${collectionName}/${params.referenceId}`);
    }
    throw err;
  }
}

export async function saveShopSettingsDoc(
  settingsData: Omit<ShopSettings, 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'shop'), {
      ...settingsData,
      deliveryFee: Number(Math.max(0, Number(settingsData.deliveryFee ?? 60)).toFixed(2)),
      freeDeliveryThreshold: Number(
        Math.max(0, Number(settingsData.freeDeliveryThreshold ?? 1500)).toFixed(2)
      ),
      logoUrl: sanitizeImageUrl(settingsData.logoUrl).slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/shop');
  }
}

export async function updateStaffRoleDoc(staffId: string, role: UserRole): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', staffId), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${staffId}`);
  }
}

export async function toggleStaffActiveDoc(staffId: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', staffId), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${staffId}`);
  }
}

export async function saveStaffInviteDoc(
  email: string,
  role: 'admin' | 'manager' | 'cashier',
  assignedBy: string
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  try {
    await setDoc(doc(db, 'staffInvites', normalized), {
      email: normalized,
      role,
      assignedBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staffInvites/${normalized}`);
  }
}

export async function deleteStaffInviteDoc(email: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffInvites', email));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staffInvites/${email}`);
  }
}
