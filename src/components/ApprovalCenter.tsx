import React, { useState } from 'react';
import {
  ShieldCheck,
  Bot,
  RefreshCw,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import type { ApprovalRequest } from '../types';

const APPROVAL_TYPE_LABELS: Record<ApprovalRequest['type'], string> = {
  publish_campaign: 'Publish Campaign',
  apply_discount: 'Apply Discount',
  cancel_order: 'Cancel Order',
  approve_refund: 'Approve Refund',
  sensitive_ai_action: 'Sensitive AI Action',
  bulk_message: 'Bulk Message',
};

export const ApprovalCenter: React.FC = () => {
  const { state, handleApproval, createApprovalRequest, refreshOrgDataFromSupabase } = useAppStore();
  const [filterStatus, setFilterStatus] = useState<'pending' | 'all'>('pending');
  const [isSyncing, setIsSyncing] = useState(false);
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showNewModal, setShowNewModal] = useState(false);
  const [newType, setNewType] = useState<ApprovalRequest['type']>('apply_discount');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newRisk, setNewRisk] = useState<ApprovalRequest['riskLevel']>('medium');

  const isMM = state.language === 'my';
  const pendingCount = state.approvals.filter((a) => a.status === 'pending').length;
  const displayedApprovals = state.approvals.filter((a) => filterStatus === 'all' || a.status === filterStatus);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await refreshOrgDataFromSupabase(state.currentOrg.id);
      if (res.ok) {
        showNotice('success', isMM ? 'ခွင့်ပြုချက်စာရင်းကို စင့်ခ်လုပ်ပြီးပါပြီ။' : 'Approval queue synced from database.');
      } else {
        showNotice('error', isMM ? 'စင့်ခ်လုပ်၍မရပါ။ ထပ်မံကြိုးစားပါ။' : 'Could not sync approvals. Please try again.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDecision = (appr: ApprovalRequest, status: 'approved' | 'rejected') => {
    const note = (decisionNotes[appr.id] || '').trim();
    handleApproval(appr.id, status, note || undefined);
    setDecisionNotes((prev) => {
      const next = { ...prev };
      delete next[appr.id];
      return next;
    });
    showNotice(
      'success',
      status === 'approved'
        ? `Approved "${appr.title}".`
        : `Rejected "${appr.title}".`
    );
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDescription.trim()) {
      showNotice('error', 'Please enter a title and description.');
      return;
    }

    createApprovalRequest({
      type: newType,
      title: newTitle.trim(),
      description: newDescription.trim(),
      requestedBy: 'user',
      requesterName: state.user.fullName || 'Store Team',
      riskLevel: newRisk,
      payload: {},
    });

    setNewTitle('');
    setNewDescription('');
    setNewRisk('medium');
    setNewType('apply_discount');
    setShowNewModal(false);
    setFilterStatus('pending');
    showNotice('success', 'New approval request created and saved.');
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">
            {isMM ? 'ခွင့်ပြုချက် စင်တာ' : 'Human Approval Center'}
          </h2>
          <p className="text-xs text-slate-500">
            {isMM
              ? 'အရေးကြီးသော AI ဆုံးဖြတ်ချက်များ၊ လျှော့ဈေးများ၊ ငွေပြန်အမ်းမှုနှင့် ကမ်ပိန်းများကို စိစစ်အတည်ပြုပါ'
              : 'Human-in-the-loop governance for high-risk AI decisions, discounts, refunds & campaigns'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold neu-button text-[#222222] flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#A98C63] ${isSyncing ? 'animate-spin' : ''}`} />
            {isMM ? 'စင့်ခ်လုပ်မည်' : 'Sync'}
          </button>
          <button
            onClick={() => setShowNewModal(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold neu-gold text-white flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {isMM ? 'တောင်းဆိုချက် အသစ်' : 'New Request'}
          </button>
          <button
            onClick={() => setFilterStatus('pending')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              filterStatus === 'pending' ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            onClick={() => setFilterStatus('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              filterStatus === 'all' ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
            }`}
          >
            All Requests ({state.approvals.length})
          </button>
        </div>
      </div>

      {/* Inline Notice Banner */}
      {notice && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {notice.text}
          </span>
          <button onClick={() => setNotice(null)} className="text-current opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Approvals List */}
      <div className="space-y-4">
        {displayedApprovals.length === 0 ? (
          <div className="neu-flat rounded-2xl p-8 text-center text-slate-500 space-y-2">
            <ShieldCheck className="w-10 h-10 text-emerald-600 mx-auto" />
            <p className="text-xs font-medium text-slate-600">
              {isMM
                ? 'စိစစ်ရန် ကျန်ရှိသော ခွင့်ပြုချက်တောင်းဆိုမှု မရှိတော့ပါ။'
                : 'All sensitive AI actions and discounts have been reviewed!'}
            </p>
          </div>
        ) : (
          displayedApprovals.map((appr) => (
            <div
              key={appr.id}
              className="neu-flat rounded-2xl p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#222222] text-sm">{appr.title}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded neu-inset text-slate-600">
                      {APPROVAL_TYPE_LABELS[appr.type] || appr.type}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                        appr.riskLevel === 'high'
                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                          : appr.riskLevel === 'medium'
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : 'neu-pill text-[#A98C63]'
                      }`}
                    >
                      {appr.riskLevel} Risk
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{appr.description}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
                    <span className="flex items-center gap-1">
                      <Bot className="w-3 h-3 text-[#A98C63]" /> Requested by:{' '}
                      <strong className="text-[#222222]">{appr.requesterName}</strong>
                    </span>
                    <span>•</span>
                    <span>{new Date(appr.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                {/* Status or Decision Controls */}
                {appr.status === 'pending' ? (
                  <div className="flex flex-col gap-2 shrink-0 md:min-w-[260px]">
                    <div className="relative">
                      <MessageSquare className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={decisionNotes[appr.id] || ''}
                        onChange={(e) =>
                          setDecisionNotes((prev) => ({ ...prev, [appr.id]: e.target.value }))
                        }
                        placeholder={isMM ? 'မှတ်ချက် (မထည့်လည်းရ)...' : 'Optional decision note...'}
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg neu-inset text-xs text-[#222222] placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleDecision(appr, 'rejected')}
                        className="px-4 py-2 rounded-xl neu-button text-[#222222] font-semibold text-xs"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleDecision(appr, 'approved')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition"
                      >
                        Approve Action
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-right shrink-0 space-y-1 max-w-xs">
                    <span
                      className={`font-bold text-xs capitalize ${
                        appr.status === 'approved' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {appr.status}
                    </span>
                    <p className="text-[10px] text-slate-500">
                      By {appr.reviewedBy || 'Owner'}
                      {appr.decidedAt ? ` • ${new Date(appr.decidedAt).toLocaleString()}` : ''}
                    </p>
                    {appr.decisionNotes && (
                      <p className="text-[11px] text-slate-600 italic bg-[#FAF8F5] border border-[#EAE5DC] rounded-lg px-2.5 py-1.5">
                        “{appr.decisionNotes}”
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Approval Request Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="neu-flat bg-[#FAF8F5] rounded-2xl w-full max-w-md p-6 space-y-4 border border-[#EAE5DC]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#222222]">
                {isMM ? 'ခွင့်ပြုချက် တောင်းဆိုမှု အသစ်' : 'New Approval Request'}
              </h3>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg neu-button text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Request Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as ApprovalRequest['type'])}
                  className="w-full px-3 py-2 rounded-xl neu-inset text-[#222222] bg-transparent focus:outline-none"
                >
                  {Object.entries(APPROVAL_TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Approve 15% VIP Discount for Bulk Order"
                  className="w-full px-3 py-2 rounded-xl neu-inset text-[#222222] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Description</label>
                <textarea
                  required
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Explain the action, customer/order details, and business impact..."
                  className="w-full px-3 py-2 rounded-xl neu-inset text-[#222222] focus:outline-none resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Risk Level</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['low', 'medium', 'high'] as const).map((lvl) => (
                    <button
                      type="button"
                      key={lvl}
                      onClick={() => setNewRisk(lvl)}
                      className={`py-2 rounded-xl capitalize font-semibold transition ${
                        newRisk === lvl ? 'neu-gold text-white font-bold' : 'neu-button text-slate-600'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-xl neu-button text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl neu-gold text-white font-bold"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
