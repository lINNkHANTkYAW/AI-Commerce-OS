import React, { useState } from 'react';
import {
  ShoppingBag,
  DollarSign,
  MessageSquare,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useAppStore } from '../services/store';

interface OverviewDashboardProps {
  onNavigateTab: (tab: any) => void;
}

const MMK_PER_USD = 2100;

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  onNavigateTab,
}) => {
  const { state, handleApproval, refreshOrgDataFromSupabase } = useAppStore();
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isMM = state.language === 'my';

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await refreshOrgDataFromSupabase(state.currentOrg.id);
      if (res.ok) {
        showNotice('success', isMM ? 'ဒေတာများကို စင့်ခ်လုပ်ပြီးပါပြီ။' : 'Dashboard synced from live database.');
      } else {
        showNotice('error', isMM ? 'စင့်ခ်လုပ်၍မရပါ။' : 'Could not refresh dashboard right now.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleQuickDecision = (id: string, title: string, status: 'approved' | 'rejected') => {
    handleApproval(id, status);
    showNotice('success', status === 'approved' ? `Approved "${title}".` : `Rejected "${title}".`);
  };

  // Live metrics strictly derived from active store records (excluding cancelled/refunded)
  const validOrders = state.orders.filter((o) => o.status !== 'cancelled' && o.status !== 'refunded');
  const totalRevenueMMK = validOrders.reduce((acc, o) => acc + (o.totalMMK || 0), 0);
  const totalRevenueUSD = Math.round(totalRevenueMMK / MMK_PER_USD);

  const completedOrders = validOrders.filter((o) => o.status === 'confirmed' || o.status === 'delivered');
  const avgOrderValue = validOrders.length > 0 ? Math.round(totalRevenueMMK / validOrders.length) : 0;

  const totalConversations = state.conversations.length;
  const activeConversations = state.conversations.filter((c) => c.status === 'active').length;
  const resolvedWithoutHandoff = state.conversations.filter(
    (c) => !c.humanHandoffRequired && c.status === 'resolved'
  ).length;
  const aiResolutionRate =
    totalConversations > 0 ? Math.round((resolvedWithoutHandoff / totalConversations) * 100) : 0;
  const conversionRate =
    totalConversations > 0 ? Math.min(100, Math.round((validOrders.length / totalConversations) * 100)) : 0;

  const lowStockProducts = state.products.filter((p) => p.stockQuantity <= p.lowStockThreshold);
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');

  // Dynamic weekly revenue trend from active (non-cancelled/refunded) store orders
  const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dynamicRevenueData = daysOfWeek.map((dayName, index) => {
    const dayOrders = validOrders.filter((o) => {
      if (!o.createdAt) return false;
      const date = new Date(o.createdAt);
      if (Number.isNaN(date.getTime())) return false;
      const day = date.getDay(); // 0 is Sun, 1 is Mon...
      const dayIdx = day === 0 ? 6 : day - 1;
      return dayIdx === index;
    });
    const revenueMMK = dayOrders.reduce((sum, o) => sum + (o.totalMMK || 0), 0);
    return {
      day: dayName,
      revenueMMK,
      orders: dayOrders.length,
    };
  });

  const weeklyTotalMMK = dynamicRevenueData.reduce((sum, d) => sum + d.revenueMMK, 0);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header Row with Live Sync */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">
            {isMM ? 'လုပ်ငန်း အနှစ်ချုပ်' : 'Business Overview'}
          </h2>
          <p className="text-xs text-slate-500">
            Live snapshot for {state.currentOrg.name} • {state.customers.length} customers • {state.products.length} products
          </p>
        </div>
        <button
          onClick={handleSync}
          disabled={isSyncing}
          className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold neu-button text-[#222222] flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#A98C63] ${isSyncing ? 'animate-spin' : ''}`} />
          {isMM ? 'စင့်ခ်လုပ်မည်' : 'Sync Live Data'}
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {notice.text}
          </span>
          <button onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Revenue */}
        <div className="neu-flat p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">{isMM ? 'စုစုပေါင်း ဝင်ငွေ' : 'Total Revenue'}</span>
            <div className="w-9 h-9 rounded-xl neu-button text-emerald-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-[#222222] tracking-tight">
              {totalRevenueMMK.toLocaleString()} <span className="text-xs font-normal text-slate-500">MMK</span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            ≈ ${totalRevenueUSD.toLocaleString()} USD from {validOrders.length} active orders
          </p>
        </div>

        {/* Metric 2: Total Orders */}
        <div className="neu-flat p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">{isMM ? 'အမှာစာ အရေအတွက်' : 'Orders & AOV'}</span>
            <div className="w-9 h-9 rounded-xl neu-button text-[#C5A880] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4 text-[#C5A880]" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-[#222222] tracking-tight">
              {validOrders.length} <span className="text-xs font-normal text-slate-500">active</span>
            </span>
            <span className="text-xs font-bold text-[#A98C63]">
              AOV: {avgOrderValue > 0 ? `${Math.round(avgOrderValue / 1000)}k` : '0'} MMK
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            {completedOrders.length} confirmed/delivered
            {totalConversations > 0 ? ` • ${conversionRate}% chat-to-order` : ''}
          </p>
        </div>

        {/* Metric 3: Active Conversations */}
        <div className="neu-flat p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">{isMM ? 'တုံ့ပြန်ဆဲ စကားဝိုင်းများ' : 'Inbox & AI Resolution'}</span>
            <div className="w-9 h-9 rounded-xl neu-button text-purple-600 flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-purple-600" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-[#222222] tracking-tight">
              {activeConversations} <span className="text-xs font-normal text-slate-500">active</span>
            </span>
            <span className="text-xs font-bold text-emerald-600">
              {totalConversations} total
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            {totalConversations > 0
              ? `AI auto-resolved: ${aiResolutionRate}% (${resolvedWithoutHandoff}/${totalConversations})`
              : 'No customer chats yet'}
          </p>
        </div>

        {/* Metric 4: Low Stock Alert */}
        <div className="neu-flat p-5 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">{isMM ? 'လက်ကျန် နည်းနေသော ပစ္စည်း' : 'Stock Intelligence'}</span>
            <div className={`w-9 h-9 rounded-xl neu-button flex items-center justify-center ${lowStockProducts.length > 0 ? 'text-amber-600' : 'text-slate-500'}`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-xl font-bold text-[#222222] tracking-tight">
              {lowStockProducts.length} <span className="text-xs font-normal text-slate-500">low stock</span>
            </span>
            <button
              onClick={() => onNavigateTab('products')}
              className="text-xs text-[#A98C63] hover:underline font-semibold"
            >
              View Stock
            </button>
          </div>
          <p className="text-[11px] text-amber-700 font-semibold truncate">
            {lowStockProducts.length > 0 ? `Warning: ${lowStockProducts[0].name}` : 'Stock levels optimal'}
          </p>
        </div>
      </div>

      {/* Main Charts & Pending Approvals Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue Trend Chart */}
        <div className="lg:col-span-2 neu-flat p-6 rounded-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-[#222222] text-sm">
                {isMM ? 'ရောင်းအား တိုးတက်မှု ဇယား' : 'Revenue & Orders Performance'}
              </h3>
              <p className="text-xs text-slate-500">Active orders grouped by day of week (MMK)</p>
            </div>
            <span className="text-xs text-[#A98C63] font-bold">Total: {weeklyTotalMMK.toLocaleString()} MMK</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dynamicRevenueData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C5A880" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#C5A880" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAE5DC" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
                />
                <Tooltip
                  formatter={(value: any) => [`${Number(value).toLocaleString()} MMK`, 'Revenue']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #EAE5DC',
                    borderRadius: '12px',
                    color: '#222222',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                  }}
                />
                <Area type="monotone" dataKey="revenueMMK" stroke="#C5A880" strokeWidth={2.5} fillOpacity={1} fill="url(#colorRev)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pending Approvals Widget */}
        <div className="neu-flat p-6 rounded-2xl space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#222222] text-sm flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-rose-600" />
                <span>{isMM ? 'စောင့်ဆိုင်းဆဲ ခွင့်ပြုချက်များ' : 'Pending Owner Approvals'}</span>
              </h3>
              <button onClick={() => onNavigateTab('approvals')} className="text-xs text-[#A98C63] font-bold hover:underline">
                View All
              </button>
            </div>

            {pendingApprovals.length === 0 ? (
              <div className="text-center py-8 text-slate-500 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-xs text-slate-500">No pending approvals required right now.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {pendingApprovals.slice(0, 4).map((appr) => (
                  <div key={appr.id} className="p-3.5 neu-inset rounded-xl space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-[#222222]">{appr.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase neu-pill text-amber-700 shrink-0">
                        {appr.riskLevel} RISK
                      </span>
                    </div>
                    <p className="text-slate-600 text-[11px] leading-tight">{appr.description}</p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => handleQuickDecision(appr.id, appr.title, 'rejected')}
                        className="px-3 py-1 rounded-lg neu-button text-slate-600 font-medium text-[11px]"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleQuickDecision(appr.id, appr.title, 'approved')}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px]"
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="neu-inset p-3 rounded-xl text-xs text-slate-600">
            <strong>Governance Guarantee:</strong> Sensitive AI actions like discounts and order cancellations always require explicit owner approval.
          </div>
        </div>
      </div>
    </div>
  );
};
