import React, { useState } from 'react';
import {
  Search,
  Sparkles,
  Edit2,
  Check,
  Plus,
  Trash2,
  X,
  RefreshCw,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { CustomerProfile, LifecycleStage } from '../types';

export const CustomerCRM: React.FC = () => {
  const { state, addCustomer, updateCustomer, deleteCustomer, addCustomerNote, refreshOrgDataFromSupabase } = useAppStore();
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(state.customers[0]?.id || '');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStage, setFilterStage] = useState<string>('all');
  const [newNote, setNewNote] = useState('');
  const [isEditingAiSummary, setIsEditingAiSummary] = useState(false);
  const [editedSummary, setEditedSummary] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit Customer Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCountry, setFormCountry] = useState('Myanmar');
  const [formLanguage, setFormLanguage] = useState<'en' | 'my'>('en');
  const [formStage, setFormStage] = useState<LifecycleStage>('lead');
  const [formTags, setFormTags] = useState('');

  const isMM = state.language === 'my';

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const selectedCustomer = state.customers.find((c) => c.id === selectedCustomerId) || state.customers[0];

  const filteredCustomers = state.customers.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.includes(searchTerm) ||
      c.tags.some((t) => t.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesStage = filterStage === 'all' || c.lifecycleStage === filterStage;
    return matchesSearch && matchesStage;
  });

  const openAddModal = () => {
    setEditingCustomer(null);
    setFormName('');
    setFormPhone('');
    setFormEmail('');
    setFormCountry('Myanmar');
    setFormLanguage('en');
    setFormStage('lead');
    setFormTags('');
    setShowModal(true);
  };

  const openEditModal = (cust: CustomerProfile) => {
    setEditingCustomer(cust);
    setFormName(cust.name);
    setFormPhone(cust.phone);
    setFormEmail(cust.email || '');
    setFormCountry(cust.country || 'Myanmar');
    setFormLanguage(cust.language || 'en');
    setFormStage(cust.lifecycleStage);
    setFormTags((cust.tags || []).join(', '));
    setShowModal(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    const parsedTags = formTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    if (editingCustomer) {
      updateCustomer(editingCustomer.id, {
        name: formName.trim(),
        phone: formPhone.trim() || 'Not provided',
        email: formEmail.trim() || undefined,
        country: formCountry.trim() || 'Myanmar',
        language: formLanguage,
        lifecycleStage: formStage,
        tags: parsedTags,
      });
      showNotice(isMM ? `"${formName.trim()}" အချက်အလက် ပြင်ဆင်ပြီးပါပြီ။` : `Updated customer "${formName.trim()}".`);
    } else {
      const created = addCustomer({
        name: formName.trim(),
        phone: formPhone.trim() || 'Not provided',
        email: formEmail.trim() || undefined,
        country: formCountry.trim() || 'Myanmar',
        language: formLanguage,
        messagingHandles: {},
        lifecycleStage: formStage,
        tags: parsedTags,
        notes: ['Added manually in CRM'],
        totalOrders: 0,
        totalSpentMMK: 0,
        averageOrderValueMMK: 0,
        productInterests: [],
        buyingIntentScore: 60,
        priceSensitivity: 'medium',
        churnRisk: 'low',
        aiSummary: 'New customer profile created by store owner.',
        marketingConsent: true,
        lastInteractionAt: new Date().toISOString(),
      });
      setSelectedCustomerId(created.id);
      showNotice(isMM ? `"${created.name}" ကို CRM သို့ ထည့်သွင်းပြီးပါပြီ။` : `Added "${created.name}" to CRM.`);
    }
    setShowModal(false);
  };

  const handleDeleteCustomer = (cust: CustomerProfile) => {
    deleteCustomer(cust.id);
    setConfirmDeleteId(null);
    if (selectedCustomerId === cust.id) {
      const next = state.customers.find((c) => c.id !== cust.id);
      setSelectedCustomerId(next?.id || '');
    }
    showNotice(isMM ? `"${cust.name}" ကို ဖျက်လိုက်ပါပြီ။` : `Deleted customer "${cust.name}".`);
  };

  const handleAddNote = () => {
    if (!newNote.trim() || !selectedCustomer) return;
    addCustomerNote(selectedCustomer.id, newNote.trim());
    setNewNote('');
    showNotice(isMM ? 'မှတ်ချက် ထည့်သွင်းပြီးပါပြီ။' : 'Note saved to customer timeline.');
  };

  const handleSaveAiSummary = () => {
    if (!selectedCustomer) return;
    updateCustomer(selectedCustomer.id, { aiSummary: editedSummary });
    setIsEditingAiSummary(false);
    showNotice(isMM ? 'AI Summary ပြင်ဆင်ပြီးပါပြီ။' : 'AI summary saved.');
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await refreshOrgDataFromSupabase();
    setSyncing(false);
    showNotice(
      res.ok
        ? isMM ? 'Supabase မှ ဝယ်ယူသူစာရင်း Sync လုပ်ပြီးပါပြီ။' : 'Synced latest customers from Supabase.'
        : isMM ? 'Sync မအောင်မြင်ပါ။' : 'Could not reach database. Showing local copy.',
      res.ok ? 'success' : 'error'
    );
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">{isMM ? 'ဝယ်ယူသူများ CRM စနစ်' : 'Customer CRM & Memory'}</h2>
          <p className="text-xs text-slate-500">AI-powered customer profiles, lifecycle tracking, and memory timeline</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, phone, tags..."
              className="w-full pl-9 pr-3 py-1.5 neu-inset rounded-lg text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
            />
          </div>

          <select
            value={filterStage}
            onChange={(e) => setFilterStage(e.target.value)}
            className="neu-button text-xs font-semibold text-[#222222] px-3 py-1.5 rounded-lg focus:outline-none"
          >
            <option value="all">All Stages</option>
            <option value="new">New</option>
            <option value="lead">Lead</option>
            <option value="qualified">Qualified</option>
            <option value="customer">Customer</option>
            <option value="repeat">Repeat Customer</option>
            <option value="at_risk">At Risk</option>
          </select>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="neu-button px-3 py-1.5 rounded-lg text-xs font-semibold text-[#222222] flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#A98C63] ${syncing ? 'animate-spin' : ''}`} />
            <span>{isMM ? 'Sync' : 'Sync'}</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="neu-gold text-white font-semibold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5 text-white" />
            <span>{isMM ? 'အသစ်ထည့်မည်' : 'Add Customer'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Main CRM Split View */}
      {state.customers.length === 0 ? (
        <div className="neu-flat rounded-2xl p-12 text-center space-y-3">
          <Users className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-sm text-[#222222]">No customers yet</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Add your first customer manually, or connect your Telegram bot so new buyers are added automatically.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 neu-gold text-white text-xs font-semibold px-4 py-2 rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Customer</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Customer List Column */}
          <div className="neu-flat rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-2">
              <span className="font-bold text-xs text-[#222222]">Customers ({filteredCustomers.length})</span>
              <span className="text-[10px] text-slate-500 font-mono">Live Sync</span>
            </div>

            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {filteredCustomers.map((cust) => {
                const isSelected = cust.id === selectedCustomer?.id;
                return (
                  <div
                    key={cust.id}
                    onClick={() => {
                      setSelectedCustomerId(cust.id);
                      setEditedSummary(cust.aiSummary);
                      setIsEditingAiSummary(false);
                      setConfirmDeleteId(null);
                    }}
                    className={`p-3 rounded-xl border transition cursor-pointer space-y-2 ${
                      isSelected ? 'neu-inset border-[#C5A880] text-[#886D49]' : 'neu-button text-[#222222]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#222222] text-xs">{cust.name}</span>
                      <span className="text-[10px] neu-pill font-bold px-2 py-0.5 rounded-full capitalize text-[#A98C63]">
                        {cust.lifecycleStage.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>{cust.phone}</span>
                      <span className="font-bold text-[#222222]">{cust.totalSpentMMK.toLocaleString()} MMK</span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {cust.tags.map((t, idx) => (
                        <span key={idx} className="neu-pill text-slate-700 text-[10px] px-1.5 py-0.2 rounded font-medium">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Customer Details & Memory Column */}
          {selectedCustomer && (
            <div className="lg:col-span-2 space-y-6">
              <div className="neu-flat rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAE5DC] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full neu-gold text-white font-bold flex items-center justify-center text-lg shadow-md">
                      {selectedCustomer.name.charAt(0)}
                    </div>
                    <div>
                      <h3 className="font-bold text-[#222222] text-base">{selectedCustomer.name}</h3>
                      <p className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{selectedCustomer.phone}</span> • <span>{selectedCustomer.country}</span> •
                        <span className="uppercase text-[#A98C63] font-semibold">{selectedCustomer.language}</span>
                        {selectedCustomer.email && <span>• {selectedCustomer.email}</span>}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedCustomer)}
                      className="neu-button px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#222222] flex items-center gap-1"
                    >
                      <Edit2 className="w-3 h-3 text-[#A98C63]" />
                      <span>{isMM ? 'ပြင်မည်' : 'Edit'}</span>
                    </button>

                    {confirmDeleteId === selectedCustomer.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="neu-button px-2 py-1.5 rounded-lg text-[11px] font-medium text-slate-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomer(selectedCustomer)}
                          className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
                        >
                          Confirm
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedCustomer.id)}
                        className="neu-button p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition"
                        title="Delete customer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Key CRM Stat Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 neu-inset rounded-xl space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-medium">Total Spending</span>
                    <p className="font-bold text-[#222222]">{selectedCustomer.totalSpentMMK.toLocaleString()} MMK</p>
                  </div>
                  <div className="p-2.5 neu-inset rounded-xl space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-medium">Buying Intent</span>
                    <p className="font-bold text-[#A98C63]">{selectedCustomer.buyingIntentScore} / 100</p>
                  </div>
                  <div className="p-2.5 neu-inset rounded-xl space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-medium">Price Sensitivity</span>
                    <p className="font-bold text-[#222222] capitalize">{selectedCustomer.priceSensitivity}</p>
                  </div>
                  <div className="p-2.5 neu-inset rounded-xl space-y-0.5">
                    <span className="text-[10px] text-slate-500 font-medium">Churn Risk</span>
                    <p className={`font-bold capitalize ${selectedCustomer.churnRisk === 'high' ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {selectedCustomer.churnRisk}
                    </p>
                  </div>
                </div>

                {/* AI Generated Memory & Summary Box (Editable) */}
                <div className="neu-flat border border-[#C5A880]/30 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#886D49] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#C5A880]" /> AI Customer Memory & Summary
                    </span>
                    {!isEditingAiSummary ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditedSummary(selectedCustomer.aiSummary);
                          setIsEditingAiSummary(true);
                        }}
                        className="text-[11px] text-[#A98C63] hover:underline flex items-center gap-1 font-semibold"
                      >
                        <Edit2 className="w-3 h-3" /> Edit AI Summary
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSaveAiSummary}
                        className="text-[11px] neu-gold text-white font-semibold px-2.5 py-0.5 rounded flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" /> Save
                      </button>
                    )}
                  </div>

                  {!isEditingAiSummary ? (
                    <p className="text-xs text-slate-700 leading-relaxed">{selectedCustomer.aiSummary}</p>
                  ) : (
                    <textarea
                      value={editedSummary}
                      onChange={(e) => setEditedSummary(e.target.value)}
                      className="w-full neu-inset border border-[#C5A880]/40 rounded-lg p-2 text-xs text-[#222222] focus:outline-none"
                      rows={3}
                    />
                  )}
                </div>

                {/* Internal Notes Section */}
                <div className="space-y-3 pt-2">
                  <h4 className="font-bold text-xs text-[#222222]">Interaction Timeline & Notes</h4>
                  <div className="space-y-2">
                    {selectedCustomer.notes.map((n, idx) => (
                      <div key={idx} className="p-3 neu-inset rounded-xl text-xs text-slate-700 leading-relaxed">
                        • {n}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newNote}
                      onChange={(e) => setNewNote(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
                      placeholder="Add internal staff note..."
                      className="flex-1 neu-inset rounded-lg px-3 py-1.5 text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                    />
                    <button
                      type="button"
                      onClick={handleAddNote}
                      className="neu-gold text-white font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5 text-white" /> Add Note
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Add / Edit Customer */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#EAE5DC] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE5DC]">
              <h3 className="font-bold text-[#222222] text-base">
                {editingCustomer ? (isMM ? 'ဝယ်ယူသူ ပြင်ဆင်မည်' : 'Edit Customer') : isMM ? 'ဝယ်ယူသူ အသစ်ထည့်မည်' : 'Add New Customer'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Full Name <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Customer name"
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Phone</label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="09..."
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Country</label>
                  <input
                    type="text"
                    value={formCountry}
                    onChange={(e) => setFormCountry(e.target.value)}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Language</label>
                  <select
                    value={formLanguage}
                    onChange={(e) => setFormLanguage(e.target.value as 'en' | 'my')}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  >
                    <option value="en">EN</option>
                    <option value="my">MY</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Stage</label>
                  <select
                    value={formStage}
                    onChange={(e) => setFormStage(e.target.value as LifecycleStage)}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  >
                    <option value="new">New</option>
                    <option value="lead">Lead</option>
                    <option value="qualified">Qualified</option>
                    <option value="customer">Customer</option>
                    <option value="repeat">Repeat</option>
                    <option value="at_risk">At Risk</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Tags <span className="text-slate-400 font-normal">(comma separated)</span></label>
                <input
                  type="text"
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="vip, yangon, telegram"
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE5DC]">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg neu-button text-[#222222] font-medium">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg neu-gold text-white font-semibold shadow">
                  {editingCustomer ? 'Save Changes' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
