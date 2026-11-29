# Security Summary

**Reviewed Files**: 37
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unsafe Image URLs | `src/lib/format.ts`, `src/components/ui/ImageWithFallback.tsx`, `firestore.rules` | 6–21, 18, 110–120 | Product, category, and shop logo URLs accepted arbitrary schemes (such as `javascript:` or `data:`) in form state, rendering, and Firestore writes. | High | Fixed | Added `sanitizeImageUrl()` to allow only `https://`, `http://`, `/src/assets/...`, and `/assets/...`, enforced it in `ImageWithFallback`, form handlers, `firestoreService.ts`, and `isSafeImageUrl()` in `firestore.rules`. |
| Client-Trusted Transaction Totals | `src/services/firestoreService.ts` | 384–418, 548–597 | `createPurchaseTx` and `completePosSaleTx` stored client-computed subtotal, discount, tax, total, paid, and due amounts directly inside `runTransaction` instead of deriving them from live product documents. | High | Fixed | Recomputed line totals, subtotal, clamped discount, tax (`taxRate`), total payable, paid/due amounts, and payment status inside `runTransaction` from authoritative Firestore `sellingPrice` and live stock, and verified customer existence. |
| Due Settlement Amount Tampering | `firestore.rules` | 541–549, 581–589 | Non-admin managers or cashiers settling open `purchases` or `sales` dues could submit arbitrary or negative `paidAmount`/`dueAmount` changes to reduce paid totals or mark invoices settled without paying. | High | Fixed | Restricted non-admin updates on `purchases` and `sales` to monotonic progress (`incoming().paidAmount >= existing().paidAmount`, `incoming().paidAmount <= existing().totalAmount`, `incoming().dueAmount <= existing().dueAmount`) with balance conservation within rounding tolerance (`0.02`). |
| Admin Self-Lockout | `firestore.rules` | 390–393 | An administrator updating their own profile document could accidentally set `isActive: false` or demote their own `role`, potentially locking out administration. | Medium | Fixed | Added a guard on `users/{userId}` updates preventing an admin from deactivating (`isActive == true`) or changing the role (`role == existing().role`) on their own UID. |
| Cashier Customer Stats & Contact Scope | `firestore.rules`, `src/components/modules/CustomersView.tsx` | 490–500, 21 | Cashiers could edit customer contact fields only if `totalPurchases`/`totalSpent` were untouched, or increment stats, without an explicit distinction between profile edits and sale stat updates. | Medium | Fixed | Split cashier update rules on `customers/{customerId}` to allow editing contact fields (`fullName`, `phone`, `email`, `address`) only when purchase counters remain unchanged, or monotonically incrementing `totalPurchases` and `totalSpent` during a sale. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Role-Based Access Control | `firestore.rules` | Global default-deny rule blocks unauthenticated access; all reads and writes require verified Firebase Auth email tokens and active staff profiles (`admin`, `manager`, `cashier`). |
| Inventory Consistency | `src/services/firestoreService.ts` | Stock adjustments, purchases, and POS sales execute inside Firestore `runTransaction` blocks, preventing negative stock and recording immutable `inventoryMovements` audit logs. |
| Storage Upload Restrictions | `storage.rules` | Firebase Storage rules restrict uploads to verified active admins/managers (`categories/*`, `products/*`, `settings/*`), enforce image content types, and cap file size at 5 MB. |
| CSV & PDF Invoice Output | `src/lib/format.ts` | CSV exports escape commas, quotes, and newlines; PDF generation uses `jsPDF` structured text APIs with ASCII currency mapping and text wrapping rather than HTML-to-PDF rendering. |
| Dependency Audit (`bun audit`) | `package.json`, `bun.lock` | `bun audit` flagged 2 advisories in transitive Node-only `@grpc/grpc-js@1.9.16` under `firebase` (`^13.4.0`). The client Vite SPA uses browser WebChannel/fetch transport rather than `@grpc/grpc-js`. |

## PoC Verification

### 1. Unsafe Image URL Schemes Blocked Across Client & Rules

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URL Scheme Handling |
| Impact | High |
| Affected File | `src/lib/format.ts:6`, `src/components/ui/ImageWithFallback.tsx:18`, `firestore.rules:110` |
| Test Scenario | Submitting `javascript:alert(1)` or `data:text/html,<script>alert(1)</script>` as a product, category, or shop logo `imageUrl`. |

#### How It Was Fixed
Added a shared `sanitizeImageUrl()` allowlist accepting only `https://`, `http://`, `/src/assets/`, and `/assets/` paths, enforced it in form validation, UI rendering, service writes, and `isSafeImageUrl()` inside `firestore.rules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `javascript:alert(1)` is entered in Products/Categories/Settings or sent to `saveProductDoc`. | Input reaches URL validator |
| 2 | `sanitizeImageUrl()` (`src/lib/format.ts:6-21`) checks `/src/assets/`, `/assets/`, and `new URL(trimmed).protocol` against `https:` / `http:`. | Returns `""` (empty string) |
| 3 | Direct Firestore write bypassing the UI reaches `isSafeImageUrl(data.imageUrl)` (`firestore.rules:110-120`). | Rejected by regex allowlist |

#### Conclusion
**Fix Verified** - Disallowed URL schemes are stripped before rendering or saving in the app and rejected at the database layer by `firestore.rules`.

---

### 2. Server-Validated Pricing & Stock Totals Inside POS Checkout Transaction

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Tampered Financial Totals |
| Impact | High |
| Affected File | `src/services/firestoreService.ts:544-598` |
| Test Scenario | Calling `completePosSaleTx` with modified client totals (`subtotal: 1`, `totalAmount: 1`) for an item whose Firestore `sellingPrice` is `500`. |

#### How It Was Fixed
`completePosSaleTx` now reads every product document inside `runTransaction`, verifies live stock, computes `authSubtotal` from Firestore `pData.sellingPrice`, clamps `discount` (`0 <= discount <= subtotal`), applies `taxRate`, and derives `totalAmount`, `paidAmount`, and `dueAmount` before writing `sales` and `saleItems`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `completePosSaleTx` receives cart items and tampered total parameters. | Enters `runTransaction` (`src/services/firestoreService.ts:544`) |
| 2 | Loop reads `pSnap = await tx.get(doc(db, 'products', item.product.id))` and adds `pData.sellingPrice * item.quantity` (`src/services/firestoreService.ts:552-565`). | Computes authoritative `authSubtotal` |
| 3 | Discount is clamped (`src/services/firestoreService.ts:570`), tax and `finalTotalAmount` are recalculated (`571-574`), and `sales` doc uses `final*` values (`612-630`). | Tampered client totals are ignored |

#### Conclusion
**Fix Verified** - POS sale documents always reflect live Firestore product prices, stock availability, and clamped tax/discount calculations.

---

### 3. Monotonic Due Settlement Guard in Firestore Security Rules

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Business Logic / Authorization Bypass |
| Impact | High |
| Affected File | `firestore.rules:541-549`, `firestore.rules:581-589` |
| Test Scenario | A signed-in non-admin Cashier/Manager sends an update to an unpaid `sales/{saleId}` or `purchases/{purchaseId}` document setting `paidAmount: 0`, `dueAmount: 0`, `paymentStatus: 'Paid'`. |

#### How It Was Fixed
Non-admin updates on `sales` and `purchases` are now limited to unsettled invoices (`existing().paymentStatus != 'Paid'`) and must increase or preserve `paidAmount`, keep `paidAmount <= existing().totalAmount`, reduce or preserve `dueAmount`, and conserve `paidAmount + dueAmount` within `0.02` of `existing().totalAmount`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-admin submits `updateDoc` with `paidAmount: 0, dueAmount: 0, paymentStatus: 'Paid'` on a `1000` due invoice. | Evaluated by `match /sales/{saleId}` (`firestore.rules:581-589`) |
| 2 | `isAdmin()` is false; rule checks `incoming().paidAmount + incoming().dueAmount >= existing().totalAmount - 0.02`. | `0 + 0 >= 999.98` evaluates to `false` |
| 3 | Firestore rejects the write with `PERMISSION_DENIED`. | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Non-admin staff cannot zero out due balances or inflate paid amounts beyond the invoice total.

---

### 4. Admin Self-Lockout Prevention

#### Summary
| Field | Value |
|---|---|
| Issue Type | Administrative Self-Denial of Service |
| Impact | Medium |
| Affected File | `firestore.rules:390-393` |
| Test Scenario | An admin sends an `updateDoc` targeting `/users/{theirOwnUid}` with `isActive: false` or `role: 'cashier'`. |

#### How It Was Fixed
Added `(userId != request.auth.uid || (incoming().isActive == true && incoming().role == existing().role))` to the admin branch of `match /users/{userId}` updates.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin submits an update to their own `/users/{uid}` setting `isActive: false`. | Evaluated at `firestore.rules:390-393` |
| 2 | `userId != request.auth.uid` is `false`, and `incoming().isActive == true` is `false`. | Expression evaluates to `false` |
| 3 | Firestore blocks the self-deactivation/demotion update. | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Administrators cannot deactivate or demote their own active admin profile.

---

### 5. Cashier Customer Profile Edits Isolated From Purchase Counters

#### Summary
| Field | Value |
|---|---|
| Issue Type | Improper Field-Level Authorization |
| Impact | Medium |
| Affected File | `firestore.rules:490-500` |
| Test Scenario | A cashier updates a customer's phone number while simultaneously attempting to set `totalSpent: 0` or decrement `totalPurchases`. |

#### How It Was Fixed
Split cashier `customers` update rules into two mutually exclusive conditions: contact edits (`fullName`, `phone`, `email`, `address`, `updatedAt`) require `totalPurchases` and `totalSpent` to remain unchanged, while checkout updates (`totalPurchases`, `totalSpent`, `updatedAt`) require both counters to be monotonically non-decreasing.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cashier attempts `updateDoc` changing both `phone` and `totalSpent: 0`. | Evaluated at `firestore.rules:490-500` |
| 2 | Contact branch fails (`affectedKeys().hasOnly(...)` rejects `totalSpent`, and equality fails); stats branch fails (`affectedKeys().hasOnly(...)` rejects `phone`, and `>=` rejects decrement). | Both branches evaluate to `false` |
| 3 | Firestore denies the update. | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Cashiers can update customer contact details without altering lifetime spend/purchase counters, and cannot reduce those counters during checkout.
