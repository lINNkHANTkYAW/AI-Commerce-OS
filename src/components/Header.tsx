import React, { useState } from 'react';
import {
  Search,
  Bell,
  CheckCircle2,
  Sparkles,
  ChevronDown,
  Building,
  UserCheck,
  RefreshCw,
  User,
  ShieldCheck,
  PlusCircle,
  Store,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { OrganizationRole, Organization } from '../types';

interface HeaderProps {
  onOpenCopilot: () => void;
  onNavigateTab: (tab: any) => void;
  onOpenAuth: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenCopilot, onNavigateTab, onOpenAuth }) => {
  const { state, setRole, resetDemoData, switchOrganization } = useAppStore();
  const [showRoleDropdown, setShowRoleDropdown] = useState(false);
  const [showStoreDropdown, setShowStoreDropdown] = useState(false);

  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');
  const roles: OrganizationRole[] = ['owner', 'manager', 'marketing', 'sales', 'support'];

  const isMM = state.language === 'my';

  const handleSelectStore = (org: Organization) => {
    switchOrganization(org);
    setShowStoreDropdown(false);
  };

  return (
    <header className="h-16 neu-flat px-6 flex items-center justify-between sticky top-0 z-20 rounded-b-2xl border-t-0">
      {/* Search Input & Store Identity */}
      <div className="flex items-center gap-3 w-80">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={isMM ? 'ဝယ်ယူသူ၊ ကုန်ပစ္စည်း သို့ အမှာစာ ရှာဖွေပါ...' : 'Search customers, products, orders...'}
            className="w-full pl-10 pr-3 py-2 neu-inset rounded-xl text-xs text-[#222222] placeholder-slate-500 focus:outline-none transition-all"
          />
        </div>
      </div>

      {/* Right Action Bar */}
      <div className="flex items-center gap-3">
        {/* Organization / Store Switcher Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowStoreDropdown(!showStoreDropdown)}
            className="flex items-center gap-2 neu-button text-[#222222] px-3 py-2 rounded-xl text-xs font-semibold transition hover:border-[#C5A880]"
            title="Switch Tenant Organization"
          >
            <Store className="w-3.5 h-3.5 text-[#C5A880]" />
            <span className="hidden sm:inline">
              Store: <strong className="text-[#A98C63]">{state.currentOrg?.name || 'Default Store'}</strong>
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          </button>

          {showStoreDropdown && (
            <div className="absolute right-0 mt-2 w-72 neu-flat rounded-xl shadow-2xl p-2 z-30 space-y-1">
              <div className="px-3 py-1.5 flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-[#C5A880]/20 pb-1.5">
                <span>Select Organization (Tenant)</span>
                <span className="text-emerald-700 flex items-center gap-1 font-semibold">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" /> RLS Isolated
                </span>
              </div>

              {state.knownOrganizations.map((org) => {
                const isActive = state.currentOrg?.id === org.id;
                return (
                  <button
                    key={org.id}
                    onClick={() => handleSelectStore(org)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium transition flex items-center justify-between ${
                      isActive ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222] hover:text-black'
                    }`}
                  >
                    <div className="flex flex-col truncate pr-2">
                      <span className="truncate font-semibold">{org.name}</span>
                      <span className={`text-[10px] truncate ${isActive ? 'text-white/80' : 'text-slate-500'}`}>
                        {org.industry || 'Retail'} • {org.currency || 'MMK'}
                      </span>
                    </div>
                    {isActive && <CheckCircle2 className="w-4 h-4 text-white shrink-0" />}
                  </button>
                );
              })}

              <div className="pt-1.5 border-t border-[#C5A880]/20">
                <button
                  onClick={() => {
                    setShowStoreDropdown(false);
                    onOpenAuth();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#A98C63] hover:bg-[#C5A880]/10 transition"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Create or Login to Custom Store</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Supabase Tenant Isolation Status Pill */}
        <div
          onClick={onOpenAuth}
          className="hidden md:flex items-center gap-1.5 neu-button text-emerald-700 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer hover:border-emerald-500 transition"
          title="Supabase RLS Organization Isolation Enforced"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Tenant Isolated</span>
        </div>

        {/* Role Switcher Pill */}
        <div className="relative">
          <button
            onClick={() => setShowRoleDropdown(!showRoleDropdown)}
            className="flex items-center gap-1.5 neu-button text-[#222222] px-3 py-2 rounded-xl text-xs font-semibold transition"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>Role: <strong className="capitalize text-[#A98C63]">{state.user.role}</strong></span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          </button>

          {showRoleDropdown && (
            <div className="absolute right-0 mt-2 w-48 neu-flat rounded-xl shadow-2xl p-2 z-30 space-y-1">
              <div className="px-2 py-1 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Select Active Role
              </div>
              {roles.map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    setRole(r);
                    setShowRoleDropdown(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium capitalize transition flex items-center justify-between ${
                    state.user.role === r ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222] hover:text-black'
                  }`}
                >
                  <span>{r}</span>
                  {state.user.role === r && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Pending Approval Badge Button */}
        <button
          onClick={() => onNavigateTab('approvals')}
          className="relative flex items-center gap-2 neu-button text-rose-700 px-3 py-2 rounded-xl text-xs font-semibold transition"
        >
          <Bell className="w-3.5 h-3.5 text-rose-600" />
          <span className="hidden sm:inline">{isMM ? 'ခွင့်ပြုရန်' : 'Approvals'}</span>
          {pendingApprovals.length > 0 && (
            <span className="w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
              {pendingApprovals.length}
            </span>
          )}
        </button>

        {/* Reset Demo Data Button */}
        <button
          onClick={() => {
            if (confirm('Reset store state to initial seed data?')) {
              resetDemoData();
            }
          }}
          title="Reset Demo Data"
          className="p-2 neu-button text-slate-600 hover:text-black rounded-xl transition"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        {/* Ask AI Copilot Button */}
        <button
          onClick={onOpenCopilot}
          className="flex items-center gap-1.5 neu-gold text-white font-bold px-3.5 py-2 rounded-xl text-xs shadow-md transition"
        >
          <Sparkles className="w-3.5 h-3.5 text-white" />
          <span>Copilot</span>
        </button>
      </div>
    </header>
  );
};
