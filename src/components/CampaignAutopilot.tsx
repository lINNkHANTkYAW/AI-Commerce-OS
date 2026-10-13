import React, { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  Copy,
  Check,
  Package,
  Layers,
  Image as ImageIcon,
  FileText,
  DollarSign,
  Share2,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Send
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { Product } from '../types';

interface CampaignAutopilotProps {
  onNavigateTab: (tab: any) => void;
}

export const CampaignAutopilot: React.FC<CampaignAutopilotProps> = ({ onNavigateTab }) => {
  const { state, addCampaign, createApprovalRequest } = useAppStore();

  const isMM = state.language === 'my';

  // State: Product selection
  const [selectedProductId, setSelectedProductId] = useState<string>(
    state.products[0]?.id || ''
  );

  // State: Campaign goal / customization prompt
  const [promptInput, setPromptInput] = useState(
    'Promote our top product to students and professionals across Facebook, Instagram, and Telegram with special pricing and fast delivery.'
  );
  const [budgetUSD, setBudgetUSD] = useState(100);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedCampaign, setGeneratedCampaign] = useState<any>(null);

  // Active output tab: STRICTLY ONLY TWO TABS as requested:
  // 1. AI Content Writing tab
  // 2. AI Image Generation tab
  const [activeTab, setActiveTab] = useState<'content' | 'image'>('content');
  const [contentChannel, setContentChannel] = useState<'facebook' | 'instagram' | 'telegram'>('facebook');
  const [copiedText, setCopiedText] = useState(false);

  // Poster generation state
  const [isGeneratingPoster, setIsGeneratingPoster] = useState(false);
  const [posterData, setPosterData] = useState<any>(null);

  const selectedProduct = state.products.find((p) => p.id === selectedProductId) || state.products[0];

  const handleGenerateCampaign = async () => {
    if (!selectedProduct) {
      alert(isMM ? 'ကမ်ပိန်းပြုလုပ်မည့် ပစ္စည်းကို အရင်ရွေးချယ်ပါ' : 'Please select a product for the campaign first.');
      return;
    }

    setIsGenerating(true);

    try {
      const res = await fetch('/api/ai/campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptInput,
          budgetUSD,
          orgName: state.currentOrg?.name || 'My Store',
          brandVoice: state.currentOrg?.toneOfVoice || 'Helpful, engaging, professional',
          selectedProduct: {
            id: selectedProduct.id,
            name: selectedProduct.name,
            category: selectedProduct.category,
            priceMMK: selectedProduct.priceMMK,
            stockQuantity: selectedProduct.stockQuantity,
            description: selectedProduct.description,
          },
          productsContext: state.products.map(p => `${p.name} (${p.category}): ${p.priceMMK} MMK`).slice(0, 8).join('; '),
        }),
      });

      const data = await res.json();
      if (data.campaign) {
        setGeneratedCampaign(data.campaign);
        // Automatically fetch poster art direction as well
        handleGeneratePoster(data.campaign);
      }
    } catch (e) {
      console.error('Error generating campaign:', e);
      // Fallback tailored to selected product
      const fallbackCampaign = {
        title: `${selectedProduct.name} Official Campaign`,
        objective: `Drive direct sales and social inquiries for ${selectedProduct.name}`,
        targetAudience: 'Active social media shoppers, students, and professionals in Myanmar',
        valueProposition: `Official warranty, guaranteed stock, and express Yangon delivery for ${selectedProduct.name}`,
        offerDetails: `Special promotional price: ${(selectedProduct.priceMMK || 0).toLocaleString()} MMK with fast delivery via KPay/WavePay/COD.`,
        content: {
          facebookCopy: `🔥 OFFICIAL PROMOTION: ${selectedProduct.name.toUpperCase()}!\n\nUpgrade your daily workflow with genuine ${selectedProduct.name}!\n\n💰 Official Price: ${(selectedProduct.priceMMK || 0).toLocaleString()} MMK\n📦 In Stock: ${selectedProduct.stockQuantity} units ready to deliver\n\n✅ 100% Genuine Quality Guarantee\n✅ Fast Delivery across Yangon & Myanmar\n✅ KBZPay / WavePay / Cash on Delivery accepted\n\n💬 Send us a direct message or reply to order now!`,
          instagramCaption: `Elevate your lifestyle with ${selectedProduct.name}! ✨ Premium performance meets unbeatable value. Available now for ${(selectedProduct.priceMMK || 0).toLocaleString()} MMK. Tap link in bio or DM to claim yours today! #NovaTech #${selectedProduct.category?.replace(/\s+/g, '') || 'Retail'} #YangonShopping`,
          videoScript: `[Hook 0-3s]: "Looking for the best ${selectedProduct.category || 'tech'} in 2026?"\n[Body 3-15s]: Showcase ${selectedProduct.name} in action with pristine finish.\n[Offer 15-25s]: "Get official ${selectedProduct.name} for just ${(selectedProduct.priceMMK || 0).toLocaleString()} MMK!"\n[CTA 25-30s]: "Tap message below or chat with us on Telegram now!"`,
        },
        creativeBrief: {
          visualConcept: `Commercial advertising poster for ${selectedProduct.name} featuring studio lighting, sleek reflections, and bold promotional badges.`,
          brandColors: ['#C5A880', '#222222', '#10B981'],
          imagePrompt: `A high-end professional advertising marketing poster for ${selectedProduct.name}, luxury studio lighting, dramatic backlight, vibrant bokeh reflections, premium commercial product photography, 4k ultra detailed.`,
          typographyGuide: 'Bold clean sans-serif headline with price highlight badge',
          ctaText: 'Order via KPay / WavePay',
          recommendedDimensions: '1080x1080',
        },
        hashtags: [`#${selectedProduct.name.replace(/\s+/g, '')}`, '#MyanmarShopping', '#OfficialStore'],
        kpis: {
          expectedInquiries: 35,
          expectedOrders: 12,
          targetRevenueUSD: Math.round(((selectedProduct.priceMMK || 100000) * 12) / 2100),
        },
      };
      setGeneratedCampaign(fallbackCampaign);
      handleGeneratePoster(fallbackCampaign);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGeneratePoster = async (campaignContext?: any) => {
    if (!selectedProduct) return;
    setIsGeneratingPoster(true);

    try {
      const res = await fetch('/api/ai/poster-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: selectedProduct.name,
          productCategory: selectedProduct.category,
          priceMMK: selectedProduct.priceMMK,
          brandVoice: state.currentOrg?.toneOfVoice,
          campaignGoal: campaignContext?.objective || promptInput,
        }),
      });
      const data = await res.json();
      if (data.poster) {
        setPosterData(data.poster);
      }
    } catch (err) {
      console.warn('Poster creative brief fallback:', err);
    } finally {
      setIsGeneratingPoster(false);
    }
  };

  const handleApproveAndSchedule = () => {
    if (!generatedCampaign || !selectedProduct) return;

    const newCamp = addCampaign({
      title: generatedCampaign.title || `${selectedProduct.name} Promo`,
      objective: generatedCampaign.objective || `Campaign for ${selectedProduct.name}`,
      targetAudience: generatedCampaign.targetAudience || 'Target customers',
      budgetUSD,
      recommendedProductIds: [selectedProduct.id],
      valueProposition: generatedCampaign.valueProposition || `${selectedProduct.name} value proposition`,
      offerDetails: `${(selectedProduct.priceMMK || 0).toLocaleString()} MMK special offer`,
      channels: ['facebook', 'instagram', 'telegram'],
      content: generatedCampaign.content || {},
      creativeBrief: generatedCampaign.creativeBrief || {
        visualConcept: `Commercial poster for ${selectedProduct.name}`,
        brandColors: ['#C5A880', '#222222'],
        imagePrompt: `Professional poster for ${selectedProduct.name}`,
        typographyGuide: 'Bold modern headline',
        ctaText: 'Order Now',
        recommendedDimensions: '1080x1080',
      },
      hashtags: generatedCampaign.hashtags || ['#AICommerceOS'],
      status: 'scheduled',
      startDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      endDate: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString(),
      kpis: generatedCampaign.kpis || {
        expectedInquiries: 30,
        expectedOrders: 8,
        targetRevenueUSD: 2500,
      },
    });

    createApprovalRequest({
      type: 'publish_campaign',
      title: `Launch Campaign: ${newCamp.title}`,
      description: `AI Autopilot generated campaign content & marketing poster for ${selectedProduct.name} ($${budgetUSD} budget).`,
      requestedBy: 'ai',
      requesterName: 'AI Campaign Autopilot',
      riskLevel: 'medium',
      payload: { campaignId: newCamp.id, productId: selectedProduct.id },
    });

    alert(isMM ? 'ကမ်ပိန်း နှင့် ကြော်ငြာပိုစတာကို ခွင့်ပြုချက် စင်တာ သို့ ပို့ဆောင်ပြီးပါပြီ!' : 'Campaign content and marketing poster sent to Approval Center!');
    onNavigateTab('calendar');
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full neu-pill text-[#A98C63] text-xs font-bold mb-1">
            <Sparkles className="w-3.5 h-3.5 text-[#A98C63]" />
            <span>AI Campaign Autopilot</span>
          </div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">
            {isMM ? 'AI ကမ်ပိန်း ရေးဆွဲသူ' : 'AI Campaign Autopilot'}
          </h2>
          <p className="text-xs text-slate-500">
            {isMM
              ? 'မိမိဆိုင်၏ ပစ္စည်းကို ရွေးချယ်ပြီး အရောင်းပိုစတာ နှင့် ဆိုရှယ်မီဒီယာ စာသားများကို AI ဖြင့် အလိုအလျောက် ရေးဆွဲပါ'
              : 'Select a store product to automatically generate high-converting social media content and professional marketing posters.'}
          </p>
        </div>
      </div>

      {/* Step 1: Product Selection & Campaign Goal */}
      <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-5">
        <div>
          <label className="block text-xs font-bold text-[#222222] uppercase tracking-wider mb-2">
            {isMM ? '၁။ ကမ်ပိန်း ပြုလုပ်မည့် ပစ္စည်း ရွေးချယ်ပါ' : '1. Select Target Product for Campaign'}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {state.products.map((prod) => {
              const isSelected = selectedProductId === prod.id;
              return (
                <div
                  key={prod.id}
                  onClick={() => setSelectedProductId(prod.id)}
                  className={`p-3 rounded-xl cursor-pointer transition flex items-center gap-3 border ${
                    isSelected
                      ? 'border-[#C5A880] neu-inset bg-[#FAF8F5] shadow-xs'
                      : 'border-transparent neu-button hover:border-[#C5A880]/30'
                  }`}
                >
                  <div className="w-12 h-12 rounded-lg bg-[#EAE5DC]/50 overflow-hidden shrink-0 flex items-center justify-center">
                    {prod.imageUrl ? (
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Package className="w-6 h-6 text-[#A98C63]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-bold truncate ${isSelected ? 'text-[#886D49]' : 'text-[#222222]'}`}>
                      {prod.name}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500">
                      {(prod.priceMMK || 0).toLocaleString()} MMK
                    </p>
                    <span className="text-[10px] text-slate-400 block truncate">
                      Stock: {prod.stockQuantity}
                    </span>
                  </div>
                  {isSelected && <CheckCircle2 className="w-4 h-4 text-[#C5A880] shrink-0" />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 2: Campaign Objective Prompt & Budget */}
        <div className="pt-2 border-t border-[#EAE5DC] space-y-3">
          <label className="block text-xs font-bold text-[#222222] uppercase tracking-wider">
            {isMM ? '၂။ ကမ်ပိန်း ရည်ရွယ်ချက် ဖော်ပြပါ' : '2. Describe Campaign Angle & Promotion Goal'}
          </label>

          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              rows={2}
              placeholder={
                isMM
                  ? 'ဥပမာ - ရာသီပိတ် အထူးလျှော့ဈေး နှင့် လက်ဆောင်ပစ္စည်းများဖြင့် မိတ်ဆက်လိုသည်...'
                  : 'e.g. Highlight fast delivery, flexible payment via KPay/WavePay, and official warranty for our featured product...'
              }
              className="flex-1 neu-inset rounded-xl p-3 text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880] leading-relaxed"
            />

            <div className="flex flex-col justify-between gap-2 shrink-0 sm:w-48">
              <div className="neu-inset p-2 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Budget:</span>
                <div className="flex items-center font-bold text-[#A98C63]">
                  $<input
                    type="number"
                    value={budgetUSD}
                    onChange={(e) => setBudgetUSD(parseInt(e.target.value) || 50)}
                    className="w-12 text-right bg-transparent focus:outline-none font-bold text-[#A98C63]"
                  />
                </div>
              </div>

              <button
                onClick={handleGenerateCampaign}
                disabled={isGenerating}
                className="w-full neu-gold text-white font-bold py-3 px-4 rounded-xl shadow-md transition-all text-xs flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-white" />
                <span>
                  {isGenerating
                    ? isMM ? 'AI ရေးဆွဲနေပါသည်...' : 'Generating Campaign...'
                    : isMM ? 'ကမ်ပိန်း ထုတ်လုပ်မည်' : 'Generate Campaign'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Generated Campaign Output View: STRICTLY ONLY TWO TABS */}
      {generatedCampaign && (
        <div className="neu-flat rounded-2xl p-6 shadow-md space-y-6 animate-fade-in">
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAE5DC] pb-4">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#A98C63]">
                {isMM ? 'ထုတ်လုပ်ပြီးသော ကမ်ပိန်း' : 'Generated Campaign Strategy'}
              </span>
              <h3 className="font-bold text-[#222222] text-lg">{generatedCampaign.title}</h3>
              <p className="text-xs text-slate-500 leading-relaxed">{generatedCampaign.objective}</p>
            </div>

            <button
              onClick={handleApproveAndSchedule}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl shadow-md text-xs flex items-center justify-center gap-2 shrink-0"
            >
              <CheckCircle2 className="w-4 h-4 text-white" />
              <span>{isMM ? 'ကမ်ပိန်း အတည်ပြုပြီး စီစဉ်မည်' : 'Approve & Schedule Campaign'}</span>
            </button>
          </div>

          {/* Product Spotlight & Strategy Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3 bg-[#FAF8F5] border border-[#EAE5DC] rounded-xl space-y-1">
              <span className="text-[10px] text-[#A98C63] font-bold uppercase">
                {isMM ? 'ပစ်မှတ် ကုန်ပစ္စည်း' : 'Target Product'}
              </span>
              <p className="font-semibold text-[#222222] truncate">{selectedProduct?.name}</p>
              <p className="text-[11px] font-mono text-slate-500">{(selectedProduct?.priceMMK || 0).toLocaleString()} MMK</p>
            </div>
            <div className="p-3 bg-[#FAF8F5] border border-[#EAE5DC] rounded-xl space-y-1">
              <span className="text-[10px] text-purple-700 font-bold uppercase">
                {isMM ? 'ပစ်မှတ် ပရိသတ်' : 'Target Audience'}
              </span>
              <p className="font-semibold text-[#222222]">{generatedCampaign.targetAudience}</p>
            </div>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
              <span className="text-[10px] text-emerald-700 font-bold uppercase">
                {isMM ? 'ရည်မှန်း အရောင်းပမာဏ' : 'Target Revenue KPI'}
              </span>
              <p className="font-bold text-emerald-800">
                ${generatedCampaign.kpis?.targetRevenueUSD} USD ({generatedCampaign.kpis?.expectedOrders} Orders)
              </p>
            </div>
          </div>

          {/* TWO TABS ONLY: AI Content Writing & AI Image Generation */}
          <div className="space-y-4">
            <div className="flex items-center gap-4 border-b border-[#EAE5DC] text-xs">
              <button
                onClick={() => setActiveTab('content')}
                className={`pb-3 px-4 font-bold flex items-center gap-2 border-b-2 transition ${
                  activeTab === 'content'
                    ? 'border-[#C5A880] text-[#A98C63]'
                    : 'border-transparent text-slate-500 hover:text-[#222222]'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>{isMM ? 'AI အကြောင်းအရာ ရေးသားချက်' : 'AI Content Writing'}</span>
              </button>

              <button
                onClick={() => setActiveTab('image')}
                className={`pb-3 px-4 font-bold flex items-center gap-2 border-b-2 transition ${
                  activeTab === 'image'
                    ? 'border-[#C5A880] text-[#A98C63]'
                    : 'border-transparent text-slate-500 hover:text-[#222222]'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                <span>{isMM ? 'AI ကြော်ငြာပိုစတာ ပုံရိပ်ထုတ်လုပ်ခြင်း' : 'AI Image Generation'}</span>
              </button>
            </div>

            {/* TAB 1: AI Content Writing */}
            {activeTab === 'content' && (
              <div className="space-y-4 animate-fade-in">
                {/* Sub-channel selection for copying ready-to-post text */}
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500 font-medium">
                    {isMM ? 'လူမှုကွန်ရက် ရွေးပါ:' : 'Channel Post:'}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setContentChannel('facebook')}
                      className={`px-3 py-1 rounded-lg font-semibold text-xs transition ${
                        contentChannel === 'facebook'
                          ? 'neu-gold text-white font-bold'
                          : 'neu-button text-[#222222]'
                      }`}
                    >
                      Facebook Post
                    </button>
                    <button
                      onClick={() => setContentChannel('instagram')}
                      className={`px-3 py-1 rounded-lg font-semibold text-xs transition ${
                        contentChannel === 'instagram'
                          ? 'neu-gold text-white font-bold'
                          : 'neu-button text-[#222222]'
                      }`}
                    >
                      Instagram Caption
                    </button>
                    <button
                      onClick={() => setContentChannel('telegram')}
                      className={`px-3 py-1 rounded-lg font-semibold text-xs transition ${
                        contentChannel === 'telegram'
                          ? 'neu-gold text-white font-bold'
                          : 'neu-button text-[#222222]'
                      }`}
                    >
                      Reels / Video Script
                    </button>
                  </div>
                </div>

                {/* Content Box */}
                <div className="p-5 neu-inset rounded-xl text-xs space-y-3">
                  <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-2">
                    <span className="font-bold text-[#222222]">
                      {contentChannel === 'facebook' && 'Facebook Campaign Post Copy'}
                      {contentChannel === 'instagram' && 'Instagram Caption & Hashtags'}
                      {contentChannel === 'telegram' && 'Short-form Video & Reels Script (30 Seconds)'}
                    </span>
                    <button
                      onClick={() => {
                        const copyText =
                          contentChannel === 'facebook'
                            ? generatedCampaign.content?.facebookCopy || ''
                            : contentChannel === 'instagram'
                            ? generatedCampaign.content?.instagramCaption || ''
                            : generatedCampaign.content?.videoScript || '';
                        copyToClipboard(copyText);
                      }}
                      className="text-[#A98C63] hover:underline flex items-center gap-1 font-semibold text-xs"
                    >
                      {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedText ? (isMM ? 'ကူးယူပြီးပါပြီ' : 'Copied!') : (isMM ? 'စာသား ကူးယူမည်' : 'Copy Text')}</span>
                    </button>
                  </div>

                  {contentChannel === 'facebook' && (
                    <p className="text-[#222222] whitespace-pre-wrap leading-relaxed font-sans">
                      {generatedCampaign.content?.facebookCopy}
                    </p>
                  )}

                  {contentChannel === 'instagram' && (
                    <div className="space-y-2">
                      <p className="text-[#222222] whitespace-pre-wrap leading-relaxed">
                        {generatedCampaign.content?.instagramCaption}
                      </p>
                      <div className="pt-2 text-[#A98C63] font-mono text-[11px]">
                        {generatedCampaign.hashtags?.join(' ')}
                      </div>
                    </div>
                  )}

                  {contentChannel === 'telegram' && (
                    <div className="neu-flat p-4 rounded-xl font-mono text-[11px] leading-relaxed text-[#222222] whitespace-pre-wrap">
                      {generatedCampaign.content?.videoScript}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: AI Image Generation (Professional Marketing Poster Style) */}
            {activeTab === 'image' && (
              <div className="space-y-5 animate-fade-in">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left Column: Poster Visual Preview */}
                  <div className="lg:col-span-6 space-y-3">
                    <div className="relative rounded-2xl overflow-hidden neu-flat p-3 flex flex-col items-center justify-center bg-[#FAF8F5]">
                      <div className="relative w-full aspect-square rounded-xl overflow-hidden shadow-lg border border-[#EAE5DC] group">
                        {/* High-quality poster rendered */}
                        <img
                          src={selectedProduct?.imageUrl || "/src/assets/images/marketing_poster_demo_1791823588076.jpg"}
                          alt={`${selectedProduct?.name} Marketing Poster`}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/src/assets/images/marketing_poster_demo_1791823588076.jpg";
                          }}
                        />

                        {/* Professional Poster Overlay Badge */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-between p-5 text-white">
                          <div className="flex items-center justify-between">
                            <span className="bg-[#C5A880] text-black font-extrabold text-[10px] px-2.5 py-1 rounded-full uppercase tracking-wider shadow-md">
                              {posterData?.styleBadge || 'OFFICIAL LAUNCH'}
                            </span>
                            <span className="text-[11px] font-mono text-white/90">
                              {(selectedProduct?.priceMMK || 0).toLocaleString()} MMK
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            <h4 className="text-xl font-extrabold tracking-tight drop-shadow-md leading-tight">
                              {posterData?.headline || selectedProduct?.name}
                            </h4>
                            <p className="text-xs text-white/90 line-clamp-2 drop-shadow-xs">
                              {posterData?.subtitle || selectedProduct?.description}
                            </p>
                            <div className="pt-2 flex items-center justify-between">
                              <span className="bg-white text-black font-bold text-xs px-3 py-1 rounded-lg shadow-md">
                                {posterData?.ctaText || 'Order via KPay / WavePay'}
                              </span>
                              <span className="text-[10px] text-white/80 font-mono">
                                In Stock: {selectedProduct?.stockQuantity} units
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="w-full flex items-center justify-between px-2 pt-3 text-xs text-slate-500">
                        <span className="flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          {isMM ? 'ထုတ်လုပ်ပြီးသော ကြော်ငြာပိုစတာ' : 'Commercial Marketing Poster (1:1)'}
                        </span>
                        <a
                          href={selectedProduct?.imageUrl || "/src/assets/images/marketing_poster_demo_1791823588076.jpg"}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#A98C63] hover:underline font-semibold flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {isMM ? 'ပုံအပြည့်ကြည့်ရှုမည်' : 'View Full Image'}
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Creative Art Direction & Prompt Specs */}
                  <div className="lg:col-span-6 space-y-4">
                    <div className="neu-flat p-5 rounded-2xl space-y-4">
                      <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-3">
                        <h4 className="font-bold text-[#222222] text-sm flex items-center gap-2">
                          <ImageIcon className="w-4 h-4 text-[#A98C63]" />
                          <span>{isMM ? 'ပိုစတာ ဒီဇိုင်း အသေးစိတ်' : 'Poster Creative Art Direction'}</span>
                        </h4>
                        <button
                          onClick={() => handleGeneratePoster(generatedCampaign)}
                          disabled={isGeneratingPoster}
                          className="neu-button px-2.5 py-1 rounded-lg text-xs font-semibold text-[#A98C63] flex items-center gap-1.5 hover:text-black"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingPoster ? 'animate-spin' : ''}`} />
                          <span>{isGeneratingPoster ? 'Regenerating...' : 'Regenerate Art Brief'}</span>
                        </button>
                      </div>

                      {/* Poster Specs */}
                      <div className="space-y-3 text-xs">
                        <div>
                          <span className="text-slate-500 font-semibold block text-[11px] mb-1">
                            {isMM ? 'ပိုစတာ ခေါင်းစဉ် (Headline):' : 'Poster Advertising Headline:'}
                          </span>
                          <p className="font-bold text-[#222222] neu-inset p-2.5 rounded-xl">
                            {posterData?.headline || `Upgrade to ${selectedProduct?.name}`}
                          </p>
                        </div>

                        <div>
                          <span className="text-slate-500 font-semibold block text-[11px] mb-1">
                            {isMM ? 'တန်ဖိုးဖော်ပြချက် (Subtitle):' : 'Value Proposition & Badge:'}
                          </span>
                          <p className="text-slate-700 neu-inset p-2.5 rounded-xl">
                            {posterData?.subtitle || `Special offer: ${(selectedProduct?.priceMMK || 0).toLocaleString()} MMK with fast delivery across Myanmar.`}
                          </p>
                        </div>

                        <div>
                          <span className="text-slate-500 font-semibold block text-[11px] mb-1">
                            {isMM ? 'အရောင်တွဲဖက်မှု (Brand Color Palette):' : 'Recommended Color Palette:'}
                          </span>
                          <div className="flex items-center gap-2">
                            {(posterData?.colorPalette || ['#C5A880', '#222222', '#10B981']).map((col: string, idx: number) => (
                              <div
                                key={idx}
                                className="flex items-center gap-1.5 neu-inset px-2.5 py-1 rounded-lg text-[11px] font-mono"
                              >
                                <span className="w-3.5 h-3.5 rounded-full border border-black/10" style={{ backgroundColor: col }} />
                                <span>{col}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Detailed Image Generation Prompt */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-slate-500 font-semibold text-[11px]">
                              {isMM ? 'AI Image Prompt (Gemini / Imagen 3):' : 'AI Poster Image Generation Prompt:'}
                            </span>
                            <button
                              onClick={() => copyToClipboard(posterData?.imagePrompt || generatedCampaign.creativeBrief?.imagePrompt || '')}
                              className="text-[#A98C63] hover:underline flex items-center gap-1 text-[11px] font-semibold"
                            >
                              <Copy className="w-3 h-3" /> Copy Prompt
                            </button>
                          </div>
                          <div className="neu-inset p-3 rounded-xl font-mono text-[11px] text-slate-800 leading-relaxed max-h-36 overflow-y-auto">
                            {posterData?.imagePrompt || generatedCampaign.creativeBrief?.imagePrompt}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
