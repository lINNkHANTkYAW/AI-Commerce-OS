export type SocialPlatform = 'facebook' | 'instagram' | 'tiktok';

export interface SocialMediaVerification {
  status: 'verified' | 'format_valid' | 'unreachable' | 'invalid' | 'unchecked';
  httpStatus?: number;
  message?: string;
  checkedAt?: string;
}

export interface SocialMediaSettings {
  facebook?: string;
  instagram?: string;
  tiktok?: string;
  updatedAt?: string;
  verification?: Partial<Record<SocialPlatform, SocialMediaVerification>>;
}

export const SOCIAL_PLATFORM_META: Record<
  SocialPlatform,
  {
    label: string;
    placeholder: string;
    allowedHosts: string[];
    canonicalBase: string;
    handlePrefix: string;
  }
> = {
  facebook: {
    label: 'Facebook',
    placeholder: 'https://facebook.com/yourpagename or @yourpagename',
    allowedHosts: [
      'facebook.com',
      'www.facebook.com',
      'm.facebook.com',
      'web.facebook.com',
      'fb.com',
      'www.fb.com',
      'fb.me',
    ],
    canonicalBase: 'https://www.facebook.com/',
    handlePrefix: '',
  },
  instagram: {
    label: 'Instagram',
    placeholder: 'https://instagram.com/yourshop or @yourshop',
    allowedHosts: ['instagram.com', 'www.instagram.com', 'instagr.am', 'www.instagr.am'],
    canonicalBase: 'https://www.instagram.com/',
    handlePrefix: '@',
  },
  tiktok: {
    label: 'TikTok',
    placeholder: 'https://tiktok.com/@yourshop or @yourshop',
    allowedHosts: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'],
    canonicalBase: 'https://www.tiktok.com/@',
    handlePrefix: '@',
  },
};

export const SOCIAL_PLATFORMS: SocialPlatform[] = ['facebook', 'instagram', 'tiktok'];

const HANDLE_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

export interface NormalizedSocialResult {
  ok: boolean;
  url: string;
  handle: string;
  error?: string;
}

/**
 * Validates and normalizes a user-supplied Facebook, Instagram, or TikTok URL or @handle.
 * Strictly allows only http/https schemes and allowlisted platform hosts.
 */
export function normalizeSocialUrl(platform: SocialPlatform, rawInput: string): NormalizedSocialResult {
  const meta = SOCIAL_PLATFORM_META[platform];
  const trimmed = (rawInput || '').trim();

  if (!trimmed) {
    return { ok: true, url: '', handle: '' };
  }

  // Reject dangerous schemes immediately
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `Invalid ${meta.label} link scheme. Only https:// URLs or @handles are allowed.`,
    };
  }

  let candidate = trimmed;

  // Support @handle or plain username shorthand
  if (candidate.startsWith('@')) {
    const cleanHandle = candidate.slice(1).trim();
    if (!HANDLE_REGEX.test(cleanHandle)) {
      return {
        ok: false,
        url: '',
        handle: '',
        error: `Invalid ${meta.label} username format.`,
      };
    }
    candidate = `${meta.canonicalBase}${cleanHandle}`;
  } else if (!candidate.includes('.') && !candidate.includes('://') && !candidate.includes('/')) {
    if (!HANDLE_REGEX.test(candidate)) {
      return {
        ok: false,
        url: '',
        handle: '',
        error: `Please enter a valid ${meta.label} page link or @username.`,
      };
    }
    candidate = `${meta.canonicalBase}${candidate}`;
  } else if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `Invalid ${meta.label} URL format.`,
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `Only http:// or https:// links are allowed for ${meta.label}.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `URLs cannot contain embedded credentials.`,
    };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `Invalid port in ${meta.label} URL.`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!meta.allowedHosts.includes(host)) {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `URL must belong to ${meta.label} (${meta.allowedHosts[0]}).`,
    };
  }

  // Upgrade http to https for canonical clean URLs
  parsed.protocol = 'https:';

  // Require a non-empty path (not just https://facebook.com/)
  const pathParts = parsed.pathname.split('/').filter(Boolean);
  if (pathParts.length === 0 && !parsed.searchParams.get('id')) {
    return {
      ok: false,
      url: '',
      handle: '',
      error: `Please include your specific ${meta.label} page or username after the domain.`,
    };
  }

  // Strip tracking query parameters while preserving Facebook profile.php?id=...
  const keptId = platform === 'facebook' && parsed.pathname.includes('profile.php') ? parsed.searchParams.get('id') : null;
  parsed.search = '';
  parsed.hash = '';
  if (keptId && /^\d+$/.test(keptId)) {
    parsed.searchParams.set('id', keptId);
  }

  const handle = extractSocialHandle(platform, parsed);
  return {
    ok: true,
    url: parsed.toString().replace(/\/$/, ''),
    handle,
  };
}

function extractSocialHandle(platform: SocialPlatform, parsed: URL): string {
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (platform === 'facebook' && parsed.pathname.includes('profile.php')) {
    const id = parsed.searchParams.get('id');
    return id ? `ID: ${id}` : 'Facebook Page';
  }
  const first = parts[0] || '';
  if (!first) return '';
  if (platform === 'tiktok') {
    return first.startsWith('@') ? first : `@${first}`;
  }
  if (platform === 'instagram') {
    return first.startsWith('@') ? first : `@${first}`;
  }
  return first;
}

/**
 * Returns a safe https:// URL string for rendering in anchor href attributes,
 * or null if missing/invalid.
 */
export function getSafeSocialHref(platform: SocialPlatform, url?: string): string | null {
  if (!url || !url.trim()) return null;
  const result = normalizeSocialUrl(platform, url);
  return result.ok && result.url ? result.url : null;
}

export function getDisplaySocialHandle(platform: SocialPlatform, url?: string): string {
  if (!url || !url.trim()) return '';
  const result = normalizeSocialUrl(platform, url);
  return result.ok ? result.handle : '';
}

export function countConnectedSocial(social?: SocialMediaSettings): number {
  if (!social) return 0;
  return SOCIAL_PLATFORMS.filter((p) => Boolean(getSafeSocialHref(p, social[p]))).length;
}
