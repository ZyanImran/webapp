import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../lib/firebase';
import type { NavSection, UserProfile, UserRole } from '../types';

const BOOTSTRAP_ADMIN_EMAIL = 'imamibn06@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  isStaff: boolean;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateCustomerProfile: (params: {
    displayName: string;
    phone: string;
    address: string;
  }) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function isStaffRole(role: UserRole | undefined): boolean {
  return role === 'admin' || role === 'manager' || role === 'cashier';
}

export function canAccessSection(section: NavSection, role: UserRole | undefined): boolean {
  if (!role) return false;
  if (role === 'admin') return true;
  if (role === 'manager') {
    return [
      'dashboard',
      'orders',
      'products',
      'categories',
      'inventory',
      'customers',
      'suppliers',
      'purchases',
      'reports',
    ].includes(section);
  }
  if (role === 'cashier') {
    return ['dashboard', 'pos', 'customers', 'invoices'].includes(section);
  }
  return false;
}

export function getDefaultSectionForRole(role: UserRole | undefined): NavSection {
  if (role === 'cashier') return 'pos';
  return 'dashboard';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authVersion, setAuthVersion] = useState(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const ensureUserProfile = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) {
      setProfile(null);
      return;
    }

    const userRef = doc(db, 'users', firebaseUser.uid);
    let existingSnap;
    try {
      existingSnap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
    }

    if (!existingSnap.exists()) {
      const emailLower = (firebaseUser.email || '').trim().toLowerCase();
      let assignedRole: UserRole = 'customer';

      if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
        assignedRole = 'admin';
      } else if (emailLower) {
        try {
          const inviteSnap = await getDoc(doc(db, 'staffInvites', emailLower));
          if (inviteSnap.exists()) {
            const inviteRole = inviteSnap.data().role as UserRole;
            if (inviteRole === 'admin' || inviteRole === 'manager' || inviteRole === 'cashier') {
              assignedRole = inviteRole;
            }
          }
        } catch {
          // No staff invite found; stays customer
        }
      }

      const displayName =
        firebaseUser.displayName?.trim() ||
        emailLower.split('@')[0] ||
        'Customer';

      try {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          displayName: displayName.slice(0, 100),
          email: emailLower,
          role: assignedRole,
          isActive: true,
          phone: '',
          address: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${firebaseUser.uid}`);
      }
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser && firebaseUser.emailVerified) {
        setAuthReady(false);
      }
      setUser(firebaseUser);
      setAuthVersion((v) => v + 1);
      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) return;

    const currentUser = auth.currentUser || user;
    if (!currentUser) {
      return;
    }

    if (!currentUser.emailVerified) {
      setProfile(null);
      setAuthReady(true);
      return;
    }

    let cancelled = false;
    let unsubProfile: (() => void) | null = null;

    void (async () => {
      try {
        await ensureUserProfile(currentUser);
        if (cancelled) return;
        const userRef = doc(db, 'users', currentUser.uid);
        unsubProfile = onSnapshot(
          userRef,
          (snap) => {
            if (snap.exists()) {
              setProfile({ id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) });
            } else {
              setProfile(null);
            }
            setAuthReady(true);
          },
          (error) => {
            setAuthReady(true);
            handleFirestoreError(error, OperationType.GET, `users/${currentUser.uid}`);
          }
        );
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : 'Failed to load user profile.');
          setAuthReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (unsubProfile) unsubProfile();
    };
  }, [user, authVersion, ensureUserProfile]);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not enabled yet in Firebase Console. Please use Google Sign-In, or enable Email/Password under Authentication → Sign-in method.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid email or password. Please verify your credentials.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Please sign in instead.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters long.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in popup was closed before completing authentication.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a few moments before trying again.';
    }
    return err instanceof Error ? err.message : 'Authentication failed.';
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const signUpWithEmail = async (name: string, email: string, password: string) => {
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim() });
      }
      await sendEmailVerification(cred.user);
      setUser(cred.user);
      setAuthVersion((v) => v + 1);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const updateCustomerProfile = async (params: {
    displayName: string;
    phone: string;
    address: string;
  }) => {
    const currentUser = auth.currentUser || user;
    if (!currentUser) throw new Error('You must be signed in to update your profile.');
    const cleanName = params.displayName.trim().slice(0, 100);
    if (!cleanName) throw new Error('Full name is required.');
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        displayName: cleanName,
        phone: params.phone.trim().slice(0, 30),
        address: params.address.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      await updateProfile(currentUser, { displayName: cleanName });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const refreshAuthUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    if (refreshed?.emailVerified) {
      await refreshed.getIdToken(true);
      setAuthReady(false);
      setUser(refreshed);
      setAuthVersion((v) => v + 1);
      return true;
    }
    setUser(refreshed);
    setAuthVersion((v) => v + 1);
    return false;
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        authError,
        isStaff: Boolean(profile?.isActive && isStaffRole(profile.role)),
        clearAuthError: () => setAuthError(null),
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        updateCustomerProfile,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
