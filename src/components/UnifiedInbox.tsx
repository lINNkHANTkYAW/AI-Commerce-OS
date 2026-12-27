import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Send,
  User,
  ShoppingBag,
  Sparkles,
  Phone,
  Tag,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Bot,
  Flame,
  Clock,
  ShieldAlert,
  ArrowRight,
  RefreshCw
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { Conversation, Message } from '../types';

interface UnifiedInboxProps {
  onNavigateTab: (tab: any) => void;
}

export const UnifiedInbox: React.FC<UnifiedInboxProps> = ({ onNavigateTab }) => {
  const { state, sendMessage, refreshInboxFromSupabase, sendHumanAgentReply } = useAppStore();
  const [selectedConvId, setSelectedConvId] = useState<string>(state.conversations[0]?.id || '');
  const [inputText, setInputText] = useState('');
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [replyMode, setReplyMode] = useState<'agent' | 'simulate'>('agent');
  const [deliveryNotice, setDeliveryNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const selectedConv = state.conversations.find((c) => c.id === selectedConvId) || state.conversations[0];
  const effectiveConvId = selectedConv?.id || '';
  const customer = state.customers.find((c) => c.id === selectedConv?.customerId);
  const conversationMessages = state.messages.filter((m) => m.conversationId === effectiveConvId);
  const customerOrders = state.orders.filter((o) => o.customerId === customer?.id);
  const featuredProduct = state.products[0];

  const isMM = state.language === 'my';

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await refreshInboxFromSupabase(state.currentOrg.id);
    } finally {
      setIsSyncing(false);
    }
  };

  // Sync live Supabase inbox on mount, org switch, and gently every 6 seconds
  useEffect(() => {
    let active = true;
    const runSync = async () => {
      if (!active) return;
      await refreshInboxFromSupabase(state.currentOrg.id);
    };
    runSync();
    const interval = setInterval(runSync, 6000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [state.currentOrg.id]);

  // Keep selected conversation valid if list changes
  useEffect(() => {
    if (!selectedConvId && state.conversations.length > 0) {
      setSelectedConvId(state.conversations[0].id);
    }
  }, [state.conversations, selectedConvId]);

  const handleSendUserMessage = async () => {
    if (!inputText.trim() || !selectedConv) return;

    const userText = inputText.trim();
    setInputText('');
    setDeliveryNotice(null);

    if (replyMode === 'agent') {
      setIsAiProcessing(true);
      try {
        const res = await sendHumanAgentReply(selectedConv.id, userText);
        if (!res.ok) {
          setDeliveryNotice({ type: 'error', text: res.error || 'Failed to send agent reply.' });
        } else if (selectedConv.id.startsWith('conv_tg_')) {
          if (res.deliveredToTelegram) {
            setDeliveryNotice({
              type: 'success',
              text: isMM ? 'Telegram customer ထံ တိုက်ရိုက် ပို့ဆောင်ပြီးပါပြီ!' : 'Delivered live to Telegram customer!',
            });
          } else {
            setDeliveryNotice({
              type: 'warning',
              text: res.telegramError || 'Saved to inbox (Telegram delivery unavailable).',
            });
          }
        } else {
          setDeliveryNotice({
            type: 'success',
            text: isMM ? 'အဖြေကို Inbox တွင် သိမ်းဆည်းပြီးပါပြီ။' : 'Reply saved to inbox.',
          });
        }
        setTimeout(() => setDeliveryNotice(null), 4000);
      } finally {
        setIsAiProcessing(false);
      }
      return;
    }

    // Simulate Customer -> Test AI Sales Agent auto-reply
    sendMessage(selectedConv.id, 'customer', userText, customer?.name || 'Customer');

    setIsAiProcessing(true);
    try {
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...conversationMessages, { sender: 'customer', text: userText }],
          customerId: customer?.id,
          customerName: customer?.name,
          customerPhone: customer?.phone,
          conversationId: selectedConv.id,
          channel: selectedConv.channel,
          orgId: state.currentOrg?.id,
          orgName: state.currentOrg?.name,
          brandVoice: state.currentOrg?.toneOfVoice,
          products: state.products.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            priceMMK: p.priceMMK,
            priceUSD: p.priceUSD,
            discountPriceMMK: p.discountPriceMMK,
            stockQuantity: p.stockQuantity,
            reservedQuantity: p.reservedQuantity,
            sku: p.sku,
            tags: p.tags,
            description: p.description,
          })),
          customers: state.customers,
          orders: state.orders,
          knowledgeDocs: state.knowledgeDocs,
        }),
      });

      const data = await res.json();
      if (data.text) {
        sendMessage(selectedConv.id, 'ai', data.text, 'AI Sales Agent', {
          executedTools: data.executedTools,
          verifiedData: data.verifiedData,
          aiGenerated: data.aiGenerated,
          usedFallback: data.usedFallback,
          modelUsed: data.modelUsed,
          groundingStatus: data.groundingStatus,
          groundingWarnings: data.groundingWarnings,
        });
      }
    } catch (e) {
      console.error('Error calling AI Agent:', e);
      sendMessage(
        selectedConv.id,
        'ai',
        `Thank you for contacting ${state.currentOrg?.name || 'us'}! Please let us know what product or order you'd like us to check.`,
        'AI Sales Agent',
        { aiGenerated: false, usedFallback: true, groundingStatus: 'verified' }
      );
    } finally {
      setIsAiProcessing(false);
    }
  };

  const handleApplySuggestedReply = (replyText: string) => {
    setInputText(replyText);
  };

  return (
    <div className="h-full flex bg-[#FAF8F5] text-[#222222] overflow-hidden">
      {/* Column 1: Conversations List */}
      <div className="w-80 neu-flat rounded-2xl my-2 ml-2 flex flex-col shrink-0 overflow-hidden">
        <div className="p-4 border-b border-[#EAE5DC] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-[#222222] text-sm">{isMM ? 'မက်ဆေ့ခ်ျ သေတ္တာ' : 'Unified Inbox'}</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={isSyncing}
                className="p-1.5 neu-button rounded-lg text-[#A98C63] hover:text-[#222222] disabled:opacity-50"
                title={isMM ? 'Supabase မှ ပြန်ဆွဲယူမည်' : 'Sync live messages'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              </button>
              <span className="text-xs neu-pill text-[#A98C63] font-bold px-2.5 py-0.5 rounded-full">
                {state.conversations.length}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">Live feeds from Telegram &amp; Web Chat</p>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          {state.conversations.map((conv) => {
            const cust = state.customers.find((c) => c.id === conv.customerId);
            const isSelected = conv.id === selectedConvId;

            return (
              <button
                key={conv.id}
                onClick={() => setSelectedConvId(conv.id)}
                className={`w-full text-left p-3.5 rounded-xl transition flex flex-col gap-1.5 ${
                  isSelected ? 'neu-inset text-[#886D49] font-bold' : 'neu-button text-[#222222]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#222222] text-xs truncate">{cust?.name || 'Customer'}</span>
                  <span className="text-[10px] text-slate-500 capitalize">{conv.channel.replace('_', ' ')}</span>
                </div>

                <p className="text-xs text-slate-600 truncate font-normal">{conv.lastMessageText}</p>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5">
                    {conv.leadTemperature === 'hot' && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold neu-pill text-rose-700 px-2 py-0.5 rounded-full">
                        <Flame className="w-2.5 h-2.5 fill-rose-600 text-rose-600" /> HOT LEAD
                      </span>
                    )}
                    <span className="text-[10px] neu-pill text-slate-600 px-2 py-0.5 rounded-full font-mono">
                      AI: {conv.aiConfidenceScore}%
                    </span>
                  </div>
                  {conv.unread && <span className="w-2.5 h-2.5 rounded-full bg-[#C5A880] shadow-sm"></span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Column 2: Active Chat View */}
      <div className="flex-1 flex flex-col neu-flat rounded-2xl my-2 mx-2 min-w-0 overflow-hidden">
        {/* Chat Top Header */}
        <div className="h-14 neu-flat border-b border-[#EAE5DC] px-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl neu-gold text-white font-bold flex items-center justify-center text-xs">
              {customer?.name?.charAt(0) || 'C'}
            </div>
            <div>
              <h3 className="font-bold text-[#222222] text-xs">{customer?.name || (selectedConv?.id?.startsWith('conv_tg_') ? 'Telegram Customer' : 'Customer')}</h3>
              <p className="text-[10px] text-slate-500">
                Channel: <strong className="capitalize text-[#A98C63]">{(selectedConv?.channel || 'web_chat').replace('_', ' ')}</strong>
                {selectedConv?.id?.startsWith('conv_tg_') ? ' • Live Telegram Bot' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] neu-pill text-emerald-700 font-bold px-3 py-1 rounded-full">
              AI Auto-Pilot Active
            </span>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {conversationMessages.map((msg) => {
            const isCustomer = msg.sender === 'customer';
            const isAI = msg.sender === 'ai';
            const vd = msg.metadata?.verifiedData;
            const tools = vd?.toolCalls || msg.metadata?.executedTools || [];
            const citations = vd?.knowledgeCitations || [];
            const matchedOrders = vd?.orders || [];
            const hasVerifiedPanel =
              isAI && (tools.length > 0 || citations.length > 0 || matchedOrders.length > 0);
            const hasGroundingWarning =
              isAI &&
              msg.metadata?.groundingStatus === 'unverified_claims' &&
              Array.isArray(msg.metadata?.groundingWarnings) &&
              msg.metadata.groundingWarnings.length > 0;

            return (
              <div key={msg.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-1">
                  <span className="font-semibold">{msg.senderName || (isCustomer ? 'Customer' : 'AI Agent')}</span>
                  {isAI && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide ${
                        msg.metadata?.usedFallback
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-[#EAE5DC] text-[#7D6340]'
                      }`}
                    >
                      {msg.metadata?.usedFallback ? 'Catalog Fallback' : 'AI-Generated'}
                    </span>
                  )}
                  <span>•</span>
                  <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>

                <div
                  className={`max-w-lg rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    isCustomer
                      ? 'neu-flat text-[#222222] rounded-tl-xs'
                      : 'neu-gold text-white font-semibold rounded-tr-xs'
                  }`}
                >
                  {msg.text}
                </div>

                {/* Unverified numeric / order ID warning */}
                {hasGroundingWarning && (
                  <div className="mt-1.5 max-w-lg px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[10px] space-y-0.5">
                    <div className="font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Review before sending — unverified figure detected</span>
                    </div>
                    {msg.metadata!.groundingWarnings!.map((w, idx) => (
                      <p key={idx} className="leading-snug">• {w}</p>
                    ))}
                  </div>
                )}

                {/* Separated Verified Store Data card */}
                {hasVerifiedPanel && (
                  <div className="mt-2 p-3 neu-inset text-[#222222] rounded-xl text-[10px] max-w-lg space-y-2 border border-[#EAE5DC]">
                    <div className="text-[#7D6340] font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Verified Store Data Sources</span>
                    </div>

                    {tools.length > 0 && (
                      <div className="space-y-1">
                        {tools.map((t, idx) => (
                          <div key={idx} className="font-mono bg-[#FAF8F5] border border-[#EAE5DC] rounded-lg px-2 py-1">
                            <span className="font-bold text-[#A98C63] flex items-center gap-1">
                              <Bot className="w-3 h-3" /> {t.tool}
                            </span>
                            <p className="text-slate-600 truncate">
                              {JSON.stringify(t.result).substring(0, 140)}
                              {JSON.stringify(t.result).length > 140 ? '…' : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {matchedOrders.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {matchedOrders.map((o) => (
                          <span
                            key={o.id}
                            className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold"
                          >
                            Order {o.id}: {o.status} ({o.totalMMK.toLocaleString()} MMK)
                          </span>
                        ))}
                      </div>
                    )}

                    {citations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {citations.map((c) => (
                          <span
                            key={c.id}
                            className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE5DC] text-slate-700 font-medium"
                          >
                            KB [{c.category}]: {c.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {isAiProcessing && (
            <div className="flex items-center gap-2 text-xs text-[#A98C63] font-bold animate-pulse">
              <Sparkles className="w-4 h-4 text-[#C5A880]" /> AI Sales Agent searching store catalogue and generating response...
            </div>
          )}
        </div>

        {/* Mode Toggle & AI Suggested Quick Actions */}
        <div className="px-5 py-2.5 neu-inset flex items-center justify-between gap-2 text-xs overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setReplyMode('agent')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                replyMode === 'agent' ? 'neu-gold text-white' : 'neu-button text-slate-600'
              }`}
            >
              {isMM ? 'Agent ပြန်ဖြေမည်' : 'Reply as Agent'}
            </button>
            <button
              type="button"
              onClick={() => setReplyMode('simulate')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                replyMode === 'simulate' ? 'neu-gold text-white' : 'neu-button text-slate-600'
              }`}
            >
              {isMM ? 'AI စမ်းသပ်မည်' : 'Test AI Reply'}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {featuredProduct && (
              <button
                type="button"
                onClick={() =>
                  handleApplySuggestedReply(
                    `We recommend ${featuredProduct.name} (${(featuredProduct.priceMMK || 0).toLocaleString()} MMK). Would you like to reserve one?`
                  )
                }
                className="px-2.5 py-1 neu-button text-[#222222] rounded-lg shrink-0 text-[11px] font-medium transition"
              >
                Recommend {featuredProduct.name.split(' ').slice(0, 2).join(' ')}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleApplySuggestedReply('Would you like me to create a draft order with Cash on Delivery or KBZPay?')
              }
              className="px-2.5 py-1 neu-button text-[#222222] rounded-lg shrink-0 text-[11px] font-medium transition"
            >
              Order Prompt
            </button>
          </div>
        </div>

        {deliveryNotice && (
          <div
            className={`mx-4 mt-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 ${
              deliveryNotice.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : deliveryNotice.type === 'warning'
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {deliveryNotice.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{deliveryNotice.text}</span>
          </div>
        )}

        {/* Chat Input Bar */}
        <div className="p-4 neu-flat flex items-center gap-3">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendUserMessage()}
            placeholder={
              replyMode === 'agent'
                ? selectedConv?.id?.startsWith('conv_tg_')
                  ? isMM ? 'Telegram customer ထံ တိုက်ရိုက်စာပို့ပါ...' : 'Send a live reply to this Telegram customer...'
                  : isMM ? 'Agent အဖြေ ရေးသားပါ...' : 'Type your agent reply...'
                : isMM ? 'Customer မေးခွန်း နမူနာရိုက်ထည့်ပြီး AI ကိုစမ်းသပ်ပါ...' : 'Type a sample customer message to test AI reply...'
            }
            className="flex-1 neu-inset rounded-xl px-4 py-2.5 text-xs text-[#222222] placeholder-slate-400 focus:outline-none transition-all"
          />
          <button
            onClick={handleSendUserMessage}
            disabled={isAiProcessing || !inputText.trim()}
            className="neu-gold text-white p-2.5 rounded-xl shadow-md transition shrink-0 disabled:opacity-50"
          >
            <Send className="w-4 h-4 text-white" />
          </button>
        </div>
      </div>

      {/* Column 3: Customer Memory & CRM Side Panel */}
      <div className="w-80 neu-flat rounded-2xl my-2 mr-2 flex flex-col shrink-0 overflow-y-auto p-4 space-y-4">
        <div>
          <h3 className="font-bold text-[#222222] text-sm mb-1">{isMM ? 'ဝယ်ယူသူ မမ်မိုရီ & CRM' : 'Customer Memory & CRM'}</h3>
          <p className="text-[11px] text-slate-500">Real-time profile, buying intent & history</p>
        </div>

        {/* Customer Basic Info */}
        <div className="p-3.5 neu-inset rounded-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#222222] text-xs">{customer?.name}</span>
            <span className="neu-pill text-[#A98C63] font-bold text-[10px] px-2.5 py-0.5 rounded-full capitalize">
              {customer?.lifecycleStage}
            </span>
          </div>

          <div className="space-y-1 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-500" /> {customer?.phone}
            </div>
            <div className="flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-slate-500" /> Source: Inbound Social Campaign
            </div>
          </div>
        </div>

        {/* AI Generated Intelligence Card */}
        <div className="p-4 neu-flat border border-[#C5A880]/30 rounded-xl space-y-2">
          <div className="flex items-center justify-between text-[#886D49] font-bold text-xs">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#C5A880]" /> AI Insights
            </span>
            <span className="text-[10px] font-mono text-[#A98C63]">Intent: {customer?.buyingIntentScore}/100</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{customer?.aiSummary}</p>
          <div className="text-[11px] text-[#886D49] font-semibold pt-1">
            💡 <strong>Next Action:</strong> {customer?.recommendedFollowUp}
          </div>
        </div>

        {/* Previous Orders List */}
        <div className="space-y-2">
          <h4 className="font-bold text-[#222222] text-xs flex items-center justify-between">
            <span>{isMM ? 'ယခင် အမှာစာများ' : 'Order History'} ({customerOrders.length})</span>
            <button onClick={() => onNavigateTab('orders')} className="text-[11px] text-[#A98C63] font-bold hover:underline">
              View All
            </button>
          </h4>

          {customerOrders.length === 0 ? (
            <p className="text-xs text-slate-500 italic">No completed orders yet. Draft order active in chat.</p>
          ) : (
            <div className="space-y-2">
              {customerOrders.map((ord) => (
                <div key={ord.id} className="p-3 neu-inset rounded-xl text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-[#222222]">
                    <span>Order #{ord.id}</span>
                    <span className="text-emerald-700">{ord.totalMMK.toLocaleString()} MMK</span>
                  </div>
                  <div className="text-[10px] text-slate-500 capitalize">Status: {ord.status}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Internal Customer Notes */}
        <div className="space-y-2">
          <h4 className="font-bold text-[#222222] text-xs">{isMM ? 'မှတ်စုများ' : 'Internal Notes'}</h4>
          <div className="space-y-1.5">
            {customer?.notes.map((note, idx) => (
              <div key={idx} className="p-2.5 neu-inset rounded-xl text-xs text-slate-600 leading-snug">
                • {note}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
