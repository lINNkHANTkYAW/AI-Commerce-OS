import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Edit,
  Trash2,
  X,
  RefreshCw,
  CheckCircle2,
  CreditCard,
  Truck,
  HelpCircle,
  Sparkles,
  FileText,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { KnowledgeDoc } from '../types';

const CATEGORIES: Array<{ value: KnowledgeDoc['category']; label: string; labelMM: string; icon: React.FC<{ className?: string }> }> = [
  { value: 'delivery', label: 'Delivery', labelMM: 'ပို့ဆောင်ရေး', icon: Truck },
  { value: 'payment', label: 'Payment', labelMM: 'ငွေပေးချေမှု', icon: CreditCard },
  { value: 'product_guide', label: 'Product Guide', labelMM: 'ကုန်ပစ္စည်းလမ်းညွှန်', icon: Sparkles },
  { value: 'faq', label: 'FAQ', labelMM: 'အမေးများ', icon: HelpCircle },
  { value: 'policy', label: 'Policy', labelMM: 'မူဝါဒ', icon: FileText },
];

export const KnowledgeBase: React.FC = () => {
  const { state, saveKnowledgeDoc, deleteKnowledgeDoc, refreshOrgDataFromSupabase } = useAppStore();
  const isMM = state.language === 'my';

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<KnowledgeDoc | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeDoc['category']>('faq');
  const [content, setContent] = useState('');

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const filteredDocs = state.knowledgeDocs.filter((doc) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      doc.title.toLowerCase().includes(q) ||
      doc.content.toLowerCase().includes(q) ||
      doc.category.toLowerCase().includes(q);
    const matchesCat = categoryFilter === 'all' || doc.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const openCreateModal = () => {
    setEditingDoc(null);
    setTitle('');
    setCategory('faq');
    setContent('');
    setShowModal(true);
  };

  const openEditModal = (doc: KnowledgeDoc) => {
    setEditingDoc(doc);
    setTitle(doc.title);
    setCategory(doc.category);
    setContent(doc.content);
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    saveKnowledgeDoc({
      id: editingDoc?.id,
      title: title.trim(),
      category,
      content: content.trim(),
    });

    setShowModal(false);
    showNotice(
      editingDoc
        ? isMM
          ? 'အချက်အလက် ပြင်ဆင်ပြီး Supabase သို့ သိမ်းဆည်းလိုက်ပါပြီ။'
          : 'Knowledge entry updated and synced to your AI agent.'
        : isMM
        ? 'အချက်အလက် အသစ်ထည့်သွင်းပြီး AI Agent နှင့် ချိတ်ဆက်လိုက်ပါပြီ။'
        : 'Knowledge entry added — your Telegram & web AI agent will use it immediately.'
    );
  };

  const handleDelete = (doc: KnowledgeDoc) => {
    deleteKnowledgeDoc(doc.id);
    setConfirmDeleteId(null);
    showNotice(isMM ? `"${doc.title}" ကို ဖျက်လိုက်ပါပြီ။` : `Deleted "${doc.title}".`);
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await refreshOrgDataFromSupabase();
    setSyncing(false);
    showNotice(
      res.ok
        ? isMM
          ? 'Supabase မှ နောက်ဆုံးအချက်အလက်များကို ရယူပြီးပါပြီ။'
          : 'Synced latest knowledge docs from Supabase.'
        : isMM
        ? 'Sync မအောင်မြင်ပါ။ ထပ်မံကြိုးစားပါ။'
        : 'Could not reach database. Showing local copy.',
      res.ok ? 'success' : 'error'
    );
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">
            {isMM ? 'AI ဗဟုသုတဘဏ် (Knowledge Base)' : 'AI Knowledge Base'}
          </h2>
          <p className="text-xs text-slate-500">
            {isMM
              ? 'ဆိုင်မူဝါဒ၊ ပို့ဆောင်ရေး၊ ငွေပေးချေမှုနှင့် FAQ များကို ဤနေရာတွင် စီမံပါ — Telegram Bot နှင့် Website Chat မှ တိုက်ရိုက်အသုံးပြုပါမည်။'
              : 'Manage store policies, delivery rules, payment guides, and FAQs used live by your Telegram bot and chat agent.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="neu-button px-3 py-2 rounded-xl text-xs font-semibold text-[#222222] flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#A98C63] ${syncing ? 'animate-spin' : ''}`} />
            <span>{isMM ? 'Sync လုပ်မည်' : 'Sync'}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center justify-center gap-1.5 neu-gold text-white font-semibold px-4 py-2 rounded-xl text-xs shadow-md transition hover:opacity-95"
          >
            <Plus className="w-4 h-4 text-white" />
            <span>{isMM ? 'အချက်အလက် အသစ်ထည့်မည်' : 'Add Knowledge Doc'}</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Notice */}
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

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 neu-flat p-4 rounded-2xl shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isMM ? 'ခေါင်းစဉ် သို့မဟုတ် အကြောင်းအရာ ရှာရန်...' : 'Search policies, FAQs, guides...'}
            className="w-full pl-9 pr-3 py-1.5 neu-inset rounded-lg text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition ${
              categoryFilter === 'all' ? 'neu-gold text-white' : 'neu-button text-[#222222]'
            }`}
          >
            {isMM ? 'အားလုံး' : 'All'} ({state.knowledgeDocs.length})
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setCategoryFilter(c.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition ${
                categoryFilter === c.value ? 'neu-gold text-white' : 'neu-button text-[#222222]'
              }`}
            >
              {isMM ? c.labelMM : c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Knowledge Docs Grid */}
      {filteredDocs.length === 0 ? (
        <div className="neu-flat rounded-2xl p-12 text-center space-y-3">
          <BookOpen className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-sm text-[#222222]">
            {isMM ? 'အချက်အလက် မရှိသေးပါ' : 'No knowledge entries found'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {searchTerm || categoryFilter !== 'all'
              ? isMM
                ? 'ရှာဖွေမှု စကားလုံး ပြောင်းကြည့်ပါ။'
                : 'Try adjusting your search or category filter.'
              : isMM
              ? 'ပို့ဆောင်ခ၊ ငွေပေးချေမှုနည်းလမ်း၊ အာမခံ စည်းကမ်းချက်များကို ထည့်သွင်းပြီး AI ကို သင်ကြားပေးပါ။'
              : 'Add delivery fees, payment accounts, warranty terms, or FAQs so your AI agent answers accurately every time.'}
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-2 inline-flex items-center gap-1.5 neu-gold text-white text-xs font-semibold px-4 py-2 rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isMM ? 'ပထမဆုံး အချက်အလက် ထည့်မည်' : 'Add First Entry'}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDocs.map((doc) => {
            const catMeta = CATEGORIES.find((c) => c.value === doc.category) || CATEGORIES[3];
            const Icon = catMeta.icon;
            const isConfirming = confirmDeleteId === doc.id;

            return (
              <div
                key={doc.id}
                className="neu-flat rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4 border border-transparent hover:border-[#C5A880]/40 transition"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 neu-pill text-[#A98C63] text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full">
                      <Icon className="w-3 h-3" />
                      {isMM ? catMeta.labelMM : catMeta.label}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(doc.updatedAt).toLocaleDateString()}
                    </span>
                  </div>

                  <h3 className="font-bold text-sm text-[#222222] leading-snug">{doc.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap line-clamp-5">
                    {doc.content}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#EAE5DC] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(doc)}
                    className="neu-button px-3 py-1.5 rounded-lg text-xs font-semibold text-[#222222] flex items-center gap-1.5"
                  >
                    <Edit className="w-3.5 h-3.5 text-[#A98C63]" />
                    <span>{isMM ? 'ပြင်မည်' : 'Edit'}</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="neu-button px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600"
                      >
                        {isMM ? 'မလုပ်ပါ' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc)}
                        className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"
                      >
                        {isMM ? 'ဖျက်ရန် အတည်ပြု' : 'Confirm'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(doc.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      title={isMM ? 'ဖျက်မည်' : 'Delete entry'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Knowledge Doc */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#EAE5DC] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE5DC]">
              <h3 className="font-bold text-[#222222] text-base">
                {editingDoc
                  ? isMM
                    ? 'အချက်အလက် ပြင်ဆင်မည်'
                    : 'Edit Knowledge Doc'
                  : isMM
                  ? 'အချက်အလက် အသစ်ထည့်မည်'
                  : 'Add Knowledge Doc'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  {isMM ? 'ခေါင်းစဉ်' : 'Title'} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Yangon & Mandalay Delivery Fees"
                  className="w-full neu-inset rounded-lg p-2.5 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  {isMM ? 'အမျိုးအစား' : 'Category'}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as KnowledgeDoc['category'])}
                  className="w-full neu-inset rounded-lg p-2.5 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {isMM ? c.labelMM : c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  {isMM ? 'အသေးစိတ် အကြောင်းအရာ' : 'Details / Answer'} <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write exact fees, payment accounts, warranty terms, or FAQs for your AI sales agent..."
                  className="w-full neu-inset rounded-lg p-2.5 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880] leading-relaxed resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE5DC]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg neu-button text-[#222222] font-medium"
                >
                  {isMM ? 'ပယ်ဖျက်မည်' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg neu-gold text-white font-semibold shadow"
                >
                  {editingDoc ? (isMM ? 'ပြင်ဆင်မှု သိမ်းမည်' : 'Save Changes') : isMM ? 'သိမ်းဆည်းမည်' : 'Save Knowledge Doc'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
