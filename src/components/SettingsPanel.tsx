import React, { useState, useEffect } from 'react';
import {
  Settings,
  Store,
  Palette,
  Users,
  Bot,
  MessageSquare,
  ShieldCheck,
  Copy,
  Check,
  ExternalLink,
  Send,
  RefreshCw,
  QrCode,
  AlertCircle,
  CheckCircle2,
  Share2,
  Smartphone,
  Radio,
  Unplug,
  Globe,
  Trash2,
  Loader2,
  ShieldAlert
} from 'lucide-react';
import { useAppStore } from '../services/store';
import {
  SocialPlatform,
  SocialMediaVerification,
  SOCIAL_PLATFORM_META,
  SOCIAL_PLATFORMS,
  normalizeSocialUrl,
  getSafeSocialHref,
  getDisplaySocialHandle,
} from '../utils/socialMedia';

// Brand Icons
const FacebookIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const InstagramIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
  </svg>
);

const TikTokIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298 0 .591.045.87.13V9.4a6.33 6.33 0 0 0-.87-.06A6.34 6.34 0 0 0 3 15.68a6.34 6.34 0 0 0 10.82 4.47 6.27 6.27 0 0 0 1.88-4.47V8.78a8.28 8.28 0 0 0 4.89 1.57V6.9a4.84 4.84 0 0 1-1-.21z" />
  </svg>
);

interface SettingsPanelProps {
  onNavigateTab?: (tab: any) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({ onNavigateTab }) => {
  const {
    state,
    switchOrganization,
    hydrateOrganizationSettings,
    saveSocialMedia,
    verifySocialMediaLinks,
  } = useAppStore();
  const [activeTab, setActiveTab] = useState<'channels' | 'profile' | 'ai'>('channels');

  const isMM = state.language === 'my';

  // Telegram Integration State
  const [telegramToken, setTelegramToken] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'connected' | 'error'>('idle');
  const [botData, setBotData] = useState<{
    username: string;
    name: string;
    link: string;
    webhookUrl: string;
  } | null>(null);
  const [statusDetails, setStatusDetails] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Social Media Links State (Facebook, Instagram, TikTok)
  const initialSocial = state.currentOrg.settings?.socialMedia || {};
  const [facebookUrl, setFacebookUrl] = useState(initialSocial.facebook || '');
  const [instagramUrl, setInstagramUrl] = useState(initialSocial.instagram || '');
  const [tiktokUrl, setTiktokUrl] = useState(initialSocial.tiktok || '');
  const [socialVerification, setSocialVerification] = useState<Partial<Record<SocialPlatform, SocialMediaVerification>>>(
    initialSocial.verification || {}
  );
  const [socialFieldErrors, setSocialFieldErrors] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [socialErrorMessage, setSocialErrorMessage] = useState<string | null>(null);
  const [socialSavedMessage, setSocialSavedMessage] = useState<string | null>(null);
  const [isSavingSocial, setIsSavingSocial] = useState(false);
  const [verifyingPlatform, setVerifyingPlatform] = useState<SocialPlatform | 'all' | null>(null);
  const [copiedAllSocial, setCopiedAllSocial] = useState(false);
  const [copiedSocialPlatform, setCopiedSocialPlatform] = useState<SocialPlatform | null>(null);

  // Hydrate server-persisted social settings when active organization changes
  useEffect(() => {
    setSocialFieldErrors({});
    setSocialErrorMessage(null);
    setSocialSavedMessage(null);
    let cancelled = false;
    hydrateOrganizationSettings(state.currentOrg.id).then((loaded) => {
      if (cancelled || !loaded) return;
      setFacebookUrl(loaded.facebook || '');
      setInstagramUrl(loaded.instagram || '');
      setTiktokUrl(loaded.tiktok || '');
      setSocialVerification(loaded.verification || {});
    });
    return () => {
      cancelled = true;
    };
  }, [state.currentOrg.id]);

  // Keep local form synchronized with store socialMedia updates
  useEffect(() => {
    const soc = state.currentOrg.settings?.socialMedia || {};
    setFacebookUrl(soc.facebook || '');
    setInstagramUrl(soc.instagram || '');
    setTiktokUrl(soc.tiktok || '');
    setSocialVerification(soc.verification || {});
  }, [state.currentOrg.settings?.socialMedia]);

  // Test Message State
  const [testChatId, setTestChatId] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testSuccessMessage, setTestSuccessMessage] = useState<string | null>(null);

  // Copy states
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPost, setCopiedPost] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  // Embed script
  const embedScript = `<script src="${typeof window !== 'undefined' ? window.location.origin : ''}/chat-widget.js" data-org="${state.currentOrg.id}"></script>`;

  // Check initial Telegram status
  useEffect(() => {
    checkTelegramStatus();
  }, [state.currentOrg.id]);

  const checkTelegramStatus = async () => {
    setIsCheckingStatus(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/telegram/status?orgId=${encodeURIComponent(state.currentOrg.id)}`);
      const data = await res.json();
      if (data.connected && data.bot) {
        setBotData(data.bot);
        setConnectionStatus('connected');
        setStatusDetails(
          isMM
            ? `AI အရောင်းလက်ထောက်သည် Telegram နှင့် အောင်မြင်စွာ ချိတ်ဆက်ထားပြီး အချိန်နှင့်တပြေးညီ အလိုအလျောက် ပြန်လည်ဖြေကြားပေးနေပါသည် (Real-time Live Listener 🟢)`
            : `AI Sales Agent is connected and actively replying to customer messages 24/7 (Real-time Live Listener 🟢)`
        );
      } else {
        setConnectionStatus('idle');
        setBotData(null);
      }
    } catch {
      setConnectionStatus('idle');
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleConnectTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!telegramToken.trim()) {
      setErrorMessage(isMM ? 'ကျေးဇူးပြု၍ Telegram Bot Token ကို ထည့်သွင်းပေးပါ' : 'Please provide a valid Telegram Bot Token');
      return;
    }

    setIsConnecting(true);
    setErrorMessage(null);
    setTestSuccessMessage(null);

    try {
      const res = await fetch('/api/telegram/set-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken: telegramToken.trim(),
          orgId: state.currentOrg.id,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.error) {
        setConnectionStatus('error');
        setErrorMessage(data.details || data.error || 'Failed to connect Telegram Bot. Please verify your token.');
      } else {
        setConnectionStatus('connected');
        setBotData({
          username: data.bot.username,
          name: data.bot.name,
          link: data.bot.link,
          webhookUrl: data.webhookUrl,
        });
        setStatusDetails(data.message || 'Telegram Bot connected successfully!');
      }
    } catch (err: any) {
      setConnectionStatus('error');
      setErrorMessage(err?.message || 'Network error connecting to Telegram.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    if (!confirm(isMM ? 'Telegram Bot ချိတ်ဆက်မှုကို ဖြုတ်ပယ်ရန် သေချာပါသလား?' : 'Are you sure you want to disconnect this Telegram Bot?')) {
      return;
    }

    try {
      await fetch('/api/telegram/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orgId: state.currentOrg.id }),
      });
      setBotData(null);
      setConnectionStatus('idle');
      setTelegramToken('');
      setStatusDetails(null);
    } catch (err) {
      console.error('Error disconnecting bot:', err);
    }
  };

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testChatId.trim()) return;

    setIsSendingTest(true);
    setTestSuccessMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/telegram/test-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: testChatId.trim(),
          orgId: state.currentOrg.id,
          text: `🔔 Mingalarbar! This is a live test ping from ${state.currentOrg.name} via AI Commerce OS. Your Telegram bot is working smoothly!`,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMessage(data.details || data.error || 'Could not send test message.');
      } else {
        setTestSuccessMessage(isMM ? 'စမ်းသပ်မက်ဆေ့ခ်ျ ပို့ဆောင်ပြီးပါပြီ! Telegram App တွင် စစ်ဆေးကြည့်ပါ။' : 'Test message delivered successfully! Check your Telegram chat.');
        setTestChatId('');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error sending test message.');
    } finally {
      setIsSendingTest(false);
    }
  };

  const copyToClipboard = (text: string, type: 'link' | 'post' | 'embed') => {
    navigator.clipboard.writeText(text);
    if (type === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else if (type === 'post') {
      setCopiedPost(true);
      setTimeout(() => setCopiedPost(false), 2000);
    } else {
      setCopiedEmbed(true);
      setTimeout(() => setCopiedEmbed(false), 2000);
    }
  };

  const getSocialInputValue = (platform: SocialPlatform) => {
    if (platform === 'facebook') return facebookUrl;
    if (platform === 'instagram') return instagramUrl;
    return tiktokUrl;
  };

  const setSocialInputValue = (platform: SocialPlatform, val: string) => {
    if (platform === 'facebook') setFacebookUrl(val);
    else if (platform === 'instagram') setInstagramUrl(val);
    else setTiktokUrl(val);
    if (socialFieldErrors[platform]) {
      setSocialFieldErrors((prev) => {
        const next = { ...prev };
        delete next[platform];
        return next;
      });
    }
    setSocialErrorMessage(null);
  };

  const handleSaveSocialMedia = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSocialErrorMessage(null);
    setSocialSavedMessage(null);

    const rawValues: Record<SocialPlatform, string> = {
      facebook: facebookUrl.trim(),
      instagram: instagramUrl.trim(),
      tiktok: tiktokUrl.trim(),
    };

    // Client-side validation & normalization preview before calling backend
    const clientErrors: Partial<Record<SocialPlatform, string>> = {};
    for (const p of SOCIAL_PLATFORMS) {
      const check = normalizeSocialUrl(p, rawValues[p]);
      if (!check.ok) {
        clientErrors[p] = check.error || `Invalid ${SOCIAL_PLATFORM_META[p].label} link`;
      }
    }

    if (Object.keys(clientErrors).length > 0) {
      setSocialFieldErrors(clientErrors);
      setSocialErrorMessage(
        isMM
          ? 'ကျေးဇူးပြု၍ မှန်ကန်သော ဆိုရှယ်မီဒီယာ Link သို့မဟုတ် @username များကို စစ်ဆေးပြင်ဆင်ပေးပါ။'
          : 'Please fix the invalid social media link(s) highlighted below.'
      );
      return;
    }

    setSocialFieldErrors({});
    setIsSavingSocial(true);
    try {
      const result = await saveSocialMedia(rawValues);
      if (!result.ok) {
        if (result.fieldErrors) setSocialFieldErrors(result.fieldErrors);
        setSocialErrorMessage(
          result.error ||
            (isMM ? 'ဆိုရှယ်မီဒီယာ လင့်ခ်များ သိမ်းဆည်း၍ မရပါ။' : 'Could not save social media links.')
        );
        return;
      }

      if (result.settings) {
        setFacebookUrl(result.settings.facebook || '');
        setInstagramUrl(result.settings.instagram || '');
        setTiktokUrl(result.settings.tiktok || '');
        setSocialVerification(result.settings.verification || {});
      }

      setSocialSavedMessage(
        isMM
          ? 'ဆိုရှယ်မီဒီယာ အကောင့်လင့်ခ်များကို စနစ်ထဲတွင် အောင်မြင်စွာ သိမ်းဆည်းပြီးပါပြီ!'
          : 'Social media links validated & saved to your store!'
      );
      setTimeout(() => setSocialSavedMessage(null), 4000);
    } finally {
      setIsSavingSocial(false);
    }
  };

  const handleVerifyPlatform = async (platform: SocialPlatform) => {
    const rawVal = getSocialInputValue(platform).trim();
    if (!rawVal) return;

    setSocialErrorMessage(null);
    setSocialSavedMessage(null);
    setVerifyingPlatform(platform);
    try {
      const res = await verifySocialMediaLinks(platform, rawVal);
      if (!res.ok) {
        setSocialErrorMessage(res.error || 'Verification failed.');
        return;
      }
      const platformRes = res.results?.[platform];
      if (platformRes?.verification.status === 'invalid') {
        setSocialFieldErrors((prev) => ({
          ...prev,
          [platform]: platformRes.verification.message || `Invalid ${SOCIAL_PLATFORM_META[platform].label} link`,
        }));
      } else {
        setSocialFieldErrors((prev) => {
          const next = { ...prev };
          delete next[platform];
          return next;
        });
        if (platformRes?.url) {
          setSocialInputValue(platform, platformRes.url);
        }
      }
      if (res.settings?.verification) {
        setSocialVerification(res.settings.verification);
      }
      const statusLabel =
        platformRes?.verification.status === 'verified'
          ? isMM ? 'လင့်ခ် အလုပ်လုပ်နေပါသည် (Verified Live)' : 'Verified Live'
          : platformRes?.verification.status === 'format_valid'
          ? isMM ? 'ပုံစံမှန်ကန်ပါသည် (Format Valid)' : 'Format Valid'
          : platformRes?.verification.status === 'unreachable'
          ? isMM ? 'လင့်ခ်ကို ဆက်သွယ်၍ မရပါ' : 'Unreachable'
          : isMM ? 'လင့်ခ်မမှန်ကန်ပါ' : 'Invalid Link';

      setSocialSavedMessage(`${SOCIAL_PLATFORM_META[platform].label}: ${statusLabel}`);
      setTimeout(() => setSocialSavedMessage(null), 4000);
    } finally {
      setVerifyingPlatform(null);
    }
  };

  const handleVerifyAllSocial = async () => {
    setSocialErrorMessage(null);
    setSocialSavedMessage(null);
    const payload: Record<SocialPlatform, string> = {
      facebook: facebookUrl.trim(),
      instagram: instagramUrl.trim(),
      tiktok: tiktokUrl.trim(),
    };
    if (!payload.facebook && !payload.instagram && !payload.tiktok) return;

    setVerifyingPlatform('all');
    try {
      const res = await verifySocialMediaLinks(undefined, undefined, payload);
      if (!res.ok) {
        setSocialErrorMessage(res.error || 'Verification failed.');
        return;
      }
      const nextErrors: Partial<Record<SocialPlatform, string>> = {};
      for (const p of SOCIAL_PLATFORMS) {
        const item = res.results?.[p];
        if (!item) continue;
        if (item.verification.status === 'invalid') {
          nextErrors[p] = item.verification.message || `Invalid ${SOCIAL_PLATFORM_META[p].label} link`;
        } else if (item.url) {
          setSocialInputValue(p, item.url);
        }
      }
      setSocialFieldErrors(nextErrors);
      if (res.settings) {
        setSocialVerification(res.settings.verification || {});
      }
      setSocialSavedMessage(
        Object.keys(nextErrors).length > 0
          ? isMM
            ? 'စစ်ဆေးပြီးပါပြီ — အချို့လင့်ခ်များ ပြင်ဆင်ရန် လိုအပ်ပါသည်။'
            : 'Check complete — please review highlighted links.'
          : isMM
          ? 'ဆိုရှယ်မီဒီယာ လင့်ခ်အားလုံးကို စစ်ဆေးသိမ်းဆည်းပြီးပါပြီ!'
          : 'All social media links checked & saved!'
      );
      setTimeout(() => setSocialSavedMessage(null), 4000);
    } finally {
      setVerifyingPlatform(null);
    }
  };

  const handleClearSocialPlatform = async (platform: SocialPlatform) => {
    setSocialInputValue(platform, '');
    setSocialFieldErrors((prev) => {
      const next = { ...prev };
      delete next[platform];
      return next;
    });
    setIsSavingSocial(true);
    try {
      const res = await saveSocialMedia({ [platform]: '' });
      if (!res.ok) {
        setSocialErrorMessage(res.error || 'Could not remove link.');
        return;
      }
      if (res.settings) {
        setSocialVerification(res.settings.verification || {});
      }
      setSocialSavedMessage(
        isMM
          ? `${SOCIAL_PLATFORM_META[platform].label} လင့်ခ်ကို ဖယ်ရှားပြီးပါပြီ`
          : `${SOCIAL_PLATFORM_META[platform].label} link removed.`
      );
      setTimeout(() => setSocialSavedMessage(null), 3000);
    } finally {
      setIsSavingSocial(false);
    }
  };

  const handleCopySingleSocial = (platform: SocialPlatform) => {
    const safeUrl = getSafeSocialHref(platform, getSocialInputValue(platform));
    if (!safeUrl) return;
    navigator.clipboard.writeText(safeUrl);
    setCopiedSocialPlatform(platform);
    setTimeout(() => setCopiedSocialPlatform(null), 2000);
  };

  const handleCopyAllSocial = () => {
    const fbSafe = getSafeSocialHref('facebook', facebookUrl);
    const igSafe = getSafeSocialHref('instagram', instagramUrl);
    const ttSafe = getSafeSocialHref('tiktok', tiktokUrl);
    const lines = [
      fbSafe ? `• Facebook: ${fbSafe}` : null,
      igSafe ? `• Instagram: ${igSafe}` : null,
      ttSafe ? `• TikTok: ${ttSafe}` : null,
      botData?.link ? `• Telegram Shop: ${botData.link}` : null,
    ].filter(Boolean);

    if (lines.length === 0) return;
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedAllSocial(true);
    setTimeout(() => setCopiedAllSocial(false), 2000);
  };

  const safeFbHref = getSafeSocialHref('facebook', facebookUrl);
  const safeIgHref = getSafeSocialHref('instagram', instagramUrl);
  const safeTtHref = getSafeSocialHref('tiktok', tiktokUrl);

  const socialChannelsText = [
    safeFbHref ? `📘 Facebook: ${safeFbHref}` : null,
    safeIgHref ? `📸 Instagram: ${safeIgHref}` : null,
    safeTtHref ? `🎵 TikTok: ${safeTtHref}` : null,
  ].filter(Boolean).join('\n');

  const socialPostCopy = botData
    ? (isMM
        ? `🔥 မင်္ဂလာပါ! ကျွန်ုပ်တို့ ${state.currentOrg.name} ၏ ကုန်ပစ္စည်းများနှင့် ဈေးနှုန်းများကို Telegram တွင် ၂၄ နာရီပတ်လုံး အလိုအလျောက် စုံစမ်းမေးမြန်း မှာယူနိုင်ပါပြီခင်ဗျာ။\n\n💬 AI အရောင်းလက်ထောက်နှင့် တိုက်ရိုက် စကားပြောရန်:\n👉 ${botData.link}\n\nပစ္စည်းမှာယူရန် မက်ဆေ့ခ်ျ ပို့လိုက်ရုံပါပဲ!${
            socialChannelsText ? `\n\n🌐 ကျွန်ုပ်တို့၏ Official Channels များ:\n${socialChannelsText}` : ''
          }`
        : `🔥 Official Telegram Shop for ${state.currentOrg.name}!\n\nYou can now browse products, check live stock, and place orders 24/7 directly on Telegram.\n\n💬 Chat with our AI Sales Bot now:\n👉 ${botData.link}\n\nFast delivery & multiple payment options accepted!${
            socialChannelsText ? `\n\n🌐 Follow Our Official Channels:\n${socialChannelsText}` : ''
          }`)
    : '';

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-[#222222] tracking-tight">
          {isMM ? 'ချန်နယ်များနှင့် စနစ်ပြင်ဆင်ချက်များ' : 'Channels & System Settings'}
        </h2>
        <p className="text-xs text-slate-500">
          {isMM
            ? 'Telegram Bot ချိတ်ဆက်မှု၊ ဝဘ်ဆိုက် Chat Widget နှင့် AI Agent စည်းမျဉ်းများကို စီမံခန့်ခွဲပါ'
            : 'Configure Telegram Bot integration, website chat embed, and business profile.'}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#EAE5DC] text-xs font-bold gap-4">
        <button
          onClick={() => setActiveTab('channels')}
          className={`pb-2.5 flex items-center gap-2 transition ${
            activeTab === 'channels'
              ? 'border-b-2 border-[#C5A880] text-[#A98C63]'
              : 'text-slate-500 hover:text-[#222222]'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>{isMM ? 'Telegram & ချန်နယ် ချိတ်ဆက်မှု' : 'Telegram & Channel Hub'}</span>
        </button>
        <button
          onClick={() => setActiveTab('profile')}
          className={`pb-2.5 flex items-center gap-2 transition ${
            activeTab === 'profile'
              ? 'border-b-2 border-[#C5A880] text-[#A98C63]'
              : 'text-slate-500 hover:text-[#222222]'
          }`}
        >
          <Store className="w-3.5 h-3.5" />
          <span>{isMM ? 'လုပ်ငန်းအချက်အလက်' : 'Business Profile'}</span>
        </button>
        <button
          onClick={() => setActiveTab('ai')}
          className={`pb-2.5 flex items-center gap-2 transition ${
            activeTab === 'ai'
              ? 'border-b-2 border-[#C5A880] text-[#A98C63]'
              : 'text-slate-500 hover:text-[#222222]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{isMM ? 'AI Guardrails & စည်းမျဉ်းများ' : 'AI Guardrails'}</span>
        </button>
      </div>

      {/* TAB 1: TELEGRAM & CHANNELS INTEGRATION */}
      {activeTab === 'channels' && (
        <div className="space-y-6">
          {/* Status Header Banner */}
          <div className="neu-flat rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[#EAE5DC]">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                  connectionStatus === 'connected' ? 'bg-sky-500/10 text-sky-600' : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-[#222222]">
                    {isMM ? 'Telegram AI အရောင်း Chatbot' : 'Telegram Live AI Sales Bot'}
                  </h3>
                  {connectionStatus === 'connected' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                      Live & Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                      Not Connected
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {connectionStatus === 'connected' && botData
                    ? `${botData.name} (@${botData.username}) • 24/7 AI Customer Order Pipeline`
                    : isMM
                    ? 'ဆိုင်ပိုင်ရှင်၏ Telegram Bot ကို ချိတ်ဆက်ပြီး Customer မက်ဆေ့ခ်ျများကို AI ဖြင့် အလိုအလျောက် ဖြေကြားပါ'
                    : 'Connect your Telegram Bot to automatically answer inquiries, check stock, and take orders.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={checkTelegramStatus}
                disabled={isCheckingStatus}
                className="neu-button px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 hover:text-[#222222]"
                title="Refresh Status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                <span>{isMM ? 'အခြေအနေစစ်မည်' : 'Check Status'}</span>
              </button>

              {connectionStatus === 'connected' && (
                <button
                  onClick={handleDisconnectTelegram}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 border border-red-200 flex items-center gap-1.5 transition"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  <span>{isMM ? 'ချိတ်ဆက်မှုဖြုတ်မည်' : 'Disconnect'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Feedback messages */}
          {errorMessage && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">{isMM ? 'အမှားအယွင်း ဖြစ်ပေါ်ပါသည်' : 'Connection Error'}</p>
                <p className="mt-0.5 leading-relaxed">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* If Connected: Show Customer Chatbot Sharing Hub */}
          {connectionStatus === 'connected' && botData && (
            <div className="neu-flat rounded-2xl p-6 border border-emerald-200 bg-gradient-to-br from-emerald-50/40 to-transparent space-y-6">
              <div className="flex items-center justify-between border-b border-emerald-100 pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <h4 className="font-bold text-sm text-[#222222]">
                    {isMM ? 'Customer များထံ မျှဝေရန် Bot Link & QR Code' : 'Customer Chatbot Hub (Share with Customers)'}
                  </h4>
                </div>
                <span className="text-[11px] font-mono text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full font-semibold">
                  @{botData.username}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Bot Link & Quick Copy */}
                <div className="lg:col-span-8 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#222222] mb-1.5">
                      {isMM ? 'Customer များ စကားပြောရန် တိုက်ရိုက် Bot Link:' : 'Customer Direct Bot Link:'}
                    </label>
                    <div className="neu-inset p-3 rounded-xl flex items-center justify-between gap-3 text-xs">
                      <span className="font-mono text-sky-700 font-bold truncate select-all">{botData.link}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => copyToClipboard(botData.link, 'link')}
                          className="neu-button px-3 py-1.5 rounded-lg text-xs font-semibold text-[#A98C63] flex items-center gap-1.5"
                        >
                          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedLink ? (isMM ? 'ကူးပြီး' : 'Copied!') : (isMM ? 'Link ကူးမည်' : 'Copy Link')}</span>
                        </button>
                        <a
                          href={botData.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="neu-gold text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isMM ? 'ဖွင့်ကြည့်မည်' : 'Open Bot'}</span>
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Ready-to-Post Telegram Channel Copy */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-[#222222]">
                        {isMM ? 'Telegram Channel / Facebook Page တွင် ကြော်ငြာတင်ရန် စာသား:' : 'Ready-to-Post Channel & Social Media Announcement:'}
                      </label>
                      <button
                        onClick={() => copyToClipboard(socialPostCopy, 'post')}
                        className="text-xs text-[#A98C63] font-semibold hover:underline flex items-center gap-1"
                      >
                        {copiedPost ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedPost ? (isMM ? 'ကူးပြီးပါပြီ' : 'Copied!') : (isMM ? 'စာသား ကူးယူမည်' : 'Copy Post Text')}</span>
                      </button>
                    </div>
                    <div className="neu-inset p-3.5 rounded-xl text-xs text-[#222222] whitespace-pre-wrap leading-relaxed font-sans">
                      {socialPostCopy}
                    </div>
                  </div>

                  {/* Test Send Ping */}
                  <div className="pt-2 border-t border-emerald-100">
                    <label className="block text-xs font-bold text-[#222222] mb-1.5">
                      {isMM ? 'Telegram သို့ Test Ping ပို့ပြီး စမ်းသပ်မည်:' : 'Send Test Ping to Verify Live Delivery:'}
                    </label>
                    <form onSubmit={handleSendTestMessage} className="flex gap-2">
                      <input
                        type="text"
                        placeholder={isMM ? 'Telegram Chat ID (ဥပမာ - 12345678)' : 'Telegram Chat ID (e.g. 12345678)'}
                        value={testChatId}
                        onChange={(e) => setTestChatId(e.target.value)}
                        className="flex-1 neu-inset p-2.5 rounded-xl text-xs bg-transparent focus:outline-none focus:ring-1 focus:ring-[#C5A880]"
                      />
                      <button
                        type="submit"
                        disabled={isSendingTest || !testChatId}
                        className="neu-button px-4 py-2.5 rounded-xl text-xs font-bold text-[#222222] flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isSendingTest ? (isMM ? 'ပို့နေသည်...' : 'Sending...') : (isMM ? 'Test ပို့မည်' : 'Send Ping')}</span>
                      </button>
                    </form>
                    {testSuccessMessage && (
                      <p className="text-xs text-emerald-700 font-semibold mt-1.5 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>{testSuccessMessage}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: QR Code Visual Card */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 bg-white/70 rounded-2xl border border-emerald-200 text-center space-y-2">
                  <div className="p-2 bg-white rounded-xl shadow-xs border border-slate-200">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(botData.link)}`}
                      alt="Telegram Bot QR Code"
                      className="w-36 h-36"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#222222]">@{botData.username}</p>
                    <p className="text-[10px] text-slate-500">Scan QR Code to Chat on Telegram</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3-Step Setup Guide / Wizard */}
          <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-6 text-xs">
            <div className="border-b border-[#EAE5DC] pb-3">
              <h3 className="font-bold text-sm text-[#222222]">
                {isMM ? 'Telegram Bot ချိတ်ဆက်မှု အဆင့်ဆင့် လမ်းညွှန်' : '3-Step Telegram Bot Connection Guide'}
              </h3>
              <p className="text-xs text-slate-500">
                {isMM
                  ? 'အွန်လိုင်းဆိုင်ပိုင်ရှင်အနေဖြင့် မိနစ်ပိုင်းအတွင်း မိမိ၏ Bot ကို အောက်ပါအတိုင်း ချိတ်ဆက်နိုင်ပါသည်'
                  : 'Follow these 3 easy steps to connect your Telegram store bot in less than 2 minutes.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Step 1 */}
              <div className="p-4 neu-inset rounded-xl space-y-2.5">
                <div className="w-6 h-6 rounded-full bg-[#C5A880] text-white flex items-center justify-center font-bold text-xs">
                  1
                </div>
                <h4 className="font-bold text-xs text-[#222222]">
                  {isMM ? '၁။ @BotFather တွင် Bot အသစ်ဖွင့်ပါ' : '1. Create Bot via @BotFather'}
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {isMM
                    ? 'Telegram App ထဲတွင် @BotFather ကို ရှာဖွေပြီး /newbot ဟု ပို့ကာ ဆိုင်အမည်နှင့် Bot username သတ်မှတ်ပါ။'
                    : 'Search @BotFather in Telegram, send /newbot, and choose your bot display name and username.'}
                </p>
                <a
                  href="https://t.me/BotFather"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#A98C63] font-bold text-[11px] hover:underline"
                >
                  <span>{isMM ? '@BotFather ဖွင့်မည်' : 'Open @BotFather'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Step 2 */}
              <div className="p-4 neu-inset rounded-xl space-y-2.5">
                <div className="w-6 h-6 rounded-full bg-[#C5A880] text-white flex items-center justify-center font-bold text-xs">
                  2
                </div>
                <h4 className="font-bold text-xs text-[#222222]">
                  {isMM ? '၂။ ရရှိလာသော Token ကို ထည့်ပါ' : '2. Copy HTTP API Token'}
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {isMM
                    ? '@BotFather မှ ပေးပို့သော HTTP API Token (ဥပမာ 7123456789:AAH...) ကို ကူးယူပြီး အောက်ပါ input တွင် ထည့်ပါ။'
                    : 'Copy the HTTP API token sent by @BotFather and paste it into the Connect box below.'}
                </p>
                <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded block truncate">
                  e.g. 7123456789:AAHxxxx...
                </span>
              </div>

              {/* Step 3 */}
              <div className="p-4 neu-inset rounded-xl space-y-2.5">
                <div className="w-6 h-6 rounded-full bg-[#C5A880] text-white flex items-center justify-center font-bold text-xs">
                  3
                </div>
                <h4 className="font-bold text-xs text-[#222222]">
                  {isMM ? '၃။ Customer များထံ မျှဝေပါ' : '3. Share with Customers'}
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {isMM
                    ? 'ချိတ်ဆက်ပြီးသည်နှင့် ရရှိလာသော t.me/BotName link ကို Telegram Channel သို့မဟုတ် Facebook Post တွင် ထည့်သွင်းပါ။'
                    : 'Post your t.me/Bot link on your Telegram channel or Facebook bio. AI takes orders 24/7!'}
                </p>
                {onNavigateTab && (
                  <button
                    onClick={() => onNavigateTab('simulator')}
                    className="inline-flex items-center gap-1 text-[#A98C63] font-bold text-[11px] hover:underline"
                  >
                    <span>{isMM ? 'Simulator တွင် စမ်းသပ်မည်' : 'Test in Simulator'}</span>
                    <Smartphone className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Token Input & Connect Action Form */}
            <form onSubmit={handleConnectTelegram} className="pt-4 border-t border-[#EAE5DC] space-y-3">
              <label className="block text-xs font-bold text-[#222222]">
                {isMM ? 'Telegram Bot Credential Token ထည့်သွင်းပါ:' : 'Enter Telegram Bot Credential Token:'}
              </label>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex-1 neu-inset rounded-xl p-3 flex items-center">
                  <input
                    type="password"
                    placeholder="e.g. 7123456789:AAEb1x839_YourTelegramBotTokenHere"
                    value={telegramToken}
                    onChange={(e) => setTelegramToken(e.target.value)}
                    className="w-full bg-transparent font-mono text-xs text-[#222222] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isConnecting || !telegramToken}
                  className="neu-gold text-white font-bold px-6 py-3 rounded-xl shadow-md transition-all text-xs flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 shrink-0"
                >
                  <Bot className="w-4 h-4 text-white" />
                  <span>
                    {isConnecting
                      ? isMM ? 'ချိတ်ဆက်နေပါသည်...' : 'Connecting...'
                      : isMM ? 'Telegram Bot ကို ယခုချိတ်ဆက်မည်' : 'Connect Live Telegram Bot'}
                  </span>
                </button>
              </div>

              <p className="text-[11px] text-slate-500">
                {isMM
                  ? 'ချိတ်ဆက်လိုက်သည်နှင့် AI Commerce OS က Telegram တရားဝင် Webhook ကို အလိုအလျောက် မှတ်ပုံတင်ပေးပါမည်။'
                  : 'AI Commerce OS automatically configures Telegram Webhook to listen and reply to customer inquiries.'}
              </p>
            </form>
          </div>

          {/* Website Chat Widget Section */}
          <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-4 text-xs">
            <div>
              <h4 className="font-bold text-xs text-[#222222]">
                {isMM ? 'ဝဘ်ဆိုက်တွင် ထည့်သွင်းရန် Chat Widget Code' : 'Website Chat Widget Embed Code'}
              </h4>
              <p className="text-[11px] text-slate-500">
                {isMM
                  ? 'မိမိ၏ eCommerce Website တွင် တိုက်ရိုက် Floating Chatbot ထည့်သွင်းရန် အောက်ပါ script code ကို ကူးယူပါ'
                  : 'Embed the AI customer chat widget into any custom storefront or landing page.'}
              </p>
            </div>

            <div className="p-3 neu-inset text-[#222222] font-mono rounded-xl flex items-center justify-between text-xs">
              <span className="truncate select-all">{embedScript}</span>
              <button
                onClick={() => copyToClipboard(embedScript, 'embed')}
                className="text-[#A98C63] hover:text-black ml-2 shrink-0 flex items-center gap-1 font-semibold"
              >
                {copiedEmbed ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedEmbed ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Business Owner Social Media Channels (Facebook, Instagram, TikTok) */}
          <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-5 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAE5DC] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#1877F2] via-[#E1306C] to-[#000000] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#222222]">
                    {isMM ? 'ဆိုင်ပိုင်ရှင်၏ ဆိုရှယ်မီဒီယာ ချိတ်ဆက်မှုများ' : 'Business Owner Social Media Pages'}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {isMM
                      ? 'Facebook Page၊ Instagram နှင့် TikTok Link သို့မဟုတ် @username ထည့်သွင်းပြီး AI နှင့် အလိုအလျောက် ချိတ်ဆက်ပါ'
                      : 'Add your official Facebook Page, Instagram, or TikTok link (or @username). Verified & saved to your store.'}
                  </p>
                </div>
              </div>

              {/* Status Indicator Summary */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {SOCIAL_PLATFORMS.map((platform) => {
                  const safeHref = getSafeSocialHref(platform, getSocialInputValue(platform));
                  const ver = socialVerification[platform];
                  const activeClass =
                    platform === 'facebook'
                      ? 'bg-blue-100 text-blue-800'
                      : platform === 'instagram'
                      ? 'bg-pink-100 text-pink-800'
                      : 'bg-slate-900 text-slate-100';
                  const dotClass = !safeHref
                    ? 'bg-slate-300'
                    : ver?.status === 'verified'
                    ? 'bg-emerald-500'
                    : ver?.status === 'unreachable' || ver?.status === 'invalid'
                    ? 'bg-red-500'
                    : platform === 'facebook'
                    ? 'bg-[#1877F2]'
                    : platform === 'instagram'
                    ? 'bg-[#E1306C]'
                    : 'bg-emerald-400';

                  return (
                    <span
                      key={platform}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors ${
                        safeHref ? activeClass : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                      {SOCIAL_PLATFORM_META[platform].label}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Social Links Form */}
            <form onSubmit={handleSaveSocialMedia} className="space-y-3.5">
              {SOCIAL_PLATFORMS.map((platform) => {
                const value = getSocialInputValue(platform);
                const meta = SOCIAL_PLATFORM_META[platform];
                const normalized = normalizeSocialUrl(platform, value);
                const safeHref = normalized.ok && normalized.url ? normalized.url : null;
                const handle = value.trim() && normalized.ok ? getDisplaySocialHandle(platform, normalized.url) : '';
                const fieldError = socialFieldErrors[platform];
                const ver = socialVerification[platform];
                const isVerifying = verifyingPlatform === platform || verifyingPlatform === 'all';

                const renderStatusBadge = () => {
                  if (fieldError) {
                    return (
                      <span className="text-[10px] font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3 text-red-600" />
                        <span>{isMM ? 'လင့်ခ်မမှန်ကန်ပါ' : 'Invalid Link'}</span>
                      </span>
                    );
                  }
                  if (!value.trim()) {
                    return (
                      <span className="text-[10px] text-slate-400 font-medium">
                        {isMM ? 'မထည့်သွင်းရသေးပါ' : 'Not set'}
                      </span>
                    );
                  }
                  if (ver?.status === 'verified') {
                    return (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>{isMM ? 'Verified Live' : 'Verified Live'}</span>
                      </span>
                    );
                  }
                  if (ver?.status === 'unreachable') {
                    return (
                      <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 text-amber-700" />
                        <span>{isMM ? 'Unreachable' : 'Unreachable'}</span>
                      </span>
                    );
                  }
                  if (ver?.status === 'format_valid' || normalized.ok) {
                    return (
                      <span className="text-[10px] font-semibold text-sky-700 bg-sky-100/80 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <Check className="w-3 h-3 text-sky-600" />
                        <span>{isMM ? 'Format Valid' : 'Format Valid'}</span>
                      </span>
                    );
                  }
                  return null;
                };

                const iconBg =
                  platform === 'facebook'
                    ? 'bg-[#1877F2]'
                    : platform === 'instagram'
                    ? 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600'
                    : 'bg-black';

                return (
                  <div
                    key={platform}
                    className={`p-3.5 neu-inset rounded-xl space-y-2 border transition ${
                      fieldError ? 'border-red-300 bg-red-50/40' : 'border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-lg ${iconBg} text-white flex items-center justify-center shrink-0 shadow-xs`}>
                          {platform === 'facebook' && <FacebookIcon className="w-3.5 h-3.5" />}
                          {platform === 'instagram' && <InstagramIcon className="w-3.5 h-3.5" />}
                          {platform === 'tiktok' && <TikTokIcon className="w-3.5 h-3.5" />}
                        </div>
                        <label className="font-bold text-xs text-[#222222]">
                          {platform === 'facebook'
                            ? 'Facebook Page Link'
                            : platform === 'instagram'
                            ? 'Instagram Profile Link'
                            : 'TikTok Account Link'}
                        </label>
                        {handle && (
                          <span className="text-[10px] font-mono text-[#A98C63] bg-white/70 px-1.5 py-0.5 rounded">
                            {handle}
                          </span>
                        )}
                      </div>
                      {renderStatusBadge()}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        type="text"
                        placeholder={meta.placeholder}
                        value={value}
                        onChange={(e) => setSocialInputValue(platform, e.target.value)}
                        className="flex-1 bg-transparent font-sans text-xs text-[#222222] focus:outline-none placeholder:text-slate-400"
                      />

                      {value.trim() && (
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleVerifyPlatform(platform)}
                            disabled={isVerifying || isSavingSocial}
                            className="text-[11px] text-slate-700 hover:text-[#222222] flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 font-semibold transition disabled:opacity-50"
                            title={isMM ? 'လင့်ခ်အလုပ်လုပ်မှု စစ်ဆေးမည်' : 'Verify Link'}
                          >
                            {isVerifying ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Globe className="w-3 h-3 text-[#A98C63]" />
                            )}
                            <span>{isMM ? 'စစ်ဆေး' : 'Verify'}</span>
                          </button>

                          {safeHref && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCopySingleSocial(platform)}
                                className="text-[11px] text-slate-700 hover:text-[#222222] flex items-center gap-1 px-2 py-1 rounded-lg bg-white/80 font-semibold transition"
                                title={isMM ? 'Link ကူးယူမည်' : 'Copy Link'}
                              >
                                {copiedSocialPlatform === platform ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>

                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] text-[#A98C63] hover:text-[#222222] flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 font-semibold transition"
                                title={`${meta.label} ဖွင့်ကြည့်မည်`}
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>{isMM ? 'ဖွင့်မည်' : 'Open'}</span>
                              </a>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleClearSocialPlatform(platform)}
                            disabled={isSavingSocial || isVerifying}
                            className="text-[11px] text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded-lg transition disabled:opacity-50"
                            title={isMM ? 'လင့်ခ်ဖယ်ရှားမည်' : 'Remove Link'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Inline validation error or normalized preview */}
                    {fieldError ? (
                      <p className="text-[11px] text-red-600 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldError}</span>
                      </p>
                    ) : value.trim() && safeHref && safeHref !== value.trim() ? (
                      <p className="text-[10px] text-slate-500 font-mono truncate">
                        {isMM ? 'ပုံစံပြောင်းလဲပြီး: ' : 'Normalized URL: '}
                        <span className="text-[#A98C63] font-semibold">{safeHref}</span>
                      </p>
                    ) : ver?.message && value.trim() ? (
                      <p className="text-[10px] text-slate-500">{ver.message}</p>
                    ) : null}
                  </div>
                );
              })}

              {/* Error banner */}
              {socialErrorMessage && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                  <span>{socialErrorMessage}</span>
                </div>
              )}

              {/* Action Buttons & Success Toast */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="submit"
                    disabled={isSavingSocial || verifyingPlatform !== null}
                    className="neu-gold text-white font-bold px-5 py-2.5 rounded-xl shadow-md transition-all text-xs flex items-center justify-center gap-2 active:scale-95 disabled:opacity-60"
                  >
                    {isSavingSocial ? (
                      <Loader2 className="w-4 h-4 text-white animate-spin" />
                    ) : (
                      <Check className="w-4 h-4 text-white" />
                    )}
                    <span>
                      {isSavingSocial
                        ? isMM ? 'သိမ်းဆည်းနေသည်...' : 'Saving...'
                        : isMM ? 'ဆိုရှယ်မီဒီယာ လင့်ခ်များ သိမ်းဆည်းမည်' : 'Save Social Media Links'}
                    </span>
                  </button>

                  {(facebookUrl.trim() || instagramUrl.trim() || tiktokUrl.trim()) && (
                    <>
                      <button
                        type="button"
                        onClick={handleVerifyAllSocial}
                        disabled={verifyingPlatform !== null || isSavingSocial}
                        className="neu-button px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#222222] flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {verifyingPlatform === 'all' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A98C63]" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 text-[#A98C63]" />
                        )}
                        <span>{isMM ? 'အားလုံး စစ်ဆေးမည်' : 'Verify All'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyAllSocial}
                        className="neu-button px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#222222] flex items-center gap-1.5"
                        title={isMM ? 'လင့်ခ်အားလုံး ကူးယူမည်' : 'Copy All Links'}
                      >
                        {copiedAllSocial ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedAllSocial ? (isMM ? 'ကူးပြီးပါပြီ' : 'Copied!') : (isMM ? 'လင့်ခ်များ ကူးမည်' : 'Copy All Links')}</span>
                      </button>
                    </>
                  )}
                </div>

                {socialSavedMessage && (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-800 font-semibold bg-emerald-100/80 px-3 py-1.5 rounded-lg border border-emerald-300 shadow-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{socialSavedMessage}</span>
                  </div>
                )}
              </div>

              {/* Helpful Hint & Updated Timestamp */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                <p>
                  {isMM
                    ? '💡 အကြံပြုချက်: သိမ်းဆည်းထားသော လင့်ခ်များကို AI Sales Agent၊ Telegram Bot၊ Campaign Autopilot၊ Content Calendar နှင့် Live Chat Widget တို့တွင် အလိုအလျောက် အသုံးပြုပေးပါသည်။'
                    : '💡 Connected social pages are automatically synced to your AI Sales Agent, Telegram Bot, Campaign Autopilot, Content Calendar, and Live Chat Widget.'}
                </p>
                {state.currentOrg.settings?.socialMedia?.updatedAt && (
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {isMM ? 'နောက်ဆုံးပြင်ဆင်မှု: ' : 'Updated: '}
                    {new Date(state.currentOrg.settings.socialMedia.updatedAt).toLocaleString()}
                  </span>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: BUSINESS PROFILE */}
      {activeTab === 'profile' && (
        <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-4 max-w-xl text-xs">
          <div>
            <label className="block text-[#222222] font-semibold mb-1">
              {isMM ? 'ဆိုင်/လုပ်ငန်း အမည်' : 'Organization Name'}
            </label>
            <div className="neu-inset rounded-lg p-2.5">
              <input
                type="text"
                value={state.currentOrg.name}
                onChange={(e) => switchOrganization({ ...state.currentOrg, name: e.target.value })}
                className="w-full bg-transparent text-[#222222] font-bold focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                {isMM ? 'နိုင်ငံ' : 'Country'}
              </label>
              <div className="neu-inset rounded-lg p-2.5">
                <input
                  type="text"
                  value={state.currentOrg.country}
                  className="w-full bg-transparent text-slate-700 font-medium focus:outline-none"
                  readOnly
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                {isMM ? 'ငွေကြေး' : 'Currency'}
              </label>
              <div className="neu-inset rounded-lg p-2.5">
                <input
                  type="text"
                  value={state.currentOrg.currency}
                  className="w-full bg-transparent text-slate-700 font-medium focus:outline-none"
                  readOnly
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AI GUARDRAILS */}
      {activeTab === 'ai' && (
        <div className="neu-flat rounded-2xl p-6 shadow-sm space-y-4 max-w-xl text-xs">
          <div className="space-y-2">
            <span className="font-bold text-[#222222] block">
              {isMM ? 'AI အမူအကျင့် နှင့် ပြောဆိုဟန်' : 'AI Personality & Tone'}
            </span>
            <div className="neu-inset rounded-lg p-2.5">
              <textarea
                value={state.currentOrg.toneOfVoice || 'Friendly, tech-savvy, professional, helpful'}
                rows={3}
                className="w-full bg-transparent text-[#222222] focus:outline-none leading-relaxed"
              />
            </div>
          </div>

          <div className="p-3 neu-inset rounded-xl space-y-1.5 text-slate-700">
            <span className="font-bold text-[#A98C63] block">
              {isMM ? 'AI ထိန်းချုပ်ရေး စည်းမျဉ်းများ (Guardrails)' : 'Action Enforcement Rules'}
            </span>
            <p>• Prices and stock MUST be checked via live tool calling.</p>
            <p>• Draft orders require customer name, phone number, and address.</p>
            <p>• Discounts and refunds require human supervisor approval in Approval Center.</p>
          </div>
        </div>
      )}
    </div>
  );
};
