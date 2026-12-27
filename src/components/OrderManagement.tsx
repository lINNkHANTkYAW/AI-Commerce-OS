import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Plus,
  Search,
  Bot,
  Trash2,
  RefreshCw,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { Order, OrderStatus } from '../types';

export const OrderManagement: React.FC = () => {
  const { state, updateOrderStatus, createDraftOrder, deleteOrder, refreshOrgDataFromSupabase } = useAppStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(state.orders[0]?.id || '');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New draft order form state
  const [selectedCustId, setSelectedCustId] = useState('');
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [selectedProdId, setSelectedProdId] = useState(state.products[0]?.id || '');
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<Order['paymentMethod']>('kpay');
  const [address, setAddress] = useState('');

  useEffect(() => {
    if (!selectedProdId && state.products[0]?.id) {
      setSelectedProdId(state.products[0].id);
    }
  }, [state.products, selectedProdId]);

  const isMM = state.language === 'my';

  const statuses: OrderStatus[] = [
    'draft',
    'awaiting_confirmation',
    'confirmed',
    'processing',
    'shipped',
    'delivered',
    'cancelled',
    'refunded',
  ];

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const selectedOrder = state.orders.find((o) => o.id === selectedOrderId) || state.orders[0] || null;

  const filteredOrders = state.orders.filter((o) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      o.id.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      (o.customerPhone || '').includes(searchTerm);
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustId(custId);
    const found = state.customers.find((c) => c.id === custId);
    if (found) {
      setCustName(found.name);
      setCustPhone(found.phone === 'Not provided' ? '' : found.phone);
    }
  };

  const openCreateModal = () => {
    setSelectedCustId('');
    setCustName('');
    setCustPhone('');
    setQuantity(1);
    setAddress('');
    setPaymentMethod('kpay');
    if (state.products[0]?.id) setSelectedProdId(state.products[0].id);
    setShowCreateModal(true);
  };

  const handleCreateOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prod = state.products.find((p) => p.id === selectedProdId);
    if (!prod || !custName.trim()) return;

    const qty = Math.max(1, quantity);
    const subtotal = prod.priceMMK * qty;
    const delivery = 3000;
    const total = subtotal + delivery;

    const newOrd = createDraftOrder({
      customerId: selectedCustId || `cust_${Date.now()}`,
      customerName: custName.trim(),
      customerPhone: custPhone.trim() || 'Not provided',
      channel: 'web_chat',
      items: [
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: qty,
          unitPriceMMK: prod.priceMMK,
          unitPriceUSD: prod.priceUSD,
          totalMMK: subtotal,
        },
      ],
      subtotalMMK: subtotal,
      discountMMK: 0,
      deliveryFeeMMK: delivery,
      totalMMK: total,
      totalUSD: Math.round(total / 2100),
      status: 'draft',
      paymentMethod,
      paymentStatus: 'pending',
      deliveryAddress: address.trim() || 'Yangon, Myanmar',
      createdViaAI: false,
    });

    setSelectedOrderId(newOrd.id);
    setShowCreateModal(false);
    showNotice(isMM ? `အမှာစာ #${newOrd.id} ဖန်တီးပြီးပါပြီ။` : `Created draft order #${newOrd.id} and synced.`);
  };

  const handleStatusChange = (orderId: string, newStatus: OrderStatus) => {
    updateOrderStatus(orderId, newStatus);
    showNotice(isMM ? `အမှာစာ အခြေအနေ ပြောင်းလဲပြီးပါပြီ။` : `Order #${orderId} updated to ${newStatus.replace('_', ' ')}.`);
  };

  const handleDeleteOrder = (ord: Order) => {
    deleteOrder(ord.id);
    setConfirmDeleteId(null);
    if (selectedOrderId === ord.id) {
      const next = state.orders.find((o) => o.id !== ord.id);
      setSelectedOrderId(next?.id || '');
    }
    showNotice(isMM ? `အမှာစာ #${ord.id} ကို ဖျက်လိုက်ပါပြီ။` : `Deleted order #${ord.id}.`);
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await refreshOrgDataFromSupabase();
    setSyncing(false);
    showNotice(
      res.ok
        ? isMM ? 'Supabase မှ အမှာစာများ Sync လုပ်ပြီးပါပြီ။' : 'Synced latest orders from Supabase.'
        : isMM ? 'Sync မအောင်မြင်ပါ။' : 'Could not reach database. Showing local copy.',
      res.ok ? 'success' : 'error'
    );
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">{isMM ? 'အမှာစာ မန်နေဂျာ' : 'Order Pipeline & Management'}</h2>
          <p className="text-xs text-slate-500">Track orders, AI-generated draft orders, payment status, and inventory updates</p>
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
            className="flex items-center justify-center gap-1.5 neu-gold text-white font-semibold px-4 py-2 rounded-xl text-xs shadow-md transition"
          >
            <Plus className="w-4 h-4 text-white" />
            <span>{isMM ? 'အမှာစာ မူကြမ်း ဖန်တီးမည်' : 'Create Draft Order'}</span>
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

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 neu-flat p-4 rounded-2xl shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Order ID, customer, phone..."
            className="w-full pl-9 pr-3 py-1.5 neu-inset rounded-lg text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${
              statusFilter === 'all' ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
            }`}
          >
            All ({state.orders.length})
          </button>
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition shrink-0 ${
                statusFilter === s ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
              }`}
            >
              {s.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Split Order View */}
      {state.orders.length === 0 ? (
        <div className="neu-flat rounded-2xl p-12 text-center space-y-3">
          <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-sm text-[#222222]">No orders yet</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Create a draft order manually or let your AI agent create orders from customer chats.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Order List Table */}
          <div className="lg:col-span-2 neu-flat rounded-2xl overflow-x-auto shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F5] border-b border-[#EAE5DC] text-slate-500 font-semibold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Order ID</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Items</th>
                  <th className="p-3">Total (MMK)</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE5DC]">
                {filteredOrders.map((ord) => {
                  const isSelected = selectedOrder?.id === ord.id;
                  return (
                    <tr
                      key={ord.id}
                      onClick={() => {
                        setSelectedOrderId(ord.id);
                        setConfirmDeleteId(null);
                      }}
                      className={`hover:bg-[#C5A880]/10 cursor-pointer transition ${isSelected ? 'neu-inset font-bold text-[#886D49]' : ''}`}
                    >
                      <td className="p-3 font-mono font-bold text-[#222222] flex items-center gap-1.5 whitespace-nowrap">
                        {ord.createdViaAI && (
                          <span title="Created by AI Agent">
                            <Bot className="w-3.5 h-3.5 text-[#C5A880]" />
                          </span>
                        )}
                        #{ord.id}
                      </td>
                      <td className="p-3 text-[#222222]">{ord.customerName}</td>
                      <td className="p-3 text-slate-600 truncate max-w-[150px]">
                        {ord.items.length > 0 ? ord.items.map((i) => i.productName).join(', ') : '—'}
                      </td>
                      <td className="p-3 font-bold text-[#222222] whitespace-nowrap">{(ord.totalMMK || 0).toLocaleString()} MMK</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase neu-pill text-[#A98C63] whitespace-nowrap">
                          {ord.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <span className="text-[#A98C63] hover:underline font-bold text-xs">View</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Selected Order Details Panel */}
          {selectedOrder && (
            <div className="neu-flat rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-3 gap-2">
                <div>
                  <span className="text-[10px] font-mono font-bold text-[#A98C63] uppercase">Order Details</span>
                  <h3 className="font-bold text-[#222222] text-base">Order #{selectedOrder.id}</h3>
                </div>
                <span className="neu-pill text-[#A98C63] font-bold text-xs px-2.5 py-1 rounded-full capitalize">
                  {selectedOrder.status.replace('_', ' ')}
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Customer:</span>
                  <span className="font-bold text-[#222222] text-right">{selectedOrder.customerName} ({selectedOrder.customerPhone})</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Channel:</span>
                  <span className="uppercase font-semibold text-[#222222]">{selectedOrder.channel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Payment:</span>
                  <span className="uppercase font-semibold text-[#222222]">{selectedOrder.paymentMethod} • {selectedOrder.paymentStatus}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Delivery Address:</span>
                  <span className="text-right max-w-[180px] text-[#222222]">{selectedOrder.deliveryAddress}</span>
                </div>
              </div>

              {/* Line Items List */}
              <div className="border-t border-b border-[#EAE5DC] py-3 space-y-2">
                <span className="font-bold text-xs text-[#222222]">Line Items:</span>
                {selectedOrder.items.length === 0 ? (
                  <p className="text-[11px] text-slate-400">No line items recorded.</p>
                ) : (
                  selectedOrder.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs p-2 neu-inset rounded-lg">
                      <div>
                        <p className="font-bold text-[#222222]">{item.productName}</p>
                        <p className="text-[10px] text-slate-500">Qty: {item.quantity} x {item.unitPriceMMK.toLocaleString()} MMK</p>
                      </div>
                      <span className="font-bold text-[#222222]">{item.totalMMK.toLocaleString()} MMK</span>
                    </div>
                  ))
                )}
              </div>

              {/* Total Calculations */}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal:</span>
                  <span>{(selectedOrder.subtotalMMK || 0).toLocaleString()} MMK</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Delivery Fee:</span>
                  <span>{(selectedOrder.deliveryFeeMMK || 0).toLocaleString()} MMK</span>
                </div>
                <div className="flex justify-between font-bold text-[#222222] text-sm pt-1 border-t border-[#EAE5DC]">
                  <span>Total Amount:</span>
                  <span className="text-[#A98C63]">{(selectedOrder.totalMMK || 0).toLocaleString()} MMK</span>
                </div>
              </div>

              {/* Workflow Action Buttons */}
              <div className="pt-2 space-y-2.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Update Order Status</label>
                <select
                  value={selectedOrder.status}
                  onChange={(e) => handleStatusChange(selectedOrder.id, e.target.value as OrderStatus)}
                  className="w-full neu-inset rounded-lg px-2.5 py-2 text-xs font-semibold text-[#222222] capitalize focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                >
                  {statuses.map((s) => (
                    <option key={s} value={s} className="capitalize">
                      {s.replace('_', ' ')}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleStatusChange(selectedOrder.id, 'confirmed')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-1.5 rounded-lg text-xs transition shadow-sm"
                  >
                    Confirm & Deduct
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange(selectedOrder.id, 'delivered')}
                    className="neu-gold text-white font-semibold py-1.5 rounded-lg text-xs transition shadow-sm"
                  >
                    Mark Delivered
                  </button>
                </div>

                <div className="pt-2 border-t border-[#EAE5DC] flex justify-end">
                  {confirmDeleteId === selectedOrder.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="neu-button px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOrder(selectedOrder)}
                        className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedOrder.id)}
                      className="text-xs text-slate-400 hover:text-rose-600 flex items-center gap-1 font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Order</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Create Draft Order */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#EAE5DC] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE5DC]">
              <h3 className="font-bold text-[#222222] text-base">Create Manual Draft Order</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOrderSubmit} className="space-y-3 text-xs">
              {state.customers.length > 0 && (
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Existing Customer (Optional)</label>
                  <select
                    value={selectedCustId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  >
                    <option value="">— Enter new customer —</option>
                    {state.customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-600 font-medium mb-1">Customer Name <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="Buyer full name"
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Phone Number <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  required
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="09..."
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-slate-600 font-medium mb-1">Select Product</label>
                  <select
                    value={selectedProdId}
                    onChange={(e) => setSelectedProdId(e.target.value)}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  >
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.priceMMK.toLocaleString()} MMK)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as Order['paymentMethod'])}
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                >
                  <option value="kpay">KBZPay (KPay)</option>
                  <option value="wavepay">WavePay</option>
                  <option value="cod">Cash on Delivery (COD)</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Delivery Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Township, City"
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE5DC]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg neu-button text-[#222222] font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg neu-gold text-white font-semibold">
                  Create Draft Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
