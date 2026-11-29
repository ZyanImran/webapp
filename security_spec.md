# Firestore Security Specification — Freshly Smart Groceries

## 1. Data Invariants
1. **Verified Identity**: Every authenticated write and protected read requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **No Self-Escalation**: Uninvited self-registration creates `role: 'customer'` exclusively. Users cannot create or update their `users/{uid}` document with `'admin'`, `'manager'`, or `'cashier'` unless they match the verified bootstrap admin (`imamibn06@gmail.com`) or hold an admin-issued `staffInvites` document.
3. **Strict Schema & Size Bounds**: Every collection enforces exact required/allowed key sets (`hasAll` + `hasOnly`), string length bounds, numeric non-negativity (`>= 0`), and valid enum sets synchronized with `firebase-blueprint.json`.
4. **Negative Stock & Customer Inventory Tampering Prohibition**: `products.stock` and `products.minStock` must always be `>= 0`. Customers have read-only access to products/categories and can never write to `products`, `sales`, `customers`, or `inventoryMovements`. Cashiers may only decrement stock during POS checkout.
5. **Relational & Order Integrity**:
   - Online orders created by customers must set `userId == request.auth.uid`, `status == 'Pending'`, `paymentStatus == 'Unpaid'`, `stockDeducted == false`, and `linkedSaleId == ''`.
   - `orderItems` must reference an atomic/existing `orders` document (`existsAfter`) and an existing `products` document (`exists`), with `userId == request.auth.uid`.
   - Online orders can only be confirmed, packed, dispatched, or invoiced by active Admins/Managers (`isAdminOrManager()`), which atomically deducts stock and records `inventoryMovements` + `sales`.
6. **Immutable Audit Ledger**: `inventoryMovements` records are append-only (`update` and `delete` strictly denied).
7. **PII Isolation**: Customer PII in `users`, `orders`, `orderItems`, and `customerCarts` is strictly restricted to the owning user (`request.auth.uid`) or active staff (`orders`/`orderItems`) / admins (`users`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Product Creation**: Anonymous client attempts `POST /products` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts to create an order or sale -> `PERMISSION_DENIED`.
3. **Self-Admin/Staff Privilege Escalation**: Public customer creates `users/{uid}` with `role: 'admin'` or `'cashier'` -> `PERMISSION_DENIED`.
4. **Customer/Cashier Role Tampering**: User updates their own `users/{uid}` changing `role` -> `PERMISSION_DENIED`.
5. **Shadow Ghost Field Injection**: User creates `orders/o1` with extra undeclared field `overridePrice: 1` -> `PERMISSION_DENIED`.
6. **Customer Stock Manipulation**: Customer updates `products/p1` setting `stock: 0` -> `PERMISSION_DENIED`.
7. **Order Status Shortcutting**: Customer creates `orders/o1` with `status: 'Delivered'` or `paymentStatus: 'Paid'` -> `PERMISSION_DENIED`.
8. **Cross-User Order Read / List**: Customer A attempts `GET /orders/orderBelongingToB` or un-filtered `LIST /orders` -> `PERMISSION_DENIED`.
9. **Oversized ID Poisoning**: Attacker writes to `/orders/<200-char-invalid-id>` -> `PERMISSION_DENIED`.
10. **Audit Ledger Tampering**: Admin or Manager attempts to update or delete `/inventoryMovements/m1` -> `PERMISSION_DENIED`.
11. **Client Timestamp Forgery**: User submits `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
12. **Customer Reading Suppliers or POS Ledger**: Customer attempts `GET /suppliers/s1`, `GET /purchases/pur1`, or `GET /sales/s1` -> `PERMISSION_DENIED`.
