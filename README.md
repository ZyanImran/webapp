# Smart Grocery Shop Management System

A production-quality, real-time grocery retail management platform built with React, TypeScript, Tailwind CSS, and Firebase (Authentication, Cloud Firestore, and Firebase Storage).

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React
- **Backend & Database**: Firebase Authentication, Cloud Firestore (atomic transactions & batched writes), Firebase Storage
- **Reporting & Exports**: SVG Analytics Charts, CSV Export, PDF Invoice Generation (`jsPDF`) + Print Stylesheet
- **Localization Defaults**: Bangladeshi Taka (`৳ BDT`), `Asia/Dhaka` timezone

## Core Modules & Role-Based Access Control (RBAC)

- **Admin**: Full access to all modules, shop settings, tax/currency configuration, and staff role assignment.
- **Manager**: Products, Categories, Inventory (stock in/out/adjustments), Customers, Suppliers, Purchases, and Financial/Profit Reports.
- **Cashier**: Sales / POS terminal, Customer lookup/registration, Billing / Invoices, and operational Dashboard.

Permissions are enforced both in the UI and server-side via hardened `firestore.rules`.

## Installation & Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment / Firebase:
   - In AI Studio, `firebase-applet-config.json` is automatically provisioned.
   - For external hosting, copy `.env.example` or populate `firebase-applet-config.json` with your Firebase Web App config (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, `firestoreDatabaseId`).
3. Enable Authentication providers in Firebase Console:
   - **Google Sign-In** (enabled by default in AI Studio provisioning)
   - **Email/Password** (enable under *Firebase Console → Authentication → Sign-in method* if staff sign in with email & password)
4. Deploy Firestore Security Rules:
   ```bash
   firebase deploy --only firestore:rules
   ```
5. Start the development server on port 3000:
   ```bash
   npm run dev
   ```

## Production Build & Deployment

Build the production bundle:
```bash
npm run build
```
Deploy to Firebase Hosting:
```bash
firebase deploy --only hosting,firestore:rules
```
