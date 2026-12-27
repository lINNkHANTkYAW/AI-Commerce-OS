import React, { useState } from 'react';
import {
  Plus,
  Send,
  Clock,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  CheckCircle2,
  X,
  RefreshCw,
} from 'lucide-react';
import { useAppStore } from '../services/store';
import { getSafeSocialHref, SocialPlatform } from '../utils/socialMedia';
import { ScheduledPost } from '../types';

export const ContentCalendar: React.FC = () => {
  const { state, addScheduledPost, updateScheduledPost, deleteScheduledPost, refreshOrgDataFromSupabase } = useAppStore();
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [publishingPostId, setPublishingPostId] = useState<string | null>(null);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Post Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [postChannel, setPostChannel] = useState<ScheduledPost['channel']>('facebook');
  const [postContent, setPostContent] = useState('');
  const [postDate, setPostDate] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));

  const isMM = state.language === 'my';

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const filteredPosts = state.scheduledPosts.filter((p) => channelFilter === 'all' || p.channel === channelFilter);

  const handleSimulateTelegramPublish = async (postText: string, postId: string) => {
    setPublishingPostId(postId);
    try {
      const res = await fetch('/api/telegram/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageText: postText, senderName: 'Content Scheduler' }),
      });
      const data = await res.json().catch(() => ({}));
      updateScheduledPost(postId, { status: 'published', publishedAt: new Date().toISOString() });
      showNotice(
        data?.message
          ? `Published to Telegram: ${data.message}`
          : 'Post marked as published.'
      );
    } catch {
      showNotice('Could not reach Telegram adapter right now.', 'error');
    } finally {
      setPublishingPostId(null);
    }
  };

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim()) return;
    addScheduledPost({
      channel: postChannel,
      content: postContent.trim(),
      scheduledAt: new Date(postDate).toISOString(),
      status: 'scheduled',
    });
    setPostContent('');
    setShowCreateModal(false);
    showNotice(isMM ? 'ပို့စ်အသစ်ကို ဇယားသို့ ထည့်သွင်းပြီးပါပြီ။' : 'New post scheduled and synced.');
  };

  const handleDeletePost = (postId: string) => {
    deleteScheduledPost(postId);
    setConfirmDeleteId(null);
    showNotice(isMM ? 'ပို့စ်ကို ဖျက်လိုက်ပါပြီ။' : 'Scheduled post deleted.');
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await refreshOrgDataFromSupabase();
    setSyncing(false);
    showNotice(
      res.ok ? 'Synced latest posts from Supabase.' : 'Could not reach database. Showing local copy.',
      res.ok ? 'success' : 'error'
    );
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#222222] tracking-tight">{isMM ? 'လူမှုကွန်ရက် မာတီယာ ဇယား' : 'Social Content Calendar & Scheduler'}</h2>
          <p className="text-xs text-slate-500">Schedule, approve, and track posts across Telegram, Facebook, Instagram & TikTok</p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="neu-button text-xs font-semibold text-[#222222] px-3 py-2 rounded-lg focus:outline-none"
          >
            <option value="all">All Channels</option>
            <option value="facebook">Facebook</option>
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="telegram">Telegram</option>
          </select>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="neu-button px-3 py-2 rounded-lg text-xs font-semibold text-[#222222] flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#A98C63] ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="neu-gold text-white font-semibold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5 text-white" />
            <span>{isMM ? 'ပို့စ် အသစ်' : 'New Post'}</span>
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

      {/* Scheduled Posts Timeline Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredPosts.map((post) => (
          <div key={post.id} className="neu-flat rounded-2xl p-4 shadow-sm space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase font-bold neu-pill text-[#A98C63] px-2 py-0.5 rounded">
                  {post.channel}
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                      post.status === 'published'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border-amber-200'
                    }`}
                  >
                    {post.status}
                  </span>
                  {confirmDeleteId === post.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[10px] text-slate-500 px-1"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        className="text-[10px] bg-rose-600 text-white px-1.5 py-0.5 rounded font-bold"
                      >
                        Yes
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(post.id)}
                      className="text-slate-400 hover:text-rose-600 p-0.5"
                      title="Delete post"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {post.imageUrl && (
                <div className="h-32 rounded-xl overflow-hidden neu-inset">
                  <img src={post.imageUrl} alt="Post asset" className="w-full h-full object-cover" />
                </div>
              )}

              <p className="text-xs text-[#222222] line-clamp-3 leading-relaxed whitespace-pre-wrap">{post.content}</p>
            </div>

            <div className="pt-3 border-t border-[#EAE5DC] flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-500" />
                {new Date(post.scheduledAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </span>

              {post.channel === 'telegram' ? (
                <button
                  type="button"
                  onClick={() => handleSimulateTelegramPublish(post.content, post.id)}
                  disabled={publishingPostId === post.id}
                  className="neu-gold text-white font-semibold px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 transition shadow-sm"
                >
                  <Send className="w-3 h-3 text-white" />
                  <span>{publishingPostId === post.id ? 'Publishing...' : 'Publish Now'}</span>
                </button>
              ) : (post.channel === 'facebook' || post.channel === 'instagram' || post.channel === 'tiktok') ? (
                (() => {
                  const soc = state.currentOrg?.settings?.socialMedia || {};
                  const pageHref = getSafeSocialHref(post.channel as SocialPlatform, soc[post.channel as SocialPlatform]);
                  return (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(post.content);
                          setCopiedPostId(post.id);
                          setTimeout(() => setCopiedPostId(null), 2000);
                        }}
                        className="neu-button px-2 py-1 rounded-lg text-[11px] font-semibold text-[#222222] flex items-center gap-1"
                      >
                        {copiedPostId === post.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedPostId === post.id ? (isMM ? 'ကူးပြီး' : 'Copied') : (isMM ? 'ကူးမည်' : 'Copy')}</span>
                      </button>
                      {pageHref && (
                        <a
                          href={pageHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="neu-gold text-white font-semibold px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 shadow-sm"
                        >
                          <ExternalLink className="w-3 h-3 text-white" />
                          <span>{isMM ? 'Page ဖွင့်' : 'Open Page'}</span>
                        </a>
                      )}
                      {post.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateScheduledPost(post.id, { status: 'published', publishedAt: new Date().toISOString() });
                            showNotice('Marked post as published.');
                          }}
                          className="neu-button px-2 py-1 rounded-lg text-[11px] font-semibold text-emerald-700"
                          title="Mark Published"
                        >
                          Done
                        </button>
                      )}
                    </div>
                  );
                })()
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* Modal: Schedule New Post */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#EAE5DC] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE5DC]">
              <h3 className="font-bold text-[#222222] text-base">Schedule New Post</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePost} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Channel</label>
                  <select
                    value={postChannel}
                    onChange={(e) => setPostChannel(e.target.value as ScheduledPost['channel'])}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  >
                    <option value="facebook">Facebook</option>
                    <option value="instagram">Instagram</option>
                    <option value="tiktok">TikTok</option>
                    <option value="telegram">Telegram</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Publish Time</label>
                  <input
                    type="datetime-local"
                    value={postDate}
                    onChange={(e) => setPostDate(e.target.value)}
                    className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Post Content <span className="text-red-500">*</span></label>
                <textarea
                  required
                  rows={5}
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  placeholder="Write your caption, hashtags, and call-to-action..."
                  className="w-full neu-inset rounded-lg p-2 text-[#222222] focus:outline-none focus:ring-1 focus:ring-[#C5A880] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE5DC]">
                <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg neu-button text-[#222222] font-medium">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg neu-gold text-white font-semibold">
                  Schedule Post
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
