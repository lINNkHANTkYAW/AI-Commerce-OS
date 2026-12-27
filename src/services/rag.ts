/**
 * Hybrid RAG retrieval, conversation context normalization, and
 * anti-hallucination grounding verification for AI Commerce OS.
 *
 * Works with English and Myanmar (Burmese) queries without requiring
 * an external vector database or extra API calls.
 */

export interface RetrievedKnowledgeChunk {
  id: string;
  category: string;
  title: string;
  content: string;
  snippet: string;
  score: number;
  matchedTerms: string[];
}

export interface RetrievedProduct {
  id: string;
  sku?: string;
  name: string;
  category?: string;
  priceMMK: number;
  priceUSD?: number;
  discountPriceMMK?: number;
  stockQuantity: number;
  reservedQuantity?: number;
  description?: string;
  score: number;
}

export interface VerifiedDataPayload {
  products: Array<{
    id: string;
    name: string;
    sku?: string;
    priceMMK: number;
    stockQuantity: number;
  }>;
  orders: Array<{
    id: string;
    status: string;
    totalMMK: number;
    paymentStatus?: string;
  }>;
  knowledgeCitations: Array<{
    id: string;
    category: string;
    title: string;
    score: number;
  }>;
  toolCalls: Array<{
    tool: string;
    args: any;
    result: any;
  }>;
}

export interface GroundingVerification {
  status: 'verified' | 'unverified_claims';
  warnings: string[];
  checkedPricesMMK: number[];
  checkedOrderIds: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'when', 'where',
  'how', 'can', 'you', 'your', 'our', 'are', 'was', 'were', 'been', 'will', 'would',
  'about', 'does', 'did', 'has', 'had', 'not', 'but', 'all', 'any', 'into', 'more',
  'some', 'like', 'just', 'want', 'need', 'please', 'hello', 'hi', 'hey', 'thanks',
]);

const CATEGORY_SYNONYMS: Array<{ category: string; terms: string[] }> = [
  { category: 'delivery', terms: ['deliver', 'delivery', 'shipping', 'ship', 'courier', 'fee', 'day', 'yangon', 'mandalay', 'ပို့', 'ပို့ခ', 'အိမ်တိုင်ရာရောက်', 'ကြာ'] },
  { category: 'payment', terms: ['pay', 'payment', 'kpay', 'kbzpay', 'wave', 'wavepay', 'cod', 'cash', 'bank', 'transfer', 'ငွေ', 'ပေးချေ', 'လွှဲ'] },
  { category: 'policy', terms: ['policy', 'return', 'refund', 'exchange', 'warranty', 'guarantee', 'cancel', 'damage', 'အာမခံ', 'ပြန်လဲ', 'ငွေပြန်အမ်း', 'မူဝါဒ'] },
  { category: 'faq', terms: ['faq', 'question', 'hour', 'open', 'location', 'address', 'contact', 'phone', 'ဆိုင်', 'လိပ်စာ', 'ဖုန်း', 'ဖွင့်'] },
  { category: 'product_guide', terms: ['guide', 'how', 'use', 'spec', 'size', 'care', 'battery', 'model', 'အသုံးပြု', 'အရွယ်အစား', 'မော်ဒယ်'] },
];

export function tokenizeQuery(text: string): string[] {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, ' ');
  return Array.from(
    new Set(
      normalized
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
    )
  );
}

function buildSnippet(content: string, terms: string[], maxLen = 280): string {
  const clean = String(content || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const lower = clean.toLowerCase();
  let bestIdx = 0;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx >= 0) {
      bestIdx = Math.max(0, idx - 60);
      break;
    }
  }
  const slice = clean.slice(bestIdx, bestIdx + maxLen);
  return `${bestIdx > 0 ? '...' : ''}${slice}${bestIdx + maxLen < clean.length ? '...' : ''}`;
}

/**
 * Ranks knowledge base documents using term frequency, title weighting,
 * exact phrase bonus, and bilingual category synonym boosts.
 */
export function retrieveRelevantKnowledge(
  query: string,
  knowledgeDocs: any[],
  topK = 5
): RetrievedKnowledgeChunk[] {
  if (!Array.isArray(knowledgeDocs) || knowledgeDocs.length === 0) return [];
  const rawQuery = String(query || '').toLowerCase().trim();
  const terms = tokenizeQuery(rawQuery);

  // Detect implied categories from query (supports EN + MY)
  const boostedCategories = new Set<string>();
  for (const group of CATEGORY_SYNONYMS) {
    if (group.terms.some((t) => rawQuery.includes(t))) {
      boostedCategories.add(group.category);
    }
  }

  // Compute IDF across documents
  const docCount = knowledgeDocs.length;
  const df = new Map<string, number>();
  for (const term of terms) {
    let count = 0;
    for (const doc of knowledgeDocs) {
      const haystack = `${doc?.title || ''} ${doc?.category || ''} ${doc?.content || ''}`.toLowerCase();
      if (haystack.includes(term)) count++;
    }
    df.set(term, count);
  }

  const scored = knowledgeDocs.map((doc: any) => {
    const title = String(doc?.title || '');
    const category = String(doc?.category || 'policy').toLowerCase();
    const content = String(doc?.content || '');
    const titleLow = title.toLowerCase();
    const contentLow = content.toLowerCase();

    let score = 0;
    const matchedTerms: string[] = [];

    if (boostedCategories.has(category)) {
      score += 2.2;
      matchedTerms.push(`category:${category}`);
    }

    for (const term of terms) {
      const idf = Math.log(1 + docCount / (1 + (df.get(term) || 0))) + 0.5;
      let hit = false;
      if (titleLow.includes(term)) {
        score += 2.5 * idf;
        hit = true;
      }
      if (category.includes(term)) {
        score += 1.5 * idf;
        hit = true;
      }
      if (contentLow.includes(term)) {
        score += 1.2 * idf;
        hit = true;
      }
      if (hit) matchedTerms.push(term);
    }

    if (rawQuery.length >= 4 && (titleLow.includes(rawQuery) || contentLow.includes(rawQuery))) {
      score += 3.0;
    }

    return {
      id: String(doc?.id || title),
      category,
      title,
      content,
      snippet: buildSnippet(content, terms),
      score: Math.round(score * 100) / 100,
      matchedTerms: Array.from(new Set(matchedTerms)),
    };
  });

  const relevant = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (relevant.length > 0) {
    return relevant.slice(0, topK);
  }

  // If query is broad (e.g. "tell me about your store"), return top policy/FAQ docs with low base score
  if (!rawQuery || rawQuery.length < 3) {
    return scored.slice(0, Math.min(topK, 3));
  }
  return [];
}

/**
 * Ranks store products relevant to the customer's latest message so RAG
 * keeps context compact while preserving exact prices & stock.
 */
export function retrieveRelevantProducts(
  query: string,
  products: any[],
  topK = 8
): RetrievedProduct[] {
  if (!Array.isArray(products) || products.length === 0) return [];
  const activeProducts = products.filter((p: any) => p?.isActive !== false);
  const rawQuery = String(query || '').toLowerCase().trim();
  const terms = tokenizeQuery(rawQuery);

  const scored: RetrievedProduct[] = activeProducts.map((p: any) => {
    const nameLow = String(p?.name || '').toLowerCase();
    const catLow = String(p?.category || '').toLowerCase();
    const descLow = String(p?.description || '').toLowerCase();
    const skuLow = String(p?.sku || '').toLowerCase();
    const tags = Array.isArray(p?.tags) ? p.tags.map((t: any) => String(t).toLowerCase()) : [];

    let score = 0;
    if (rawQuery && skuLow && rawQuery.includes(skuLow)) score += 6;
    if (rawQuery && nameLow && rawQuery.includes(nameLow)) score += 5;

    for (const term of terms) {
      if (nameLow.includes(term)) score += 3.0;
      if (catLow.includes(term)) score += 2.0;
      if (tags.some((t: string) => t.includes(term))) score += 2.2;
      if (descLow.includes(term)) score += 1.0;
      if (skuLow.includes(term)) score += 2.5;
    }

    return {
      id: String(p.id),
      sku: p.sku,
      name: String(p.name || 'Unnamed Product'),
      category: p.category,
      priceMMK: Number(p.priceMMK || 0),
      priceUSD: p.priceUSD !== undefined ? Number(p.priceUSD) : Math.round(Number(p.priceMMK || 0) / 2100),
      discountPriceMMK: p.discountPriceMMK ? Number(p.discountPriceMMK) : undefined,
      stockQuantity: Number(p.stockQuantity ?? 0),
      reservedQuantity: Number(p.reservedQuantity ?? 0),
      description: p.description,
      score: Math.round(score * 100) / 100,
    };
  });

  const matched = scored.filter((p) => p.score > 0).sort((a, b) => b.score - a.score);
  if (matched.length >= topK) return matched.slice(0, topK);

  // Fill remaining slots with active catalog items up to topK so broad questions see real store stock
  const used = new Set(matched.map((p) => p.id));
  const rest = scored.filter((p) => !used.has(p.id));
  return [...matched, ...rest].slice(0, topK);
}

/**
 * Normalizes chat history into valid, bounded alternating Gemini turns.
 */
export function buildConversationContents(
  messages: Array<{ sender?: string; text?: string }>,
  maxTurns = 16
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const cleaned = (Array.isArray(messages) ? messages : [])
    .filter((m) => typeof m?.text === 'string' && m.text.trim().length > 0)
    .slice(-maxTurns);

  const turns: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const m of cleaned) {
    const role: 'user' | 'model' = m.sender === 'customer' ? 'user' : 'model';
    const text = m.text!.trim();
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n${text}`;
    } else {
      turns.push({ role, parts: [{ text }] });
    }
  }

  // Gemini requires first turn to be 'user'
  while (turns.length > 0 && turns[0].role !== 'user') {
    turns.shift();
  }
  return turns;
}

/**
 * Verifies MMK price figures and order IDs mentioned in AI output against
 * verified store products, orders, and tool results to catch hallucinations.
 */
export function verifyResponseGrounding(
  replyText: string,
  context: {
    products: any[];
    orders: any[];
    executedTools: Array<{ tool: string; args: any; result: any }>;
  }
): GroundingVerification {
  const text = String(replyText || '');
  const warnings: string[] = [];

  // Collect verified numeric prices (unit price, discount price, computed totals, and common delivery fees)
  const verifiedPrices = new Set<number>([0, 3000, 5000]);
  for (const p of context.products || []) {
    if (Number(p?.priceMMK) > 0) verifiedPrices.add(Math.round(Number(p.priceMMK)));
    if (Number(p?.discountPriceMMK) > 0) verifiedPrices.add(Math.round(Number(p.discountPriceMMK)));
  }
  for (const o of context.orders || []) {
    if (Number(o?.totalMMK) > 0) verifiedPrices.add(Math.round(Number(o.totalMMK)));
    if (Number(o?.subtotalMMK) > 0) verifiedPrices.add(Math.round(Number(o.subtotalMMK)));
    if (Number(o?.deliveryFeeMMK) > 0) verifiedPrices.add(Math.round(Number(o.deliveryFeeMMK)));
  }

  // Add numbers returned by tool execution results
  const extractToolNumbersAndIds = (val: any, ids: Set<string>, nums: Set<number>) => {
    if (val == null) return;
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      nums.add(Math.round(val));
      return;
    }
    if (typeof val === 'string') {
      if (/^ord_[a-zA-Z0-9_-]+$/i.test(val)) ids.add(val.toLowerCase());
      return;
    }
    if (Array.isArray(val)) {
      val.forEach((v) => extractToolNumbersAndIds(v, ids, nums));
      return;
    }
    if (typeof val === 'object') {
      Object.values(val).forEach((v) => extractToolNumbersAndIds(v, ids, nums));
    }
  };

  const verifiedOrderIds = new Set<string>();
  for (const o of context.orders || []) {
    if (o?.id) verifiedOrderIds.add(String(o.id).toLowerCase());
  }
  for (const t of context.executedTools || []) {
    extractToolNumbersAndIds(t.result, verifiedOrderIds, verifiedPrices);
  }

  // Check MMK amounts mentioned in AI reply (e.g., "1,250,000 MMK" or "3000 mmk")
  const priceMatches = Array.from(text.matchAll(/\b(\d{1,3}(?:,\d{3})+|\d{4,})\s*(?:MMK|Ks|Kyat|ကျပ်)\b/gi));
  const checkedPricesMMK: number[] = [];
  for (const m of priceMatches) {
    const val = parseInt(m[1].replace(/,/g, ''), 10);
    if (!Number.isFinite(val)) continue;
    checkedPricesMMK.push(val);
    // Allow exact match or simple multiples (e.g. 2x product price)
    const exactMatch = verifiedPrices.has(val);
    const smallMultipleMatch = Array.from(verifiedPrices).some(
      (vp) => vp >= 1000 && val % vp === 0 && val / vp >= 2 && val / vp <= 20
    );
    if (!exactMatch && !smallMultipleMatch) {
      warnings.push(`Price ${val.toLocaleString()} MMK does not match a verified catalog price or tool total.`);
    }
  }

  // Check order IDs mentioned in AI reply (e.g., ord_1234)
  const orderMatches = Array.from(text.matchAll(/\b(ord_[a-zA-Z0-9_-]+)\b/gi));
  const checkedOrderIds: string[] = [];
  for (const m of orderMatches) {
    const oid = m[1].toLowerCase();
    checkedOrderIds.push(m[1]);
    if (!verifiedOrderIds.has(oid)) {
      warnings.push(`Order ID ${m[1]} was not found in verified store orders.`);
    }
  }

  return {
    status: warnings.length > 0 ? 'unverified_claims' : 'verified',
    warnings: Array.from(new Set(warnings)),
    checkedPricesMMK: Array.from(new Set(checkedPricesMMK)),
    checkedOrderIds: Array.from(new Set(checkedOrderIds)),
  };
}
