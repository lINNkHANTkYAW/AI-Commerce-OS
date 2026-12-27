import React, { useState } from 'react';
import { Award, RefreshCw, CheckCircle2, AlertCircle, X, MessageSquare } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAppStore } from '../services/store';

const AI_PERFORMANCE_COLORS = ['#C5A059', '#10b981', '#f59e0b'];
const MMK_PER_USD = 2100;

export const AnalyticsDashboard: React.FC = () => {
  const { state, refreshOrgDataFromSupabase } = useAppStore();
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isMM = state.language === 'my';

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await refreshOrgDataFromSupabase(state.currentOrg.id);
      if (res.ok) {
        setNotice({ type: 'success', text: isMM ? 'ဒေတာများကို စင့်ခ်လုပ်ပြီးပါပြီ။' : 'Analytics refreshed from live database.' });
      } else {
        setNotice({ type: 'error', text: isMM ? 'စင့်ခ်လုပ်၍မရပါ။' : 'Could not refresh analytics right now.' });
      }
    } finally {
      setIsSyncing(false);
      setTimeout(() => setNotice(null), 4000);
    }
  };

  // Exclude cancelled/refunded orders across all revenue figures
  const validOrders = state.orders.filter((o) => o.status !== 'cancelled' && o.status !== 'refunded');
  const totalRevenueMMK = validOrders.reduce((acc, o) => acc + (o.totalMMK || 0), 0);
  const totalRevenueUSD = Math.round(totalRevenueMMK / MMK_PER_USD);

  // Dynamic Channel Attribution strictly from valid store orders & conversations
  const channels = [
    { label: 'Facebook Feed', key: 'facebook' },
    { label: 'Telegram Bot', key: 'telegram' },
    { label: 'Instagram Reels', key: 'instagram' },
    { label: 'Direct Web Chat', key: 'web_chat' },
  ];

  const channelData = channels.map((ch) => {
    const chOrders = validOrders.filter((o) => o.channel === ch.key);
    const chConvs = state.conversations.filter((c) => c.channel === ch.key);
    const revenue = chOrders.reduce((sum, o) => sum + (o.totalMMK || 0), 0);
    return {
      channel: ch.label,
      revenueMMK: revenue,
      inquiries: chConvs.length,
    };
  });

  // Mutually exclusive AI resolution breakdown from live conversations
  const totalConvs = state.conversations.length;
  const escalatedCount = state.conversations.filter((c) => c.status === 'escalated').length;
  const humanHandoffCount = state.conversations.filter(
    (c) => c.status !== 'escalated' && (c.humanHandoffRequired || c.status === 'active')
  ).length;
  const autoResolvedCount = Math.max(0, totalConvs - escalatedCount - humanHandoffCount);

  const aiPerformancePie =
    totalConvs > 0
      ? [
          { name: 'AI Auto-Resolved', value: autoResolvedCount, pct: Math.round((autoResolvedCount / totalConvs) * 100) },
          { name: 'Active / Human Review', value: humanHandoffCount, pct: Math.round((humanHandoffCount / totalConvs) * 100) },
          { name: 'Escalated to Support', value: escalatedCount, pct: Math.round((escalatedCount / totalConvs) * 100) },
        ]
      : [];

  const aiAutoRate = totalConvs > 0 ? Math.round((autoResolvedCount / totalConvs) * 100) : 0;
  const conversionRate =
    totalConvs > 0 ? Math.min(100, Math.round((validOrders.length / totalConvs) * 100)) : 0;

  // Dynamic workflow time saved estimate based strictly on real records
  const hoursSaved = (
    state.conversations.length * 0.4 +
    validOrders.length * 0.5 +
    state.campaigns.length * 2.5
  ).toFixed(1);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">
            {isMM ? 'သုံးသပ်ချက်များ & SDG သက်ရောက်မှု' : 'Analytics & UN SDG Impact Report'}
          </h2>
          <p className="text-xs text-slate-500">
            Live business metrics for {state.currentOrg.name}, AI conversation governance, and UN SDG 8 &amp; 9 impact tracking
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold neu-button text-[#222222] flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#A98C63] ${isSyncing ? 'animate-spin' : ''}`} />
            {isMM ? 'စင့်ခ်လုပ်မည်' : 'Sync'}
          </button>
          <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-3 py-1 rounded-full border border-emerald-200">
            UN SDG 8 &amp; 9 Aligned
          </span>
        </div>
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

      {/* UN SDG Impact Cards Banner */}
      <div className="neu-flat rounded-2xl p-6 text-[#222222] space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE5DC] pb-3">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-[#A98C63]" />
            <span className="font-bold text-sm tracking-tight text-[#222222]">
              Live Operational Impact ({state.currentOrg.name})
            </span>
          </div>
          <span className="text-xs text-slate-500 font-mono">SDG 8: Decent Work &amp; SDG 9: Industry Innovation</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3 neu-inset rounded-xl space-y-1">
            <span className="text-[10px] text-slate-500 font-semibold uppercase">Est. Hours Saved</span>
            <p className="text-xl font-bold text-[#A98C63]">{hoursSaved} hrs</p>
            <p className="text-[10px] text-slate-500">
              {state.conversations.length} chats • {validOrders.length} orders • {state.campaigns.length} campaigns
            </p>
          </div>

          <div className="p-3 neu-inset rounded-xl space-y-1">
            <span className="text-[10px] text-slate-500 font-semibold uppercase">AI Auto-Resolution</span>
            <p className="text-xl font-bold text-emerald-700">{totalConvs > 0 ? `${aiAutoRate}%` : '—'}</p>
            <p className="text-[10px] text-slate-500">
              {totalConvs > 0 ? `${autoResolvedCount} of ${totalConvs} conversations resolved` : 'No conversations recorded yet'}
            </p>
          </div>

          <div className="p-3 neu-inset rounded-xl space-y-1">
            <span className="text-[10px] text-slate-500 font-semibold uppercase">Chat-to-Order Ratio</span>
            <p className="text-xl font-bold text-purple-700">{totalConvs > 0 ? `${conversionRate}%` : '—'}</p>
            <p className="text-[10px] text-slate-500">
              {state.customers.length} CRM customers • {state.products.length} catalog items
            </p>
          </div>

          <div className="p-3 neu-inset rounded-xl space-y-1">
            <span className="text-[10px] text-slate-500 font-semibold uppercase">Digitized MSME Revenue</span>
            <p className="text-xl font-bold text-[#A98C63]">{totalRevenueMMK.toLocaleString()} MMK</p>
            <p className="text-[10px] text-slate-500">≈ ${totalRevenueUSD.toLocaleString()} USD across active orders</p>
          </div>
        </div>
      </div>

      {/* Analytics Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Channel Revenue Attribution Bar Chart */}
        <div className="neu-flat rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#222222] text-sm">Revenue Attribution by Social Channel</h3>
            <span className="text-xs text-slate-500 font-medium">Active Orders (MMK)</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={channelData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.06)" />
                <XAxis dataKey="channel" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
                />
                <Tooltip
                  formatter={(value: any, name: any) =>
                    name === 'revenueMMK'
                      ? [`${Number(value).toLocaleString()} MMK`, 'Attributed Revenue']
                      : [value, 'Inquiries']
                  }
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '8px',
                    borderColor: '#EAE5DC',
                    color: '#222222',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="revenueMMK" fill="#C5A880" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-3 text-[11px] text-slate-500">
            {channelData.map((c) => (
              <span key={c.channel}>
                {c.channel}: <strong className="text-[#222222]">{c.inquiries}</strong> chats
              </span>
            ))}
          </div>
        </div>

        {/* AI Action Resolution Rate Pie Chart */}
        <div className="neu-flat rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#222222] text-sm">AI Resolution &amp; Governance Efficiency</h3>
            <span className="text-xs text-slate-500 font-medium">{totalConvs} total chats</span>
          </div>

          {totalConvs === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-500 space-y-2">
              <MessageSquare className="w-9 h-9 text-[#C5A880] opacity-70" />
              <p className="text-xs font-medium text-slate-600">No conversations recorded yet</p>
              <p className="text-[11px] text-slate-400 max-w-xs">
                Once customers message your Telegram bot or Unified Inbox, live resolution rates will appear here.
              </p>
            </div>
          ) : (
            <>
              <div className="h-64 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={aiPerformancePie}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={90}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {aiPerformancePie.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={AI_PERFORMANCE_COLORS[index % AI_PERFORMANCE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: any, name: any, props: any) => [
                        `${value} chats (${props?.payload?.pct ?? 0}%)`,
                        name,
                      ]}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        borderColor: '#EAE5DC',
                        color: '#222222',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap justify-center gap-4 text-xs font-medium">
                {aiPerformancePie.map((entry, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: AI_PERFORMANCE_COLORS[idx] }}
                    ></span>
                    <span className="text-slate-600">
                      {entry.name}: {entry.value} ({entry.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
