import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  Copy,
  Check,
  Package,
  Image as ImageIcon,
  FileText,
  Share2,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  X,
  Download,
  Trash2,
  Calendar,
  Eye,
  EyeOff,
  Save,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import type { CampaignStatus, ChannelType } from '../types';
import {
  getSafeSocialHref,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_META,
} from '../utils/socialMedia';

interface CampaignAutopilotProps {
  onNavigateTab: (tab: any) => void;
}

type CopyChannel = 'facebook' | 'instagram' | 'telegram' | 'video';
type AspectRatioOption = '1:1' | '4:5' | '9:16' | '16:9';

const CAMPAIGN_STATUS_OPTIONS: CampaignStatus[] = [
  'draft',
  'awaiting_approval',
  'approved',
  'scheduled',
  'active',
  'paused',
  'completed',
];

const ASPECT_RATIO_CLASSES: Record<AspectRatioOption, string> = {
  '1:1': 'aspect-square',
  '4:5': 'aspect-[4/5]',
  '9:16': 'aspect-[9/16] max-h-[520px] mx-auto',
  '16:9': 'aspect-video',
};

export const CampaignAutopilot: React.FC<CampaignAutopilotProps> = ({ onNavigateTab }) => {
  const {
    state,
    addCampaign,
    updateCampaignStatus,
    deleteCampaign,
    createApprovalRequest,
    refreshOrgDataFromSupabase,
  } = useAppStore();

  const isMM = state.language === 'my';

  // View toggle: Create vs Saved Campaigns
  const [viewMode, setViewMode] = useState<'builder' | 'library'>('builder');
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Builder inputs
  const [selectedProductId, setSelectedProductId] = useState<string>(state.products[0]?.id || '');
  const [promptInput, setPromptInput] = useState(
    'Promote our featured product to students and professionals with special pricing, official warranty, and fast delivery.'
  );
  const [budgetUSD, setBudgetUSD] = useState(100);
  const [outputLanguage, setOutputLanguage] = useState<'en' | 'my' | 'bilingual'>(isMM ? 'my' : 'en');
  const [selectedChannels, setSelectedChannels] = useState<ChannelType[]>(['facebook', 'instagram', 'telegram']);
  const [startDateInput, setStartDateInput] = useState(() => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  });

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedCampaign, setGeneratedCampaign] = useState<any>(null);
  const [usedFallbackCopy, setUsedFallbackCopy] = useState(false);

  // Output tabs & copy editing
  const [activeTab, setActiveTab] = useState<'content' | 'image'>('content');
  const [contentChannel, setContentChannel] = useState<CopyChannel>('facebook');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Poster art brief + real AI image generation state
  const [isGeneratingPosterBrief, setIsGeneratingPosterBrief] = useState(false);
  const [posterData, setPosterData] = useState<any>(null);
  const [posterPromptInput, setPosterPromptInput] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('1:1');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatedPosterUrl, setGeneratedPosterUrl] = useState<string | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);

  // Keep selectedProductId synced if products arrive asynchronously from Supabase
  useEffect(() => {
    if (state.products.length === 0) {
      if (selectedProductId) setSelectedProductId('');
      return;
    }
    const stillExists = state.products.some((p) => p.id === selectedProductId);
    if (!stillExists) {
      setSelectedProductId(state.products[0].id);
    }
  }, [state.products, selectedProductId]);

  const selectedProduct = state.products.find((p) => p.id === selectedProductId) || state.products[0];

  const showNotice = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const toggleChannel = (ch: ChannelType) => {
    setSelectedChannels((prev) => {
      if (prev.includes(ch)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== ch);
      }
      return [...prev, ch];
    });
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await refreshOrgDataFromSupabase(state.currentOrg.id);
      if (res.ok) {
        showNotice('success', isMM ? 'ကမ်ပိန်းစာရင်းကို စင့်ခ်လုပ်ပြီးပါပြီ။' : 'Campaigns synced from live database.');
      } else {
        showNotice('error', isMM ? 'စင့်ခ်လုပ်၍မရပါ။' : 'Could not sync campaigns right now.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGeneratePosterBrief = async (campaignContext?: any) => {
    if (!selectedProduct) return;
    setIsGeneratingPosterBrief(true);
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
        if (data.poster.imagePrompt) {
          setPosterPromptInput(data.poster.imagePrompt);
        }
      }
    } catch (err) {
      console.warn('Poster art brief request failed:', err);
      showNotice('error', 'Could not refresh the poster creative brief.');
    } finally {
      setIsGeneratingPosterBrief(false);
    }
  };

  const handleGenerateCampaign = async () => {
    if (!selectedProduct) {
      showNotice(
        'error',
        isMM ? 'ကမ်ပိန်းပြုလုပ်မည့် ပစ္စည်းကို အရင်ရွေးချယ်ပါ။' : 'Please add or select a product for the campaign first.'
      );
      return;
    }

    setIsGenerating(true);
    setGeneratedPosterUrl(null);
    setUsedFallbackCopy(false);

    const socialMedia = state.currentOrg?.settings?.socialMedia || {};
    const fbLink = getSafeSocialHref('facebook', socialMedia.facebook);
    const igLink = getSafeSocialHref('instagram', socialMedia.instagram);
    const ttLink = getSafeSocialHref('tiktok', socialMedia.tiktok);

    try {
      const res = await fetch('/api/ai/campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgId: state.currentOrg?.id,
          socialMedia: {
            facebook: fbLink || '',
            instagram: igLink || '',
            tiktok: ttLink || '',
          },
          prompt: promptInput,
          budgetUSD,
          language: outputLanguage,
          channels: selectedChannels,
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
          productsContext: state.products
            .map((p) => `${p.name} (${p.category}): ${p.priceMMK} MMK`)
            .slice(0, 8)
            .join('; '),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.campaign) {
        showNotice('error', data?.message || 'Failed to generate campaign. Please try again.');
        return;
      }

      setGeneratedCampaign(data.campaign);
      setUsedFallbackCopy(Boolean(data.usedFallback));
      setPosterPromptInput(data.campaign.creativeBrief?.imagePrompt || '');
      showNotice(
        data.usedFallback ? 'info' : 'success',
        data.usedFallback
          ? 'AI is experiencing high demand — generated a structured draft grounded in your catalog.'
          : 'Campaign strategy, multi-channel copy, and poster prompt generated!'
      );
      void handleGeneratePosterBrief(data.campaign);
    } catch (e: any) {
      showNotice('error', e?.message || 'Network error while generating campaign.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGeneratePosterImage = async () => {
    const promptToUse = (posterPromptInput || posterData?.imagePrompt || generatedCampaign?.creativeBrief?.imagePrompt || '').trim();
    if (!promptToUse) {
      showNotice('error', 'Please enter an image prompt first.');
      return;
    }

    setIsGeneratingImage(true);
    try {
      const res = await fetch('/api/ai/poster-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToUse,
          aspectRatio,
          productName: selectedProduct?.name || 'Featured Product',
        }),
      });
      const data = await res.json();
      if (res.status === 429 || data?.error === 'quota_unavailable') {
        showNotice(
          'info',
          data?.message ||
            'Live AI image generation is unavailable on the current API tier. Click "Export PNG" below the poster preview to download a ready-to-post graphic!'
        );
        return;
      }
      if (!res.ok || !data.imageUrl) {
        showNotice('error', data?.message || data?.error || 'Could not generate poster image right now.');
        return;
      }
      setGeneratedPosterUrl(data.imageUrl);
      setGeneratedCampaign((prev: any) =>
        prev
          ? {
              ...prev,
              creativeBrief: {
                ...(prev.creativeBrief || {}),
                imagePrompt: promptToUse,
                generatedPosterUrl: data.imageUrl,
                recommendedDimensions: aspectRatio,
              },
            }
          : prev
      );
      showNotice('success', 'AI marketing poster visual generated and attached to this campaign!');
    } catch (err: any) {
      showNotice('error', err?.message || 'Network error while generating poster image.');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleExportPosterPng = async () => {
    const dims: Record<AspectRatioOption, { w: number; h: number }> = {
      '1:1': { w: 1080, h: 1080 },
      '4:5': { w: 1080, h: 1350 },
      '9:16': { w: 1080, h: 1920 },
      '16:9': { w: 1280, h: 720 },
    };
    const { w, h } = dims[aspectRatio];
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = posterData?.colorPalette || ['#C5A880', '#222222', '#FAF8F5'];
    const accent = palette[0] || '#C5A880';
    const bgDark = palette[1] || '#222222';

    // Base studio gradient background
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, bgDark);
    grad.addColorStop(1, '#111111');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Draw background photo when CORS permits
    const src = generatedPosterUrl || selectedProduct?.imageUrl;
    if (src) {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = src;
        });
        const scale = Math.max(w / img.width, h / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } catch {
        // Keep luxury gradient if external host restricts CORS export
      }
    }

    if (showOverlay) {
      const shade = ctx.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(0,0,0,0.45)');
      shade.addColorStop(0.5, 'rgba(0,0,0,0.1)');
      shade.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);

      const pad = Math.round(w * 0.06);

      // Badge
      const badge = String(posterData?.styleBadge || 'FEATURED LAUNCH').toUpperCase();
      ctx.font = 'bold 24px sans-serif';
      const badgeW = ctx.measureText(badge).width + 44;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(pad, pad, badgeW, 50, 25);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.fillText(badge, pad + 22, pad + 33);

      // Price tag
      const priceText = `${(selectedProduct?.priceMMK || 0).toLocaleString()} MMK`;
      ctx.font = 'bold 28px monospace';
      const priceW = ctx.measureText(priceText).width + 40;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(w - pad - priceW, pad, priceW, 52, 16);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(priceText, w - pad - priceW + 20, pad + 36);

      // Headline wrapped
      const headline = String(posterData?.headline || selectedProduct?.name || 'Featured Product');
      const subtitle = String(posterData?.subtitle || selectedProduct?.description || '');
      const ctaText = String(posterData?.ctaText || 'Order via KPay / WavePay');

      const wrapText = (text: string, maxW: number, maxLines: number): string[] => {
        const words = text.split(/\s+/);
        const lines: string[] = [];
        let cur = '';
        for (const word of words) {
          const test = cur ? `${cur} ${word}` : word;
          if (ctx.measureText(test).width > maxW && cur) {
            lines.push(cur);
            cur = word;
            if (lines.length >= maxLines) break;
          } else {
            cur = test;
          }
        }
        if (cur && lines.length < maxLines) lines.push(cur);
        return lines;
      };

      const maxTextW = w - pad * 2;
      ctx.font = `800 ${Math.round(w * 0.056)}px sans-serif`;
      const hLines = wrapText(headline, maxTextW, 2);

      ctx.font = `400 ${Math.round(w * 0.026)}px sans-serif`;
      const sLines = wrapText(subtitle, maxTextW, 2);

      const ctaH = 66;
      let y = h - pad - ctaH - 36 - sLines.length * Math.round(w * 0.036) - hLines.length * Math.round(w * 0.068);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(w * 0.056)}px sans-serif`;
      for (const line of hLines) {
        ctx.fillText(line, pad, y);
        y += Math.round(w * 0.068);
      }

      y += 6;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `400 ${Math.round(w * 0.026)}px sans-serif`;
      for (const line of sLines) {
        ctx.fillText(line, pad, y);
        y += Math.round(w * 0.036);
      }

      // CTA Button
      ctx.font = 'bold 26px sans-serif';
      const ctaW = Math.min(maxTextW, ctx.measureText(ctaText).width + 56);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(pad, h - pad - ctaH, ctaW, ctaH, 16);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.fillText(ctaText, pad + 28, h - pad - 24);

      // Brand name footer
      ctx.font = '600 22px sans-serif';
      const brandLabel = state.currentOrg?.name || '';
      const brandW = ctx.measureText(brandLabel).width;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(brandLabel, w - pad - brandW, h - pad - 24);
    }

    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${(selectedProduct?.name || 'campaign_poster').replace(/[^a-zA-Z0-9]+/g, '_')}_${aspectRatio.replace(':', 'x')}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showNotice('success', `Downloaded branded ${aspectRatio} marketing poster PNG!`);
    } catch {
      showNotice('error', 'Could not export this external photo due to image permissions. Generate or upload a local image instead.');
    }
  };

  const updateGeneratedCopy = (field: 'facebookCopy' | 'instagramCaption' | 'telegramCopy' | 'videoScript', value: string) => {
    setGeneratedCampaign((prev: any) =>
      prev
        ? {
            ...prev,
            content: {
              ...(prev.content || {}),
              [field]: value,
            },
          }
        : prev
    );
  };

  const saveCampaignRecord = (mode: 'draft' | 'approval') => {
    if (!generatedCampaign || !selectedProduct) return;

    const startIso = startDateInput
      ? new Date(`${startDateInput}T09:00:00`).toISOString()
      : new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const endIso = new Date(new Date(startIso).getTime() + 14 * 24 * 3600 * 1000).toISOString();
    const finalPosterUrl = generatedPosterUrl || generatedCampaign.creativeBrief?.generatedPosterUrl || undefined;

    const newCamp = addCampaign({
      title: generatedCampaign.title || `${selectedProduct.name} Promo`,
      objective: generatedCampaign.objective || `Campaign for ${selectedProduct.name}`,
      targetAudience: generatedCampaign.targetAudience || 'Target customers',
      budgetUSD,
      recommendedProductIds: [selectedProduct.id],
      valueProposition: generatedCampaign.valueProposition || `${selectedProduct.name} value proposition`,
      offerDetails:
        generatedCampaign.offerDetails || `${(selectedProduct.priceMMK || 0).toLocaleString()} MMK special offer`,
      channels: selectedChannels,
      content: generatedCampaign.content || {},
      creativeBrief: {
        visualConcept: generatedCampaign.creativeBrief?.visualConcept || `Commercial poster for ${selectedProduct.name}`,
        brandColors: generatedCampaign.creativeBrief?.brandColors || ['#C5A880', '#222222'],
        imagePrompt: posterPromptInput || generatedCampaign.creativeBrief?.imagePrompt || `Professional poster for ${selectedProduct.name}`,
        typographyGuide: generatedCampaign.creativeBrief?.typographyGuide || 'Bold modern headline',
        ctaText: posterData?.ctaText || generatedCampaign.creativeBrief?.ctaText || 'Order Now',
        recommendedDimensions: aspectRatio,
        generatedPosterUrl: finalPosterUrl,
      },
      hashtags: generatedCampaign.hashtags || ['#AICommerceOS'],
      status: mode === 'approval' ? 'awaiting_approval' : 'draft',
      startDate: startIso,
      endDate: endIso,
      kpis: generatedCampaign.kpis || {
        expectedInquiries: 30,
        expectedOrders: 8,
        targetRevenueUSD: Math.max(100, Math.round(((selectedProduct.priceMMK || 100000) * 8) / 2100)),
      },
    });

    if (mode === 'approval') {
      createApprovalRequest({
        type: 'publish_campaign',
        title: `Launch Campaign: ${newCamp.title}`,
        description: `AI Autopilot campaign for ${selectedProduct.name} ($${budgetUSD} budget) targeting ${selectedChannels.join(', ')}.`,
        requestedBy: 'ai',
        requesterName: 'AI Campaign Autopilot',
        riskLevel: 'medium',
        payload: { campaignId: newCamp.id, productId: selectedProduct.id },
      });
      showNotice(
        'success',
        isMM
          ? 'ကမ်ပိန်းကို ခွင့်ပြုချက်စင်တာသို့ ပို့ဆောင်ပြီး ဒရပ်ဖ်ပို့စ်များ သိမ်းဆည်းပြီးပါပြီ!'
          : 'Campaign submitted to Approval Center! Linked posts are saved as drafts until approved.'
      );
      setViewMode('library');
    } else {
      showNotice('success', `Saved "${newCamp.title}" as a draft campaign.`);
      setViewMode('library');
    }
  };

  const copyToClipboard = (key: string, text: string) => {
    navigator.clipboard.writeText(text || '');
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDeleteCampaign = (id: string, title: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    deleteCampaign(id);
    setConfirmDeleteId(null);
    showNotice('success', `Deleted campaign "${title}".`);
  };

  const activeCopyField: 'facebookCopy' | 'instagramCaption' | 'telegramCopy' | 'videoScript' =
    contentChannel === 'facebook'
      ? 'facebookCopy'
      : contentChannel === 'instagram'
      ? 'instagramCaption'
      : contentChannel === 'telegram'
      ? 'telegramCopy'
      : 'videoScript';

  const activeCopyValue: string = generatedCampaign?.content?.[activeCopyField] || '';
  const previewImageSrc = generatedPosterUrl || selectedProduct?.imageUrl || '';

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
              ? 'ပစ္စည်းကို ရွေးချယ်ပြီး ဆိုရှယ်မီဒီယာ စာသား၊ AI ကြော်ငြာပိုစတာ ပုံရိပ် နှင့် အချိန်ဇယားကို အလိုအလျောက် ဖန်တီးပါ'
              : 'Generate catalog-grounded campaign copy, real AI marketing posters, and approval-ready scheduled posts.'}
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
            onClick={() => setViewMode('builder')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'builder' ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
            }`}
          >
            {isMM ? 'ကမ်ပိန်း အသစ်' : 'Create Campaign'}
          </button>
          <button
            onClick={() => setViewMode('library')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'library' ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
            }`}
          >
            {isMM ? `သိမ်းထားသော ကမ်ပိန်းများ (${state.campaigns.length})` : `Saved Campaigns (${state.campaigns.length})`}
          </button>
        </div>
      </div>

      {/* Inline Notice Banner */}
      {notice && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.type === 'info'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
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
          <button onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* VIEW 1: SAVED CAMPAIGNS LIBRARY */}
      {viewMode === 'library' && (
        <div className="space-y-4">
          {state.campaigns.length === 0 ? (
            <div className="neu-flat rounded-2xl p-10 text-center space-y-3">
              <Sparkles className="w-9 h-9 text-[#C5A880] mx-auto" />
              <p className="text-sm font-semibold text-[#222222]">No saved campaigns yet</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Generate your first campaign with AI copy and a custom marketing poster to start scheduling posts.
              </p>
              <button
                onClick={() => setViewMode('builder')}
                className="neu-gold text-white font-bold text-xs px-4 py-2 rounded-xl"
              >
                Create First Campaign
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {state.campaigns.map((camp) => {
                const prod = state.products.find((p) => camp.recommendedProductIds?.includes(p.id));
                const thumb = camp.creativeBrief?.generatedPosterUrl || prod?.imageUrl;
                return (
                  <div key={camp.id} className="neu-flat rounded-2xl p-5 space-y-3 flex flex-col justify-between">
                    <div className="flex gap-3.5">
                      <div className="w-20 h-20 rounded-xl bg-[#EAE5DC]/60 overflow-hidden shrink-0 flex items-center justify-center border border-[#EAE5DC]">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={camp.title}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-[#A98C63]" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-sm text-[#222222] truncate">{camp.title}</h3>
                          <span className="text-[11px] font-bold text-[#A98C63] shrink-0">${camp.budgetUSD}</span>
                        </div>
                        <p className="text-xs text-slate-500 line-clamp-2">{camp.objective}</p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {(camp.channels || []).map((ch) => (
                            <span
                              key={ch}
                              className="text-[10px] font-semibold capitalize px-2 py-0.5 rounded neu-inset text-slate-600"
                            >
                              {ch}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EAE5DC] text-xs">
                      <div className="flex items-center gap-2">
                        <select
                          value={camp.status}
                          onChange={(e) => {
                            updateCampaignStatus(camp.id, e.target.value as CampaignStatus);
                            showNotice('success', `Updated "${camp.title}" status to ${e.target.value}.`);
                          }}
                          className="neu-inset rounded-lg px-2.5 py-1 text-[11px] font-semibold text-[#222222] bg-transparent capitalize focus:outline-none"
                        >
                          {CAMPAIGN_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st.replace('_', ' ')}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => onNavigateTab('calendar')}
                          className="text-[11px] font-semibold text-[#A98C63] hover:underline inline-flex items-center gap-1"
                        >
                          <Calendar className="w-3.5 h-3.5" /> Calendar
                        </button>
                      </div>

                      <button
                        onClick={() => handleDeleteCampaign(camp.id, camp.title)}
                        onBlur={() => setConfirmDeleteId((cur) => (cur === camp.id ? null : cur))}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                          confirmDeleteId === camp.id
                            ? 'bg-rose-600 text-white'
                            : 'neu-button text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                        {confirmDeleteId === camp.id ? 'Confirm?' : 'Delete'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CAMPAIGN BUILDER */}
      {viewMode === 'builder' && (
        <>
          <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-5">
            {/* Step 1: Product Selection */}
            <div>
              <label className="block text-xs font-bold text-[#222222] uppercase tracking-wider mb-2">
                {isMM ? '၁။ ကမ်ပိန်း ပြုလုပ်မည့် ပစ္စည်း ရွေးချယ်ပါ' : '1. Select Target Product'}
              </label>

              {state.products.length === 0 ? (
                <div className="neu-inset rounded-xl p-5 text-center space-y-2 text-xs text-slate-500">
                  <Package className="w-7 h-7 text-[#A98C63] mx-auto" />
                  <p>No products in your catalog yet. Add a product first so AI can tailor the campaign.</p>
                  <button
                    onClick={() => onNavigateTab('products')}
                    className="text-[#A98C63] font-bold hover:underline"
                  >
                    Go to Products &amp; Inventory →
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {state.products.map((prod) => {
                    const isSelected = selectedProductId === prod.id;
                    return (
                      <div
                        key={prod.id}
                        onClick={() => setSelectedProductId(prod.id)}
                        className={`p-3 rounded-xl cursor-pointer transition flex items-center gap-3 border ${
                          isSelected
                            ? 'border-[#C5A880] neu-inset bg-[#FAF8F5]'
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
              )}
            </div>

            {/* Step 2: Goal, Language, Channels, Schedule, Budget */}
            <div className="pt-3 border-t border-[#EAE5DC] space-y-4">
              <label className="block text-xs font-bold text-[#222222] uppercase tracking-wider">
                {isMM ? '၂။ ကမ်ပိန်း ရည်ရွယ်ချက် နှင့် ဆက်တင်များ' : '2. Campaign Goal, Language & Channels'}
              </label>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                {/* Language selector */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">Language:</span>
                  {([
                    { key: 'en', label: 'English' },
                    { key: 'my', label: 'မြန်မာ' },
                    { key: 'bilingual', label: 'Bilingual' },
                  ] as const).map((lang) => (
                    <button
                      type="button"
                      key={lang.key}
                      onClick={() => setOutputLanguage(lang.key)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                        outputLanguage === lang.key ? 'neu-gold text-white' : 'neu-button text-slate-600'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>

                {/* Channel toggles */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">Channels:</span>
                  {(['facebook', 'instagram', 'telegram'] as ChannelType[]).map((ch) => {
                    const active = selectedChannels.includes(ch);
                    return (
                      <button
                        type="button"
                        key={ch}
                        onClick={() => toggleChannel(ch)}
                        className={`px-2.5 py-1 rounded-lg font-semibold capitalize transition ${
                          active ? 'bg-emerald-600 text-white' : 'neu-button text-slate-500'
                        }`}
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>

                {/* Start Date */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">Start:</span>
                  <input
                    type="date"
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="neu-inset rounded-lg px-2.5 py-1 text-xs text-[#222222] bg-transparent focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <textarea
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  rows={2}
                  placeholder={
                    isMM
                      ? 'ဥပမာ - ရာသီပိတ် အထူးလျှော့ဈေး နှင့် အိမ်တိုင်ရာရောက် ပို့ဆောင်ခ အခမဲ့...'
                      : 'e.g. Highlight fast delivery, flexible payment via KPay/WavePay, and official warranty...'
                  }
                  className="flex-1 neu-inset rounded-xl p-3 text-xs text-[#222222] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C5A880] leading-relaxed"
                />

                <div className="flex flex-col justify-between gap-2 shrink-0 sm:w-52">
                  <div className="neu-inset p-2.5 rounded-xl flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Budget:</span>
                    <div className="flex items-center font-bold text-[#A98C63]">
                      $
                      <input
                        type="number"
                        min={10}
                        value={budgetUSD}
                        onChange={(e) => setBudgetUSD(Math.max(10, parseInt(e.target.value, 10) || 50))}
                        className="w-16 text-right bg-transparent focus:outline-none font-bold text-[#A98C63]"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleGenerateCampaign}
                    disabled={isGenerating || !selectedProduct}
                    className="w-full neu-gold text-white font-bold py-3 px-4 rounded-xl shadow-md transition-all text-xs flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
                  >
                    <Sparkles className={`w-4 h-4 text-white ${isGenerating ? 'animate-spin' : ''}`} />
                    <span>
                      {isGenerating
                        ? isMM
                          ? 'AI ရေးဆွဲနေပါသည်...'
                          : 'Generating...'
                        : isMM
                        ? 'ကမ်ပိန်း ထုတ်လုပ်မည်'
                        : 'Generate Campaign'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Generated Campaign Workspace */}
          {generatedCampaign && (
            <div className="neu-flat rounded-2xl p-6 shadow-md space-y-6">
              {/* Header Banner */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#EAE5DC] pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#A98C63]">
                      {isMM ? 'ထုတ်လုပ်ပြီးသော ကမ်ပိန်း' : 'Generated Campaign Strategy'}
                    </span>
                    {usedFallbackCopy && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        Template Fallback
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-[#222222] text-lg">{generatedCampaign.title}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed">{generatedCampaign.objective}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => saveCampaignRecord('draft')}
                    className="neu-button text-[#222222] font-semibold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5 text-[#A98C63]" />
                    Save Draft
                  </button>
                  <button
                    onClick={() => saveCampaignRecord('approval')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl shadow-md text-xs inline-flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>{isMM ? 'ခွင့်ပြုချက်တင်ပြီး စီစဉ်မည်' : 'Submit for Approval & Schedule'}</span>
                  </button>
                </div>
              </div>

              {/* KPI Highlights */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-3 bg-[#FAF8F5] border border-[#EAE5DC] rounded-xl space-y-1">
                  <span className="text-[10px] text-[#A98C63] font-bold uppercase">Target Product</span>
                  <p className="font-semibold text-[#222222] truncate">{selectedProduct?.name}</p>
                  <p className="text-[11px] font-mono text-slate-500">
                    {(selectedProduct?.priceMMK || 0).toLocaleString()} MMK
                  </p>
                </div>
                <div className="p-3 bg-[#FAF8F5] border border-[#EAE5DC] rounded-xl space-y-1">
                  <span className="text-[10px] text-purple-700 font-bold uppercase">Target Audience</span>
                  <p className="font-semibold text-[#222222]">{generatedCampaign.targetAudience}</p>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
                  <span className="text-[10px] text-emerald-700 font-bold uppercase">Target Revenue KPI</span>
                  <p className="font-bold text-emerald-800">
                    ${generatedCampaign.kpis?.targetRevenueUSD} USD ({generatedCampaign.kpis?.expectedOrders} Orders)
                  </p>
                  <p className="text-[10px] text-emerald-700">
                    Expected Inquiries: {generatedCampaign.kpis?.expectedInquiries ?? '—'}
                  </p>
                </div>
              </div>

              {/* Two Workspace Tabs */}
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
                    <span>{isMM ? 'AI ကြော်ငြာပိုစတာ စတူဒီယို' : 'AI Poster Studio'}</span>
                  </button>
                </div>

                {/* TAB 1: Editable Multi-Channel Copy */}
                {activeTab === 'content' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-500 font-medium">Channel Post:</span>
                      {([
                        { key: 'facebook', label: 'Facebook Post' },
                        { key: 'instagram', label: 'Instagram Caption' },
                        { key: 'telegram', label: 'Telegram Broadcast' },
                        { key: 'video', label: 'Reels / Video Script' },
                      ] as const).map((item) => (
                        <button
                          key={item.key}
                          onClick={() => setContentChannel(item.key)}
                          className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition ${
                            contentChannel === item.key ? 'neu-gold text-white font-bold' : 'neu-button text-[#222222]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="p-5 neu-inset rounded-xl text-xs space-y-3">
                      <div className="flex items-center justify-between border-b border-[#EAE5DC] pb-2">
                        <span className="font-bold text-[#222222]">
                          {contentChannel === 'facebook' && 'Facebook Campaign Post Copy (Editable)'}
                          {contentChannel === 'instagram' && 'Instagram Caption & Hashtags (Editable)'}
                          {contentChannel === 'telegram' && 'Telegram Channel / Broadcast Copy (Editable)'}
                          {contentChannel === 'video' && 'Short-form Video / Reels Script (Editable)'}
                        </span>
                        <button
                          onClick={() => copyToClipboard(contentChannel, activeCopyValue)}
                          className="text-[#A98C63] hover:underline flex items-center gap-1 font-semibold text-xs"
                        >
                          {copiedKey === contentChannel ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === contentChannel ? 'Copied!' : 'Copy Text'}</span>
                        </button>
                      </div>

                      <textarea
                        rows={contentChannel === 'video' ? 7 : 8}
                        value={activeCopyValue}
                        onChange={(e) => updateGeneratedCopy(activeCopyField, e.target.value)}
                        className="w-full bg-transparent text-[#222222] text-xs leading-relaxed focus:outline-none resize-y font-sans"
                      />

                      {contentChannel === 'instagram' && generatedCampaign.hashtags?.length > 0 && (
                        <div className="pt-2 border-t border-[#EAE5DC] text-[#A98C63] font-mono text-[11px]">
                          {generatedCampaign.hashtags.join(' ')}
                        </div>
                      )}

                      {/* Connected Social Pages */}
                      {(() => {
                        const soc = state.currentOrg?.settings?.socialMedia || {};
                        const connected = SOCIAL_PLATFORMS.map((p) => ({
                          platform: p,
                          label: SOCIAL_PLATFORM_META[p].label,
                          href: getSafeSocialHref(p, soc[p]),
                        })).filter((item): item is { platform: typeof item.platform; label: string; href: string } =>
                          Boolean(item.href)
                        );

                        return (
                          <div className="pt-3 border-t border-[#EAE5DC] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-slate-500 font-semibold flex items-center gap-1">
                                <Share2 className="w-3.5 h-3.5 text-[#A98C63]" />
                                Post to Connected Pages:
                              </span>
                              {connected.length > 0 ? (
                                connected.map((item) => (
                                  <a
                                    key={item.platform}
                                    href={item.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="neu-button px-2.5 py-1 rounded-lg font-semibold text-[#A98C63] hover:text-[#222222] inline-flex items-center gap-1"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>Open {item.label}</span>
                                  </a>
                                ))
                              ) : (
                                <span className="text-slate-400">No social pages connected yet.</span>
                              )}
                            </div>
                            {connected.length === 0 && (
                              <button
                                type="button"
                                onClick={() => onNavigateTab('settings')}
                                className="text-[#A98C63] font-semibold hover:underline"
                              >
                                Configure in Settings →
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* TAB 2: AI Poster Studio (Real Image Generation) */}
                {activeTab === 'image' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Left: Visual Preview */}
                    <div className="lg:col-span-6 space-y-3">
                      <div className="relative rounded-2xl overflow-hidden neu-flat p-3 bg-[#FAF8F5] space-y-3">
                        <div
                          className={`relative w-full ${ASPECT_RATIO_CLASSES[aspectRatio]} rounded-xl overflow-hidden shadow-lg border border-[#EAE5DC] bg-[#EAE5DC]/40 flex items-center justify-center`}
                        >
                          {previewImageSrc ? (
                            <img
                              src={previewImageSrc}
                              alt={`${selectedProduct?.name} Marketing Poster`}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="text-center p-6 space-y-2 text-slate-500">
                              <ImageIcon className="w-10 h-10 text-[#C5A880] mx-auto" />
                              <p className="text-xs font-medium">
                                Click &ldquo;Generate AI Poster Image&rdquo; to create a custom visual.
                              </p>
                            </div>
                          )}

                          {showOverlay && previewImageSrc && (
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent flex flex-col justify-between p-5 text-white">
                              <div className="flex items-center justify-between gap-2">
                                <span className="bg-[#C5A880] text-black font-extrabold text-[10px] px-2.5 py-1 rounded-full uppercase tracking-wider shadow-md">
                                  {posterData?.styleBadge || 'FEATURED LAUNCH'}
                                </span>
                                <span className="text-[11px] font-mono text-white/95 bg-black/40 px-2 py-0.5 rounded-lg">
                                  {(selectedProduct?.priceMMK || 0).toLocaleString()} MMK
                                </span>
                              </div>

                              <div className="space-y-1.5">
                                <h4 className="text-xl font-extrabold tracking-tight drop-shadow-md leading-tight">
                                  {posterData?.headline || selectedProduct?.name}
                                </h4>
                                <p className="text-xs text-white/90 line-clamp-2 drop-shadow-sm">
                                  {posterData?.subtitle || selectedProduct?.description}
                                </p>
                                <div className="pt-2 flex items-center justify-between">
                                  <span className="bg-white text-black font-bold text-xs px-3 py-1 rounded-lg shadow-md">
                                    {posterData?.ctaText || 'Order via KPay / WavePay'}
                                  </span>
                                  <span className="text-[10px] text-white/85 font-mono">
                                    In Stock: {selectedProduct?.stockQuantity ?? 0}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                          <span className="font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {generatedPosterUrl ? `AI Generated (${aspectRatio})` : 'Product Photo Preview'}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setShowOverlay((v) => !v)}
                              className="text-slate-600 hover:text-[#222222] font-semibold inline-flex items-center gap-1"
                            >
                              {showOverlay ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              {showOverlay ? 'Hide Overlay' : 'Show Overlay'}
                            </button>
                            <button
                              type="button"
                              onClick={handleExportPosterPng}
                              className="text-[#A98C63] hover:underline font-semibold inline-flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Export PNG
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right: Generator Controls & Creative Brief */}
                    <div className="lg:col-span-6 space-y-4">
                      <div className="neu-flat p-5 rounded-2xl space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE5DC] pb-3">
                          <h4 className="font-bold text-[#222222] text-sm flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-[#A98C63]" />
                            <span>AI Poster Generator</span>
                          </h4>
                          <button
                            onClick={() => handleGeneratePosterBrief(generatedCampaign)}
                            disabled={isGeneratingPosterBrief}
                            className="neu-button px-2.5 py-1 rounded-lg text-xs font-semibold text-[#A98C63] flex items-center gap-1.5 hover:text-black disabled:opacity-60"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingPosterBrief ? 'animate-spin' : ''}`} />
                            <span>{isGeneratingPosterBrief ? 'Refreshing...' : 'Regenerate Brief'}</span>
                          </button>
                        </div>

                        {/* Aspect Ratio Picker */}
                        <div className="space-y-1.5 text-xs">
                          <span className="text-slate-500 font-semibold text-[11px] block">Aspect Ratio</span>
                          <div className="grid grid-cols-4 gap-2">
                            {(['1:1', '4:5', '9:16', '16:9'] as AspectRatioOption[]).map((ratio) => (
                              <button
                                key={ratio}
                                type="button"
                                onClick={() => setAspectRatio(ratio)}
                                className={`py-1.5 rounded-lg font-mono text-xs font-bold transition ${
                                  aspectRatio === ratio ? 'neu-gold text-white' : 'neu-button text-slate-600'
                                }`}
                              >
                                {ratio}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Editable Image Prompt + Generate Button */}
                        <div className="space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-semibold text-[11px]">Poster Image Prompt</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard('prompt', posterPromptInput)}
                              className="text-[#A98C63] hover:underline flex items-center gap-1 text-[11px] font-semibold"
                            >
                              {copiedKey === 'prompt' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              {copiedKey === 'prompt' ? 'Copied' : 'Copy Prompt'}
                            </button>
                          </div>
                          <textarea
                            rows={4}
                            value={posterPromptInput}
                            onChange={(e) => setPosterPromptInput(e.target.value)}
                            placeholder="Describe the studio background, lighting, and product staging..."
                            className="w-full neu-inset p-3 rounded-xl font-mono text-[11px] text-slate-800 leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                          />
                          <button
                            type="button"
                            onClick={handleGeneratePosterImage}
                            disabled={isGeneratingImage || !posterPromptInput.trim()}
                            className="w-full neu-gold text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                          >
                            <Sparkles className={`w-4 h-4 ${isGeneratingImage ? 'animate-spin' : ''}`} />
                            <span>
                              {isGeneratingImage ? 'Generating Poster Visual...' : 'Generate AI Poster Image'}
                            </span>
                          </button>
                        </div>

                        {/* Art Direction Details */}
                        <div className="space-y-3 pt-2 border-t border-[#EAE5DC] text-xs">
                          <div>
                            <span className="text-slate-500 font-semibold block text-[11px] mb-1">Headline</span>
                            <p className="font-bold text-[#222222] neu-inset p-2.5 rounded-xl">
                              {posterData?.headline || `Upgrade to ${selectedProduct?.name}`}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[11px] mb-1">Subtitle</span>
                            <p className="text-slate-700 neu-inset p-2.5 rounded-xl">
                              {posterData?.subtitle ||
                                `Special offer: ${(selectedProduct?.priceMMK || 0).toLocaleString()} MMK with fast delivery.`}
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[11px] mb-1">Color Palette</span>
                            <div className="flex flex-wrap items-center gap-2">
                              {(posterData?.colorPalette || ['#C5A880', '#222222', '#FAF8F5']).map((col: string, idx: number) => (
                                <div
                                  key={idx}
                                  className="flex items-center gap-1.5 neu-inset px-2.5 py-1 rounded-lg text-[11px] font-mono"
                                >
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-black/10"
                                    style={{ backgroundColor: col }}
                                  />
                                  <span>{col}</span>
                                </div>
                              ))}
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
        </>
      )}
    </div>
  );
};
