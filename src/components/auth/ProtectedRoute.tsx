import React from 'react';
import { LogOut, ShieldAlert, Store } from 'lucide-react';
import { canAccessSection, isStaffRole, useAuth } from '../../context/AuthContext';
import { navigateTo } from '../../lib/router';
import type { NavSection, UserRole } from '../../types';
import { LoginView } from './LoginView';

interface ProtectedRouteProps {
  section?: NavSection;
  allowedRoles?: UserRole[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function ProtectedRoute({
  section,
  allowedRoles,
  fallback,
  children,
}: ProtectedRouteProps) {
  const { user, profile, authReady, logout } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex">
        <aside className="hidden lg:block w-64 bg-white border-r border-slate-200 p-4 space-y-4">
          <div className="h-10 rounded-xl bg-slate-100 animate-pulse" />
          <div className="space-y-2 pt-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-9 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        </aside>
        <div className="flex-1 flex flex-col">
          <div className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
            <div className="h-5 w-48 rounded-md bg-slate-100 animate-pulse" />
            <div className="h-8 w-32 rounded-lg bg-slate-100 animate-pulse" />
          </div>
          <div className="p-6 max-w-[1440px] w-full mx-auto space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
              ))}
            </div>
            <div className="h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!user || !user.emailVerified || !profile || !profile.isActive) {
    return <LoginView />;
  }

  if (!isStaffRole(profile.role)) {
    return (
      <div className="min-h-screen bg-[#F5F3ED] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-2xl p-8 shadow-sm text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#17251D]">
            Staff Portal Access Required
          </h1>
          <p className="text-sm text-[#64748B] mt-2 leading-relaxed">
            Your account (<span className="font-medium text-[#17251D]">{profile.email}</span>) is
            registered as a storefront customer. Store Admin, Manager, or Cashier access must be
            assigned by an administrator.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#087A45] hover:bg-[#075B35] rounded-xl transition-colors"
            >
              <Store className="w-4 h-4" />
              Return to Storefront
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const roleAllowed = allowedRoles ? allowedRoles.includes(profile.role) : true;
  const sectionAllowed = section ? canAccessSection(section, profile.role) : true;

  if (!roleAllowed || !sectionAllowed) {
    if (fallback) return <>{fallback}</>;
    return (
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 text-center max-w-md mx-auto my-12">
        <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">Access Restricted</h2>
        <p className="text-sm text-slate-600 mt-1">
          Your current role ({profile.role}) does not have permission to view this module.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
