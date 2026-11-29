/**
 * Firestore Security Rules TDD Specification (Dirty Dozen Adversarial Suite)
 * Run with @firebase/rules-unit-testing against Firebase Emulator Suite when testing locally.
 */
import { readFileSync } from 'fs';

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated product create', collection: 'products', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email order or sale create', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Self-assigned staff/admin role on signup', collection: 'users', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'User self-escalation of role', collection: 'users', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow ghost field on order create', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Customer stock manipulation on product', collection: 'products', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Customer shortcutting order status to Confirmed/Paid', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Customer reading another customer order', collection: 'orders', op: 'get', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Invalid oversized document ID', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Inventory movement ledger deletion', collection: 'inventoryMovements', op: 'delete', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Forged client-side createdAt timestamp', collection: 'orders', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Customer reading supplier, purchase, or sales ledger', collection: 'suppliers', op: 'get', expected: 'PERMISSION_DENIED' },
];

export function verifyRulesContainAllCollections(): boolean {
  const rules = readFileSync('firestore.rules', 'utf8');
  const requiredMatches = [
    'match /users/{userId}',
    'match /staffInvites/{inviteId}',
    'match /categories/{categoryId}',
    'match /products/{productId}',
    'match /customers/{customerId}',
    'match /suppliers/{supplierId}',
    'match /purchases/{purchaseId}',
    'match /purchaseItems/{itemId}',
    'match /sales/{saleId}',
    'match /saleItems/{itemId}',
    'match /orders/{orderId}',
    'match /orderItems/{itemId}',
    'match /customerCarts/{userId}',
    'match /newsletterSubscribers/{subId}',
    'match /inventoryMovements/{movementId}',
    'match /payments/{paymentId}',
    'match /settings/{settingId}',
  ];
  return requiredMatches.every((m) => rules.includes(m));
}
