import React, { useState, useRef } from 'react';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  ArrowUpDown,
  Edit,
  Tag,
  CheckCircle2,
  Boxes,
  Layers,
  Sparkles,
  Upload,
  Image as ImageIcon,
  X,
  Link as LinkIcon,
  Trash2,
  RefreshCw
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { Product } from '../types';

export const ProductInventory: React.FC = () => {
  const { state, addProduct, updateProduct, deleteProduct, adjustInventory, refreshOrgDataFromSupabase } = useAppStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showStockModal, setShowStockModal] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState(10);
  const [adjustReason, setAdjustReason] = useState('restock');

  // New product form state (No hardcoded demo values)
  const [newProdName, setNewProdName] = useState('');
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('1');
  const [newProdImageUrl, setNewProdImageUrl] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isMM = state.language === 'my';

  const categories = Array.from(new Set(state.products.map((p) => p.category).filter(Boolean)));

  const filteredProducts = state.products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.tags.some((t) => t.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const lowStockItems = state.products.filter((p) => p.stockQuantity <= p.lowStockThreshold);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Convert file to Data URL
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNewProdImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const resetForm = () => {
    setEditingProduct(null);
    setNewProdName('');
    setNewProdSku('');
    setNewProdCategory('');
    setNewProdPrice('');
    setNewProdStock('1');
    setNewProdImageUrl('');
    setNewProdDesc('');
  };

  const openAddModal = () => {
    resetForm();
    setShowAddModal(true);
  };

  const openEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setNewProdName(prod.name);
    setNewProdSku(prod.sku || '');
    setNewProdCategory(prod.category || 'General');
    setNewProdPrice(String(prod.priceMMK || 0));
    setNewProdStock(String(prod.stockQuantity ?? 0));
    setNewProdImageUrl(prod.imageUrl || '');
    setNewProdDesc(prod.description || '');
    setShowAddModal(true);
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName.trim()) return;

    const price = parseInt(newProdPrice) || 0;
    const cat = newProdCategory.trim() || 'General';
    const sku = newProdSku.trim() || `SKU-${Date.now().toString().slice(-6)}`;
    const stock = parseInt(newProdStock) || 0;

    if (editingProduct) {
      updateProduct(editingProduct.id, {
        sku,
        name: newProdName.trim(),
        category: cat,
        description: newProdDesc.trim() || '',
        priceMMK: price,
        priceUSD: Math.round(price / 2100),
        stockQuantity: stock,
        imageUrl: newProdImageUrl.trim() || '',
      });
      showNotice(isMM ? `"${newProdName.trim()}" ကို ပြင်ဆင်ပြီးပါပြီ။` : `Updated "${newProdName.trim()}" and synced to database.`);
    } else {
      addProduct({
        sku,
        name: newProdName.trim(),
        category: cat,
        description: newProdDesc.trim() || '',
        priceMMK: price,
        priceUSD: Math.round(price / 2100),
        stockQuantity: stock,
        lowStockThreshold: 5,
        reservedQuantity: 0,
        imageUrl: newProdImageUrl.trim() || '',
        tags: [cat.toLowerCase()],
        isActive: true,
      });
      showNotice(isMM ? `"${newProdName.trim()}" ကို ထည့်သွင်းပြီးပါပြီ။` : `Added "${newProdName.trim()}" and synced to database.`);
    }

    setShowAddModal(false);
    resetForm();
  };

  const handleDeleteProduct = (prod: Product) => {
    deleteProduct(prod.id);
    setConfirmDeleteId(null);
    showNotice(isMM ? `"${prod.name}" ကို ဖျက်လိုက်ပါပြီ။` : `Deleted "${prod.name}" from store catalog.`);
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await refreshOrgDataFromSupabase();
    setSyncing(false);
    showNotice(
      res.ok
        ? isMM ? 'Supabase မှ ကုန်ပစ္စည်းများ Sync လုပ်ပြီးပါပြီ။' : 'Synced latest catalog from Supabase.'
        : isMM ? 'Sync မအောင်မြင်ပါ။' : 'Could not reach database. Showing local copy.',
      res.ok ? 'success' : 'error'
    );
  };

  const handleApplyStockAdjustment = (productId: string) => {
    adjustInventory(productId, adjustAmount, adjustReason);
    setShowStockModal(null);
    showNotice(isMM ? 'လက်ကျန်စာရင်း ပြင်ဆင်ပြီးပါပြီ။' : 'Stock level updated and synced.');
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">{isMM ? 'ကုန်ပစ္စည်း & လက်ကျန် စာရင်း' : 'Products & Inventory Management'}</h2>
          <p className="text-xs text-slate-500">Manage catalogue, pricing in MMK/USD, stock levels, and store inventory</p>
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
            onClick={openAddModal}
            className="flex items-center justify-center gap-1.5 neu-gold text-white font-semibold px-4 py-2 rounded-xl text-xs shadow-md transition hover:opacity-95"
          >
            <Plus className="w-4 h-4 text-white" />
            <span>{isMM ? 'ကုန်ပစ္စည်း အသစ်ထည့်မည်' : 'Add New Product'}</span>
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

      {/* AI Inventory Intelligence Alert Banner */}
      {lowStockItems.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <span className="font-bold text-amber-800">
              AI Inventory Warning: {lowStockItems.length} product(s) below reorder threshold
            </span>
            <p className="text-amber-700 leading-relaxed">
              {lowStockItems.map((p) => `${p.name} (Only ${p.stockQuantity} left, Threshold: ${p.lowStockThreshold})`).join(' • ')}
            </p>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 neu-flat p-4 rounded-2xl shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search SKU, name, tags..."
            className="w-full pl-9 pr-3 py-1.5 neu-inset rounded-lg text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Category:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="neu-button text-xs font-semibold text-[#222222] px-3 py-1.5 rounded-lg focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Products Grid */}
      {filteredProducts.length === 0 ? (
        <div className="neu-flat rounded-2xl p-12 text-center space-y-3">
          <Package className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-sm text-[#222222]">No products found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchTerm || categoryFilter !== 'all'
              ? 'Try changing your search terms or filter.'
              : 'Add your first product to your store inventory to start selling.'}
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="mt-2 inline-flex items-center gap-1.5 neu-gold text-white text-xs font-semibold px-4 py-2 rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Product</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProducts.map((prod) => {
            const isLow = prod.stockQuantity <= prod.lowStockThreshold;
            return (
              <div
                key={prod.id}
                className="neu-flat rounded-2xl p-4 shadow-sm hover:border-[#C5A880]/40 transition flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="relative h-44 rounded-xl neu-inset overflow-hidden flex items-center justify-center bg-[#F7F5F0]">
                    {prod.imageUrl ? (
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-400 gap-1.5 p-4 text-center">
                        <Package className="w-8 h-8 text-[#C5A880]/70" />
                        <span className="text-[11px] font-semibold text-slate-500">{prod.name}</span>
                      </div>
                    )}
                    <span className="absolute top-2 left-2 bg-[#222222]/80 text-white text-[10px] font-mono px-2 py-0.5 rounded">
                      {prod.sku}
                    </span>
                    {isLow && (
                      <span className="absolute top-2 right-2 bg-amber-500 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-sm">
                        LOW STOCK
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-bold text-[#A98C63] tracking-wider">{prod.category}</span>
                      <span className="text-xs font-bold text-[#222222]">{prod.priceMMK.toLocaleString()} MMK</span>
                    </div>
                    <h3 className="font-bold text-[#222222] text-sm tracking-tight mt-0.5">{prod.name}</h3>
                    {prod.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-normal">{prod.description}</p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EAE5DC] space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">In Stock:</span>
                    <span className={`font-bold ${isLow ? 'text-amber-600 font-mono' : 'text-[#222222]'}`}>
                      {prod.stockQuantity} units ({prod.reservedQuantity} reserved)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowStockModal(prod.id)}
                      className="flex-1 neu-button text-[#222222] font-semibold py-1.5 rounded-lg text-xs transition"
                    >
                      {isMM ? 'လက်ကျန်ပြင်' : 'Adjust Stock'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(prod)}
                      className="neu-button px-2.5 py-1.5 rounded-lg text-[#222222] hover:text-[#A98C63] transition"
                      title={isMM ? 'ပြင်မည်' : 'Edit Product'}
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === prod.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="neu-button px-2 py-1.5 rounded-lg text-[10px] font-medium text-slate-600"
                        >
                          {isMM ? 'မလုပ်' : 'No'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(prod)}
                          className="bg-rose-600 hover:bg-rose-700 text-white px-2 py-1.5 rounded-lg text-[10px] font-bold"
                        >
                          {isMM ? 'ဖျက်' : 'Yes'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(prod.id)}
                        className="neu-button px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition"
                        title={isMM ? 'ဖျက်မည်' : 'Delete Product'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Add Product */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#EAE5DC] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE5DC]">
              <h3 className="font-bold text-[#222222] text-base">
                {editingProduct ? (isMM ? 'ကုန်ပစ္စည်း ပြင်ဆင်မည်' : 'Edit Product') : isMM ? 'ကုန်ပစ္စည်း အသစ်ထည့်မည်' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  resetForm();
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3.5 text-xs">
              {/* Product Photo Input & Live Preview */}
              <div className="space-y-1.5">
                <label className="block text-slate-600 font-semibold">
                  Product Photo <span className="text-slate-400 font-normal">(Optional)</span>
                </label>

                {newProdImageUrl ? (
                  <div className="relative rounded-xl neu-inset p-2 flex items-center gap-3">
                    <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-slate-100 border border-[#EAE5DC]">
                      <img
                        src={newProdImageUrl}
                        alt="Preview"
                        className="w-full h-full object-cover"
                        onError={() => setNewProdImageUrl('')}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-[11px] font-semibold text-emerald-700 block">Photo attached</span>
                      <p className="text-[10px] text-slate-500 truncate">{newProdImageUrl.slice(0, 45)}...</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewProdImageUrl('')}
                      className="p-1.5 text-red-500 hover:text-red-700 neu-button rounded-lg text-xs"
                      title="Remove Photo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="url"
                          value={newProdImageUrl}
                          onChange={(e) => setNewProdImageUrl(e.target.value)}
                          placeholder="Paste image URL (https://...)"
                          className="w-full pl-8 pr-2 py-2 neu-inset rounded-lg text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                        />
                      </div>

                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="neu-button px-3 py-2 rounded-lg font-semibold text-[#222222] flex items-center gap-1.5 shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#A98C63]" />
                        <span>Upload File</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Product Name */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  Product Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  placeholder="e.g. Silk Longyi / Premium Robusta Coffee"
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                />
              </div>

              {/* Category (Text Input by User) & Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    Category <span className="text-slate-400 font-normal">(Type custom)</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newProdCategory}
                    onChange={(e) => setNewProdCategory(e.target.value)}
                    placeholder="e.g. Fashion, Skincare, Food, Electronics..."
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                  />
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <span className="text-[10px] text-slate-400 self-center">Suggestions:</span>
                      {categories.slice(0, 4).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setNewProdCategory(cat)}
                          className="text-[10px] neu-button px-1.5 py-0.5 rounded text-slate-600 hover:text-[#A98C63]"
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    Price (MMK) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(e.target.value)}
                    placeholder="e.g. 45000"
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                  />
                </div>
              </div>

              {/* SKU & Initial Stock */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    SKU Code <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={newProdSku}
                    onChange={(e) => setNewProdSku(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    Initial Stock Quantity <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newProdStock}
                    onChange={(e) => setNewProdStock(e.target.value)}
                    placeholder="e.g. 20"
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Product Description</label>
                <textarea
                  value={newProdDesc}
                  onChange={(e) => setNewProdDesc(e.target.value)}
                  rows={2}
                  placeholder="Details, sizes, specifications, or ingredients..."
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE5DC]">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    resetForm();
                  }}
                  className="px-4 py-2 rounded-lg neu-button text-[#222222] font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg neu-gold text-white font-semibold shadow">
                  {editingProduct ? 'Save Changes' : 'Save Product to Store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Adjust Inventory Stock */}
      {showStockModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#EAE5DC] rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <h3 className="font-bold text-[#222222] text-sm">Adjust Stock Quantity</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Adjustment Amount (+ or -)</label>
                <input
                  type="number"
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(parseInt(e.target.value) || 0)}
                  className="w-full neu-inset rounded-lg p-2 font-mono font-bold text-[#222222] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Reason</label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                >
                  <option value="restock">New Shipment / Restock</option>
                  <option value="adjustment">Inventory Correction</option>
                  <option value="return">Customer Return</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowStockModal(null)}
                  className="px-3 py-1.5 rounded-lg neu-button text-[#222222] font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleApplyStockAdjustment(showStockModal)}
                  className="px-3 py-1.5 rounded-lg neu-gold text-white font-semibold"
                >
                  Apply Stock Change
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
