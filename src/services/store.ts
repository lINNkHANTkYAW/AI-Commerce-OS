import { useState, useEffect } from 'react';
import {
  Organization,
  UserProfile,
  Product,
  CustomerProfile,
  Conversation,
  Message,
  Order,
  Campaign,
  ScheduledPost,
  ApprovalRequest,
  AIRecommendation,
  KnowledgeDoc,
  AuditLog,
  OrderStatus,
  CampaignStatus,
} from '../types';
import {
  DEMO_ORGANIZATION,
  DEMO_USER,
  INITIAL_PRODUCTS,
  INITIAL_CUSTOMERS,
  INITIAL_CONVERSATIONS,
  INITIAL_MESSAGES,
  INITIAL_ORDERS,
  INITIAL_CAMPAIGNS,
  INITIAL_SCHEDULED_POSTS,
  INITIAL_APPROVALS,
  INITIAL_RECOMMENDATIONS,
  INITIAL_KNOWLEDGE,
  INITIAL_AUDIT_LOGS,
  SHOP_A_ORGANIZATION,
  SHOP_A_PRODUCTS,
  SHOP_B_ORGANIZATION,
  SHOP_B_PRODUCTS,
} from '../data/seedData';

import {
  verifyUserOrgMembership,
  getCurrentUser,
  getSupabaseClient,
} from './supabase';
import {
  SocialMediaSettings,
  SocialMediaVerification,
  SocialPlatform,
} from '../utils/socialMedia';

const STORAGE_KEY = 'ai_commerce_os_state_v2';

export interface AppState {
  currentOrg: Organization;
  user: UserProfile;
  products: Product[];
  customers: CustomerProfile[];
  conversations: Conversation[];
  messages: Message[];
  orders: Order[];
  campaigns: Campaign[];
  scheduledPosts: ScheduledPost[];
  approvals: ApprovalRequest[];
  recommendations: AIRecommendation[];
  knowledgeDocs: KnowledgeDoc[];
  auditLogs: AuditLog[];
  language: 'en' | 'my';
  accessDenied: boolean;
  accessErrorMessage?: string;
  knownOrganizations: Organization[];
}

const getDefaultState = (): AppState => ({
  currentOrg: DEMO_ORGANIZATION,
  user: DEMO_USER,
  products: INITIAL_PRODUCTS,
  customers: INITIAL_CUSTOMERS,
  conversations: INITIAL_CONVERSATIONS,
  messages: INITIAL_MESSAGES,
  orders: INITIAL_ORDERS,
  campaigns: INITIAL_CAMPAIGNS,
  scheduledPosts: INITIAL_SCHEDULED_POSTS,
  approvals: INITIAL_APPROVALS,
  recommendations: INITIAL_RECOMMENDATIONS,
  knowledgeDocs: INITIAL_KNOWLEDGE,
  auditLogs: INITIAL_AUDIT_LOGS,
  language: 'en',
  accessDenied: false,
  knownOrganizations: [DEMO_ORGANIZATION, SHOP_A_ORGANIZATION, SHOP_B_ORGANIZATION],
});

class StoreService {
  private state: AppState;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.state = this.loadState();
    this.initFromSupabase();
  }

  public async initFromSupabase() {
    try {
      const orgId = this.state.currentOrg?.id || DEMO_ORGANIZATION.id;
      await this.switchOrganization(this.state.currentOrg);
    } catch (err) {
      console.warn('[Store DB Init Notice]:', err);
    }
  }

  private mergeOrgWithSaved(baseOrg: Organization, savedList: Organization[], savedCurrent?: Organization): Organization {
    const saved =
      savedList.find((o) => o.id === baseOrg.id) ||
      (savedCurrent?.id === baseOrg.id ? savedCurrent : undefined);
    if (!saved?.settings) return baseOrg;
    return {
      ...baseOrg,
      settings: {
        ...(baseOrg.settings || {}),
        ...saved.settings,
        socialMedia: {
          ...(baseOrg.settings?.socialMedia || {}),
          ...(saved.settings?.socialMedia || {}),
        },
      },
    };
  }

  private loadState(): AppState {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          const savedList: Organization[] = Array.isArray(parsed.knownOrganizations) ? parsed.knownOrganizations : [];
          const savedCurrent: Organization | undefined = parsed.currentOrg;
          const mergedDemo = this.mergeOrgWithSaved(DEMO_ORGANIZATION, savedList, savedCurrent);
          const mergedShopA = this.mergeOrgWithSaved(SHOP_A_ORGANIZATION, savedList, savedCurrent);
          const mergedShopB = this.mergeOrgWithSaved(SHOP_B_ORGANIZATION, savedList, savedCurrent);

          const mergedCurrent =
            savedCurrent?.id === DEMO_ORGANIZATION.id
              ? mergedDemo
              : savedCurrent?.id === SHOP_A_ORGANIZATION.id
              ? mergedShopA
              : savedCurrent?.id === SHOP_B_ORGANIZATION.id
              ? mergedShopB
              : savedCurrent || mergedDemo;

          return {
            ...getDefaultState(),
            ...parsed,
            currentOrg: mergedCurrent,
            knownOrganizations: [
              mergedDemo,
              mergedShopA,
              mergedShopB,
              ...savedList.filter(
                (o: Organization) =>
                  o.id !== DEMO_ORGANIZATION.id &&
                  o.id !== SHOP_A_ORGANIZATION.id &&
                  o.id !== SHOP_B_ORGANIZATION.id
              ),
            ],
          };
        }
      }
    } catch (e) {
      console.error('Failed to parse saved state from localStorage:', e);
    }
    return getDefaultState();
  }

  private saveState() {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        if (this.state.currentOrg?.id) {
          const orgData = {
            products: this.state.products,
            customers: this.state.customers,
            conversations: this.state.conversations,
            messages: this.state.messages,
            orders: this.state.orders,
            campaigns: this.state.campaigns,
            scheduledPosts: this.state.scheduledPosts,
            approvals: this.state.approvals,
            recommendations: this.state.recommendations,
            knowledgeDocs: this.state.knowledgeDocs,
            auditLogs: this.state.auditLogs,
          };
          localStorage.setItem(`ai_commerce_os_org_${this.state.currentOrg.id}`, JSON.stringify(orgData));
        }
      }
    } catch (e) {
      console.error('Failed to save state to localStorage:', e);
    }
    this.notify();
  }

  public subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  public getState(): AppState {
    return this.state;
  }

  public resetDemoData() {
    this.switchOrganization(DEMO_ORGANIZATION);
  }

  public setLanguage(lang: 'en' | 'my') {
    this.state.language = lang;
    this.saveState();
  }

  public setRole(role: UserProfile['role']) {
    this.state.user.role = role;
    this.saveState();
  }

  public addKnownOrganization(org: Organization) {
    const idx = this.state.knownOrganizations.findIndex((o) => o.id === org.id);
    if (idx === -1) {
      this.state.knownOrganizations.push(org);
    } else {
      const existing = this.state.knownOrganizations[idx];
      this.state.knownOrganizations[idx] = {
        ...existing,
        ...org,
        settings: org.settings !== undefined ? org.settings : existing.settings,
      };
    }
    this.saveState();
  }

  /**
   * STRICT ORGANIZATION SWITCHER & TENANT ISOLATION
   * 1. Resets state immediately (prevents leaking previous tenant data)
   * 2. Checks authentication & authorization
   * 3. Loads strictly isolated data for target organization
   */
  public async switchOrganization(org: Organization, customUserId?: string) {
    const isDemo = org.id === DEMO_ORGANIZATION.id || org.name.toLowerCase().includes('novatech');
    const isShopA = org.id === SHOP_A_ORGANIZATION.id;
    const isShopB = org.id === SHOP_B_ORGANIZATION.id;

    // Reset access denied banner
    this.state.accessDenied = false;
    this.state.accessErrorMessage = undefined;

    // Strict Tenant Security Check:
    // If not a built-in demo/test store, verify current user has membership in this store
    if (!isDemo && !isShopA && !isShopB) {
      try {
        const currentUser = await getCurrentUser();
        const effectiveUserId = customUserId || currentUser?.id || this.state.user.id;
        const isMember = await verifyUserOrgMembership(effectiveUserId, org.id);

        if (!isMember) {
          // Strictly reject access
          this.state.currentOrg = org;
          this.state.accessDenied = true;
          this.state.accessErrorMessage = `Access Denied: You are not a member of "${org.name}". Tenant data isolation prevented loading this store's private catalog, customers, and orders.`;
          // Clear all tenant data
          this.state.products = [];
          this.state.customers = [];
          this.state.conversations = [];
          this.state.messages = [];
          this.state.orders = [];
          this.state.campaigns = [];
          this.state.scheduledPosts = [];
          this.state.approvals = [];
          this.state.recommendations = [];
          this.state.knowledgeDocs = [];
          this.state.auditLogs = [];
          this.saveState();
          return;
        }
      } catch (err) {
        console.warn('[Tenant Access Check Exception]:', err);
      }
    }

    // Assign new active organization
    this.state.currentOrg = org;
    this.addKnownOrganization(org);

    // Completely wipe previous organization state before loading new data
    this.state.products = [];
    this.state.customers = [];
    this.state.conversations = [];
    this.state.messages = [];
    this.state.orders = [];
    this.state.campaigns = [];
    this.state.scheduledPosts = [];
    this.state.approvals = [];
    this.state.recommendations = [];
    this.state.knowledgeDocs = [];
    this.state.auditLogs = [];

    if (isDemo) {
      // 1. Demo Store (NovaTech Myanmar) - load initial seed immediately, then overlay live Supabase rows
      this.state.products = INITIAL_PRODUCTS;
      this.state.customers = INITIAL_CUSTOMERS;
      this.state.conversations = INITIAL_CONVERSATIONS;
      this.state.messages = INITIAL_MESSAGES;
      this.state.orders = INITIAL_ORDERS;
      this.state.campaigns = INITIAL_CAMPAIGNS;
      this.state.scheduledPosts = INITIAL_SCHEDULED_POSTS;
      this.state.approvals = INITIAL_APPROVALS;
      this.state.recommendations = INITIAL_RECOMMENDATIONS;
      this.state.knowledgeDocs = INITIAL_KNOWLEDGE;
      this.state.auditLogs = INITIAL_AUDIT_LOGS;
    } else if (isShopA) {
      // 2. Shop A (Yangon Silk & Fashion) - Completely isolated products & orders
      this.state.products = SHOP_A_PRODUCTS;
      this.state.customers = [
        {
          id: 'cust_shop_a_01',
          organizationId: SHOP_A_ORGANIZATION.id,
          name: 'Daw Hla Hla Win',
          phone: '09795551122',
          country: 'Myanmar',
          language: 'my',
          messagingHandles: { telegram: '@dawhlawin' },
          lifecycleStage: 'customer',
          tags: ['silk-collector', 'vip', 'repeat'],
          notes: ['Prefers natural dyes and Inle lotus silk products.'],
          totalOrders: 3,
          totalSpentMMK: 360000,
          averageOrderValueMMK: 120000,
          productInterests: ['Silk & Scarves'],
          buyingIntentScore: 92,
          priceSensitivity: 'low',
          churnRisk: 'low',
          aiSummary: 'High-value repeat customer for artisan silk scarves.',
          marketingConsent: true,
          createdAt: new Date().toISOString(),
          lastInteractionAt: new Date().toISOString(),
        },
      ];
      this.state.conversations = [];
      this.state.messages = [];
      this.state.orders = [
        {
          id: 'ord_shop_a_101',
          organizationId: SHOP_A_ORGANIZATION.id,
          customerId: 'cust_shop_a_01',
          customerName: 'Daw Hla Hla Win',
          customerPhone: '09795551122',
          channel: 'telegram',
          items: [
            {
              productId: 'prod_shop_a_01',
              productName: 'Artisan Inle Lotus Silk Scarf',
              sku: 'SHA-SILK-001',
              quantity: 1,
              unitPriceMMK: 120000,
              unitPriceUSD: 60,
              totalMMK: 120000,
            },
          ],
          subtotalMMK: 120000,
          discountMMK: 0,
          deliveryFeeMMK: 3000,
          totalMMK: 123000,
          totalUSD: 62,
          status: 'confirmed',
          paymentMethod: 'kpay',
          paymentStatus: 'paid',
          deliveryAddress: 'Bahan Township, Yangon',
          createdViaAI: true,
          createdAt: new Date(Date.now() - 3600000).toISOString(),
        },
      ];
      this.state.campaigns = [];
      this.state.scheduledPosts = [];
      this.state.approvals = [];
      this.state.recommendations = [
        {
          id: `rec_${org.id}`,
          organizationId: org.id,
          title: 'Shop A Active: Silk & Fashion Catalog Loaded',
          summary: 'Isolated catalog loaded with Inle Lotus Silk Scarf & Linen Kurta. AI tools will only search Shop A products.',
          supportingData: 'Shop A Tenant Isolated',
          suggestedAction: 'Test Telegram simulator or create draft orders',
          actionType: 'restock',
          confidenceScore: 99,
          dismissed: false,
          createdAt: new Date().toISOString(),
        },
      ];
      this.state.knowledgeDocs = [
        {
          id: `know_${org.id}`,
          organizationId: org.id,
          category: 'faq',
          title: 'Shop A Silk Care & Warranty',
          content: 'Dry clean only for Lotus silk products. Exchange accepted within 3 days.',
          updatedAt: new Date().toISOString(),
        },
      ];
      this.state.auditLogs = [
        {
          id: `log_${Date.now()}`,
          organizationId: org.id,
          actor: 'System',
          action: 'switchOrganization',
          details: 'Switched to isolated workspace: Shop A (Yangon Silk & Fashion)',
          timestamp: new Date().toISOString(),
        },
      ];

    } else if (isShopB) {
      // 3. Shop B (Mandalay Smart Gadgets) - Completely isolated audio & gadget catalog
      this.state.products = SHOP_B_PRODUCTS;
      this.state.customers = [
        {
          id: 'cust_shop_b_01',
          organizationId: SHOP_B_ORGANIZATION.id,
          name: 'Ko Min Thu',
          phone: '09450009988',
          country: 'Myanmar',
          language: 'en',
          messagingHandles: { telegram: '@kominthu' },
          lifecycleStage: 'qualified',
          tags: ['audiophile', 'tech-reviewer'],
          notes: ['Interested in Spatial ANC Wireless Headphones.'],
          totalOrders: 1,
          totalSpentMMK: 195000,
          averageOrderValueMMK: 195000,
          productInterests: ['Audio'],
          buyingIntentScore: 88,
          priceSensitivity: 'medium',
          churnRisk: 'low',
          aiSummary: 'Customer seeking active noise cancelling audio gear.',
          marketingConsent: true,
          createdAt: new Date().toISOString(),
          lastInteractionAt: new Date().toISOString(),
        },
      ];
      this.state.conversations = [];
      this.state.messages = [];
      this.state.orders = [
        {
          id: 'ord_shop_b_201',
          organizationId: SHOP_B_ORGANIZATION.id,
          customerId: 'cust_shop_b_01',
          customerName: 'Ko Min Thu',
          customerPhone: '09450009988',
          channel: 'web_chat',
          items: [
            {
              productId: 'prod_shop_b_01',
              productName: 'Spatial ANC Wireless Headphones',
              sku: 'SHB-AUDIO-001',
              quantity: 1,
              unitPriceMMK: 195000,
              unitPriceUSD: 98,
              totalMMK: 195000,
            },
          ],
          subtotalMMK: 195000,
          discountMMK: 0,
          deliveryFeeMMK: 3000,
          totalMMK: 198000,
          totalUSD: 99,
          status: 'draft',
          paymentMethod: 'kpay',
          paymentStatus: 'pending',
          deliveryAddress: 'Chanayethazan, Mandalay',
          createdViaAI: true,
          createdAt: new Date().toISOString(),
        },
      ];
      this.state.campaigns = [];
      this.state.scheduledPosts = [];
      this.state.approvals = [];
      this.state.recommendations = [
        {
          id: `rec_${org.id}`,
          organizationId: org.id,
          title: 'Shop B Active: Smart Gadgets & Audio Loaded',
          summary: 'Isolated catalog loaded with Spatial ANC Headphones & Fitness Smartwatch. AI tools will only search Shop B items.',
          supportingData: 'Shop B Tenant Isolated',
          suggestedAction: 'Test AI tools or check inventory',
          actionType: 'restock',
          confidenceScore: 99,
          dismissed: false,
          createdAt: new Date().toISOString(),
        },
      ];
      this.state.knowledgeDocs = [
        {
          id: `know_${org.id}`,
          organizationId: org.id,
          category: 'faq',
          title: 'Shop B Smart Gadgets Delivery & Warranty',
          content: 'Mandalay same-day delivery. 6-month official warranty on all smart wearables.',
          updatedAt: new Date().toISOString(),
        },
      ];
      this.state.auditLogs = [
        {
          id: `log_${Date.now()}`,
          organizationId: org.id,
          actor: 'System',
          action: 'switchOrganization',
          details: 'Switched to isolated workspace: Shop B (Mandalay Smart Gadgets)',
          timestamp: new Date().toISOString(),
        },
      ];

    } else {
      // 4. Custom User Store: hydrate strictly from live server API
      this.state.recommendations = [
        {
          id: `rec_${org.id}`,
          organizationId: org.id,
          title: `Welcome to ${org.name}!`,
          summary: `Active isolated workspace for ${org.name} (${org.country || 'Myanmar'}). Products and orders here are strictly isolated from all other stores.`,
          supportingData: `Active Store: ${org.name}`,
          suggestedAction: 'Add product or configure AI channels',
          actionType: 'restock',
          confidenceScore: 99,
          dismissed: false,
          createdAt: new Date().toISOString(),
        },
      ];
    }

    this.saveState();

    // Hydrate persisted server settings and full workspace state from live Supabase
    await Promise.allSettled([
      this.hydrateOrganizationSettings(org.id),
      this.refreshOrgDataFromSupabase(org.id, { isCustomStore: !isDemo && !isShopA && !isShopB }),
    ]);
  }

  private async apiRequest<T = any>(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    body?: any
  ): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
    const url = this.getApiUrl(path);
    if (!url) return { ok: false, status: 0, error: 'API unavailable outside browser context.' };
    try {
      const headers = await this.getAuthHeaders();
      const res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.warn(`[API ${method} ${path}] ${res.status}:`, data?.error || data?.message);
        return { ok: false, status: res.status, error: data?.error || data?.message || 'Request failed' };
      }
      return { ok: true, status: res.status, data };
    } catch (err: any) {
      console.warn(`[API ${method} ${path}] Network error:`, err?.message);
      return { ok: false, status: 0, error: err?.message || 'Network error' };
    }
  }

  public async refreshOrgDataFromSupabase(
    orgId?: string,
    options?: { isCustomStore?: boolean }
  ): Promise<{ ok: boolean; syncedAt?: string }> {
    const targetOrgId = orgId || this.state.currentOrg?.id;
    if (!targetOrgId) return { ok: false };

    const result = await this.apiRequest<{
      success: boolean;
      data: Partial<{
        products: Product[];
        customers: CustomerProfile[];
        orders: Order[];
        conversations: Conversation[];
        messages: Message[];
        campaigns: Campaign[];
        scheduledPosts: ScheduledPost[];
        approvals: ApprovalRequest[];
        recommendations: AIRecommendation[];
        knowledgeDocs: KnowledgeDoc[];
        auditLogs: AuditLog[];
      }>;
      syncedAt?: string;
    }>(`/api/orgs/${encodeURIComponent(targetOrgId)}/state`, 'GET');

    if (!result.ok || !result.data?.data || targetOrgId !== this.state.currentOrg?.id) {
      return { ok: false };
    }

    const d = result.data.data;
    const isCustom = options?.isCustomStore ?? (
      targetOrgId !== DEMO_ORGANIZATION.id &&
      targetOrgId !== SHOP_A_ORGANIZATION.id &&
      targetOrgId !== SHOP_B_ORGANIZATION.id
    );

    const applyList = <T extends { id: string }>(
      local: T[],
      remote: T[] | undefined,
      mode: 'replace' | 'replaceIfNonEmpty'
    ): T[] => {
      if (!Array.isArray(remote)) return local;
      if (mode === 'replace') return remote;
      return remote.length > 0 ? remote : local;
    };

    const mode = isCustom ? 'replace' : 'replaceIfNonEmpty';
    this.state.products = applyList(this.state.products, d.products, mode);
    this.state.customers = applyList(this.state.customers, d.customers, mode);
    this.state.orders = applyList(this.state.orders, d.orders, mode).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    this.state.conversations = applyList(this.state.conversations, d.conversations, mode).sort(
      (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
    );
    this.state.messages = applyList(this.state.messages, d.messages, mode).sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
    this.state.campaigns = applyList(this.state.campaigns, d.campaigns, mode);
    this.state.scheduledPosts = applyList(this.state.scheduledPosts, d.scheduledPosts, mode);
    this.state.approvals = applyList(this.state.approvals, d.approvals, mode);
    if (Array.isArray(d.recommendations) && d.recommendations.length > 0) {
      this.state.recommendations = d.recommendations;
    }
    this.state.knowledgeDocs = applyList(this.state.knowledgeDocs, d.knowledgeDocs, mode);
    this.state.auditLogs = applyList(this.state.auditLogs, d.auditLogs, mode).sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
    );

    this.saveState();
    return { ok: true, syncedAt: result.data.syncedAt };
  }

  // --- Audit Log ---
  public logAction(actor: string, action: string, details: string) {
    const orgId = this.state.currentOrg.id;
    const log: AuditLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      organizationId: orgId,
      actor,
      action,
      details,
      timestamp: new Date().toISOString(),
    };
    this.state.auditLogs = [log, ...this.state.auditLogs];
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/audit-logs`, 'POST', log);
  }

  // --- Products & Inventory ---
  public addProduct(product: Omit<Product, 'id' | 'organizationId' | 'createdAt'>) {
    const orgId = this.state.currentOrg.id;
    const newProduct: Product = {
      ...product,
      id: `prod_${Date.now()}`,
      organizationId: orgId,
      createdAt: new Date().toISOString(),
    };
    this.state.products.push(newProduct);
    this.logAction('User', 'addProduct', `Added product: ${newProduct.name} (SKU: ${newProduct.sku}) to ${this.state.currentOrg.name}`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products`, 'POST', newProduct);
    return newProduct;
  }

  public updateProduct(id: string, updates: Partial<Product>) {
    const orgId = this.state.currentOrg.id;
    let updatedProduct: Product | undefined;
    this.state.products = this.state.products.map((p) => {
      if (p.id === id) {
        updatedProduct = { ...p, ...updates, organizationId: orgId };
        return updatedProduct;
      }
      return p;
    });
    if (updatedProduct) {
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products/${encodeURIComponent(id)}`, 'PUT', updatedProduct);
    }
    this.logAction('User', 'updateProduct', `Updated product ${id}`);
    this.saveState();
  }

  public deleteProduct(id: string) {
    const orgId = this.state.currentOrg.id;
    const target = this.state.products.find((p) => p.id === id);
    if (!target) return;
    this.state.products = this.state.products.filter((p) => p.id !== id);
    this.logAction('User', 'deleteProduct', `Deleted product: ${target.name} (${id})`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products/${encodeURIComponent(id)}`, 'DELETE');
  }

  public adjustInventory(id: string, delta: number, reason: string) {
    const orgId = this.state.currentOrg.id;
    const product = this.state.products.find((p) => p.id === id);
    if (product) {
      product.stockQuantity = Math.max(0, product.stockQuantity + delta);
      this.logAction('User', 'adjustInventory', `Adjusted inventory for ${product.name} by ${delta} (${reason})`);
      this.saveState();
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products/${encodeURIComponent(id)}`, 'PUT', product);
    }
  }

  // --- Customers (CRM) ---
  public addCustomer(cust: Omit<CustomerProfile, 'id' | 'organizationId' | 'createdAt'>) {
    const orgId = this.state.currentOrg.id;
    const newCust: CustomerProfile = {
      ...cust,
      id: `cust_${Date.now()}`,
      organizationId: orgId,
      createdAt: new Date().toISOString(),
    };
    this.state.customers.unshift(newCust);
    this.logAction('User', 'addCustomer', `Added customer: ${newCust.name}`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/customers`, 'POST', newCust);
    return newCust;
  }

  public updateCustomer(id: string, updates: Partial<CustomerProfile>) {
    const orgId = this.state.currentOrg.id;
    let updatedCustomer: CustomerProfile | undefined;
    this.state.customers = this.state.customers.map((c) => {
      if (c.id === id) {
        updatedCustomer = { ...c, ...updates, organizationId: orgId };
        return updatedCustomer;
      }
      return c;
    });
    if (updatedCustomer) {
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/customers/${encodeURIComponent(id)}`, 'PUT', updatedCustomer);
    }
    this.saveState();
  }

  public deleteCustomer(id: string) {
    const orgId = this.state.currentOrg.id;
    const target = this.state.customers.find((c) => c.id === id);
    if (!target) return;
    this.state.customers = this.state.customers.filter((c) => c.id !== id);
    this.logAction('User', 'deleteCustomer', `Deleted customer: ${target.name} (${id})`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/customers/${encodeURIComponent(id)}`, 'DELETE');
  }

  public addCustomerNote(customerId: string, noteText: string) {
    const orgId = this.state.currentOrg.id;
    const customer = this.state.customers.find((c) => c.id === customerId);
    if (customer) {
      customer.notes.push(noteText);
      this.logAction('AI Agent', 'addCustomerNote', `Added note to customer ${customer.name}: ${noteText}`);
      this.saveState();
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/customers/${encodeURIComponent(customerId)}`, 'PUT', customer);
    }
  }

  // --- Conversations & Messages ---
  public sendMessage(conversationId: string, sender: 'customer' | 'ai' | 'agent', text: string, senderName?: string, metadata?: any) {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    const channel = conv?.channel || (conversationId.startsWith('conv_tg_') ? 'telegram' : 'web_chat');

    const message: Message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      conversationId,
      sender,
      senderName,
      text,
      channel,
      metadata,
      createdAt: new Date().toISOString(),
    };

    this.state.messages.push(message);

    // Update conversation last message & timestamp
    if (conv) {
      conv.lastMessageText = text;
      conv.updatedAt = message.createdAt;
      conv.unread = sender === 'customer';
    }

    this.saveState();

    const cust = this.state.customers.find((c) => c.id === conv?.customerId);
    const custName = cust?.name || senderName || 'Customer';
    const orgId = this.state.currentOrg.id;

    // Persist conversation + message atomically via server API (FK-safe)
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/messages`, 'POST', {
      conversationId,
      customerId: conv?.customerId || 'cust_anon',
      customerName: custName,
      sender,
      senderName,
      text,
      channel,
      metadata,
    });

    return message;
  }

  private mergeById<T extends { id: string }>(localItems: T[], remoteItems: T[]): T[] {
    const map = new Map<string, T>();
    for (const item of localItems) map.set(item.id, item);
    for (const item of remoteItems) map.set(item.id, item);
    return Array.from(map.values());
  }

  public async refreshInboxFromSupabase(orgId?: string): Promise<{ ok: boolean; syncedCount: number }> {
    const targetOrgId = orgId || this.state.currentOrg?.id;
    if (!targetOrgId) return { ok: false, syncedCount: 0 };
    const url = this.getApiUrl(`/api/orgs/${encodeURIComponent(targetOrgId)}/inbox`);
    if (!url) return { ok: false, syncedCount: 0 };

    try {
      const headers = await this.getAuthHeaders();
      const res = await fetch(url, { method: 'GET', headers });
      if (!res.ok) return { ok: false, syncedCount: 0 };
      const data = await res.json();
      if (targetOrgId !== this.state.currentOrg?.id) return { ok: false, syncedCount: 0 };

      const remoteConvs: Conversation[] = Array.isArray(data.conversations) ? data.conversations : [];
      const remoteMsgs: Message[] = Array.isArray(data.messages) ? data.messages : [];
      const remoteCustomers: CustomerProfile[] = Array.isArray(data.customers) ? data.customers : [];
      const remoteOrders: Order[] = Array.isArray(data.orders) ? data.orders : [];

      if (remoteConvs.length > 0) {
        this.state.conversations = this.mergeById(this.state.conversations, remoteConvs).sort(
          (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
        );
      }
      if (remoteCustomers.length > 0) {
        this.state.customers = this.mergeById(this.state.customers, remoteCustomers);
      }
      if (remoteOrders.length > 0) {
        this.state.orders = this.mergeById(this.state.orders, remoteOrders).sort(
          (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
      }
      if (remoteMsgs.length > 0) {
        // Deduplicate remote messages against local optimistic entries using conversation+sender+text+close timestamp
        const merged = [...this.state.messages];
        for (const r of remoteMsgs) {
          const exists = merged.some(
            (l) =>
              l.id === r.id ||
              (l.conversationId === r.conversationId &&
                l.sender === r.sender &&
                l.text === r.text &&
                Math.abs(new Date(l.createdAt).getTime() - new Date(r.createdAt).getTime()) < 15000)
          );
          if (!exists) merged.push(r);
        }
        merged.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        this.state.messages = merged;
      }

      if (remoteConvs.length > 0 || remoteMsgs.length > 0 || remoteCustomers.length > 0 || remoteOrders.length > 0) {
        this.saveState();
      }

      return { ok: true, syncedCount: remoteConvs.length + remoteMsgs.length };
    } catch (err) {
      console.warn('[Inbox Live Sync Warning]:', err);
      return { ok: false, syncedCount: 0 };
    }
  }

  public async sendHumanAgentReply(
    conversationId: string,
    text: string
  ): Promise<{ ok: boolean; deliveredToTelegram?: boolean; telegramError?: string; error?: string }> {
    const targetOrgId = this.state.currentOrg?.id;
    if (!targetOrgId) return { ok: false, error: 'No active organization.' };
    const cleanText = text.trim();
    if (!cleanText) return { ok: false, error: 'Reply text cannot be empty.' };

    const conv = this.state.conversations.find((c) => c.id === conversationId);
    const cust = this.state.customers.find((c) => c.id === conv?.customerId);
    const senderName = this.state.user?.fullName || 'Store Agent';
    const channel = conv?.channel || (conversationId.startsWith('conv_tg_') ? 'telegram' : 'web_chat');

    // Optimistically update local inbox state
    const localMsg: Message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      conversationId,
      sender: 'agent',
      senderName,
      text: cleanText,
      channel,
      createdAt: new Date().toISOString(),
    };
    this.state.messages.push(localMsg);
    if (conv) {
      conv.lastMessageText = cleanText;
      conv.updatedAt = localMsg.createdAt;
      conv.unread = false;
    }
    this.saveState();

    const url = this.getApiUrl(`/api/orgs/${encodeURIComponent(targetOrgId)}/inbox/reply`);
    if (!url) return { ok: false, error: 'API endpoint unavailable.' };

    try {
      const headers = await this.getAuthHeaders();
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          conversationId,
          text: cleanText,
          senderName,
          channel,
          customerId: conv?.customerId || 'cust_anon',
          customerName: cust?.name || 'Customer',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || data.message || 'Failed to send reply.' };
      }
      this.logAction(senderName, 'sendAgentReply', `Sent reply on ${channel} to ${cust?.name || conversationId}`);
      return {
        ok: true,
        deliveredToTelegram: Boolean(data.deliveredToTelegram),
        telegramError: data.telegramError,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Network error while sending reply.' };
    }
  }

  // --- Orders ---
  public createDraftOrder(orderData: Omit<Order, 'id' | 'organizationId' | 'createdAt'>): Order {
    const orgId = this.state.currentOrg.id;
    const newOrder: Order = {
      ...orderData,
      id: `ord_${Math.floor(1000 + Math.random() * 9000)}`,
      organizationId: orgId,
      createdAt: new Date().toISOString(),
    };

    this.state.orders.unshift(newOrder);

    // Reserve stock
    newOrder.items.forEach((item) => {
      const prod = this.state.products.find((p) => p.id === item.productId);
      if (prod) {
        prod.reservedQuantity += item.quantity;
        void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products/${encodeURIComponent(prod.id)}`, 'PUT', prod);
      }
    });

    this.logAction('AI Sales Agent', 'createDraftOrder', `Created draft order ${newOrder.id} for ${newOrder.customerName} in ${this.state.currentOrg.name}`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/orders`, 'POST', newOrder);
    return newOrder;
  }

  public updateOrderStatus(orderId: string, newStatus: OrderStatus) {
    const orgId = this.state.currentOrg.id;
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;

    const oldStatus = order.status;
    order.status = newStatus;

    // Deduct stock upon confirmation
    if ((oldStatus === 'draft' || oldStatus === 'awaiting_confirmation') && (newStatus === 'confirmed' || newStatus === 'processing')) {
      order.items.forEach((item) => {
        const prod = this.state.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.reservedQuantity = Math.max(0, prod.reservedQuantity - item.quantity);
          prod.stockQuantity = Math.max(0, prod.stockQuantity - item.quantity);
          void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products/${encodeURIComponent(prod.id)}`, 'PUT', prod);
        }
      });

      // Update customer total spending & lifetime value
      const customer = this.state.customers.find((c) => c.id === order.customerId);
      if (customer) {
        customer.totalOrders += 1;
        customer.totalSpentMMK += order.totalMMK;
        customer.averageOrderValueMMK = Math.round(customer.totalSpentMMK / customer.totalOrders);
        customer.lifecycleStage = customer.totalOrders > 1 ? 'repeat' : 'customer';
        void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/customers/${encodeURIComponent(customer.id)}`, 'PUT', customer);
      }
    } else if (newStatus === 'cancelled' || newStatus === 'refunded') {
      // Release reservation if cancelled from draft
      if (oldStatus === 'draft' || oldStatus === 'awaiting_confirmation') {
        order.items.forEach((item) => {
          const prod = this.state.products.find((p) => p.id === item.productId);
          if (prod) {
            prod.reservedQuantity = Math.max(0, prod.reservedQuantity - item.quantity);
            void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/products/${encodeURIComponent(prod.id)}`, 'PUT', prod);
          }
        });
      }
    }

    this.logAction('User', 'updateOrderStatus', `Changed Order ${order.id} status from ${oldStatus} to ${newStatus}`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/orders/${encodeURIComponent(orderId)}`, 'PUT', order);
  }

  public deleteOrder(orderId: string) {
    const orgId = this.state.currentOrg.id;
    const target = this.state.orders.find((o) => o.id === orderId);
    if (!target) return;
    this.state.orders = this.state.orders.filter((o) => o.id !== orderId);
    this.logAction('User', 'deleteOrder', `Deleted order ${orderId}`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/orders/${encodeURIComponent(orderId)}`, 'DELETE');
  }

  // --- Campaigns & Posts ---
  public addCampaign(campaign: Omit<Campaign, 'id' | 'organizationId' | 'createdAt'>): Campaign {
    const orgId = this.state.currentOrg.id;
    const newCamp: Campaign = {
      ...campaign,
      id: `camp_${Date.now()}`,
      organizationId: orgId,
      createdAt: new Date().toISOString(),
    };
    this.state.campaigns.unshift(newCamp);

    // Auto-create scheduled posts using real poster/product media & sync to Supabase via API
    const primaryProduct = this.state.products.find((p) => campaign.recommendedProductIds?.includes(p.id));
    const postImageUrl = campaign.creativeBrief?.generatedPosterUrl || primaryProduct?.imageUrl || undefined;
    const enabledChannels = new Set(campaign.channels || ['facebook', 'instagram', 'telegram']);
    const baseTs = Date.now();

    if (enabledChannels.has('facebook') && campaign.content.facebookCopy) {
      const fbPost: ScheduledPost = {
        id: `post_${baseTs}_fb`,
        organizationId: orgId,
        campaignId: newCamp.id,
        channel: 'facebook',
        content: campaign.content.facebookCopy,
        imageUrl: postImageUrl,
        scheduledAt: campaign.startDate,
        status: newCamp.status === 'awaiting_approval' ? 'draft' : 'scheduled',
      };
      this.state.scheduledPosts.push(fbPost);
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/scheduled-posts`, 'POST', fbPost);
    }

    if (enabledChannels.has('instagram') && campaign.content.instagramCaption) {
      const igPost: ScheduledPost = {
        id: `post_${baseTs + 1}_ig`,
        organizationId: orgId,
        campaignId: newCamp.id,
        channel: 'instagram',
        content: campaign.content.instagramCaption,
        imageUrl: postImageUrl,
        scheduledAt: campaign.startDate,
        status: newCamp.status === 'awaiting_approval' ? 'draft' : 'scheduled',
      };
      this.state.scheduledPosts.push(igPost);
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/scheduled-posts`, 'POST', igPost);
    }

    if (enabledChannels.has('telegram') && campaign.content.telegramCopy) {
      const tgPost: ScheduledPost = {
        id: `post_${baseTs + 2}_tg`,
        organizationId: orgId,
        campaignId: newCamp.id,
        channel: 'telegram',
        content: campaign.content.telegramCopy,
        imageUrl: postImageUrl,
        scheduledAt: campaign.startDate,
        status: newCamp.status === 'awaiting_approval' ? 'draft' : 'scheduled',
      };
      this.state.scheduledPosts.push(tgPost);
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/scheduled-posts`, 'POST', tgPost);
    }

    this.logAction('Campaign Autopilot', 'addCampaign', `Generated campaign "${newCamp.title}" with $${newCamp.budgetUSD} budget`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/campaigns`, 'POST', newCamp);
    return newCamp;
  }

  public updateCampaignStatus(id: string, status: CampaignStatus) {
    const orgId = this.state.currentOrg.id;
    const camp = this.state.campaigns.find((c) => c.id === id);
    if (camp) {
      camp.status = status;
      this.logAction('User', 'updateCampaignStatus', `Updated campaign "${camp.title}" status to ${status}`);
      this.saveState();
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/campaigns/${encodeURIComponent(id)}`, 'PUT', camp);
    }
  }

  public deleteCampaign(id: string) {
    const orgId = this.state.currentOrg.id;
    const target = this.state.campaigns.find((c) => c.id === id);
    if (!target) return;
    this.state.campaigns = this.state.campaigns.filter((c) => c.id !== id);
    this.logAction('User', 'deleteCampaign', `Deleted campaign "${target.title}"`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/campaigns/${encodeURIComponent(id)}`, 'DELETE');
  }

  public addScheduledPost(post: Omit<ScheduledPost, 'id' | 'organizationId'>): ScheduledPost {
    const orgId = this.state.currentOrg.id;
    const newPost: ScheduledPost = {
      ...post,
      id: `post_${Date.now()}`,
      organizationId: orgId,
    };
    this.state.scheduledPosts.push(newPost);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/scheduled-posts`, 'POST', newPost);
    return newPost;
  }

  public updateScheduledPost(id: string, updates: Partial<ScheduledPost>) {
    const orgId = this.state.currentOrg.id;
    let updated: ScheduledPost | undefined;
    this.state.scheduledPosts = this.state.scheduledPosts.map((p) => {
      if (p.id === id) {
        updated = { ...p, ...updates, organizationId: orgId };
        return updated;
      }
      return p;
    });
    if (updated) {
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/scheduled-posts/${encodeURIComponent(id)}`, 'PUT', updated);
    }
    this.saveState();
  }

  public deleteScheduledPost(id: string) {
    const orgId = this.state.currentOrg.id;
    this.state.scheduledPosts = this.state.scheduledPosts.filter((p) => p.id !== id);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/scheduled-posts/${encodeURIComponent(id)}`, 'DELETE');
  }

  // --- Approvals ---
  public handleApproval(approvalId: string, status: 'approved' | 'rejected', notes?: string) {
    const orgId = this.state.currentOrg.id;
    const req = this.state.approvals.find((a) => a.id === approvalId);
    if (!req) return;

    req.status = status;
    req.reviewedBy = this.state.user.fullName;
    req.decisionNotes = notes || (status === 'approved' ? 'Approved by organization owner' : 'Rejected by owner');
    req.decidedAt = new Date().toISOString();

    if (status === 'approved' && req.type === 'publish_campaign') {
      const campId = req.payload?.campaignId;
      if (campId) {
        this.updateCampaignStatus(campId, 'approved');
        this.state.scheduledPosts
          .filter((p) => p.campaignId === campId && p.status === 'draft')
          .forEach((p) => this.updateScheduledPost(p.id, { status: 'scheduled' }));
      }
    } else if (status === 'approved' && req.type === 'apply_discount') {
      const custId = req.payload?.customerId;
      if (custId) {
        this.addCustomerNote(custId, `Approved ${req.payload?.discountMMK} MMK discount promo code.`);
      }
    }

    this.logAction('User', 'handleApproval', `${status.toUpperCase()} approval request: ${req.title}`);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/approvals/${encodeURIComponent(approvalId)}`, 'PUT', req);
  }

  public createApprovalRequest(request: Omit<ApprovalRequest, 'id' | 'organizationId' | 'createdAt' | 'status'>) {
    const orgId = this.state.currentOrg.id;
    const newReq: ApprovalRequest = {
      ...request,
      id: `appr_${Date.now()}`,
      organizationId: orgId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.state.approvals.unshift(newReq);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/approvals`, 'POST', newReq);
    return newReq;
  }

  // --- Recommendations ---
  public dismissRecommendation(id: string) {
    const orgId = this.state.currentOrg.id;
    const rec = this.state.recommendations.find((r) => r.id === id);
    if (rec) {
      rec.dismissed = true;
      this.saveState();
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/recommendations/${encodeURIComponent(id)}`, 'PUT', rec);
    }
  }

  // --- Knowledge Docs ---
  public saveKnowledgeDoc(doc: Omit<KnowledgeDoc, 'id' | 'organizationId' | 'updatedAt'> & { id?: string }) {
    const orgId = this.state.currentOrg.id;
    const id = doc.id || `know_${Date.now()}`;
    const savedDoc: KnowledgeDoc = {
      id,
      organizationId: orgId,
      category: doc.category,
      title: doc.title,
      content: doc.content,
      updatedAt: new Date().toISOString(),
    };
    const idx = this.state.knowledgeDocs.findIndex((d) => d.id === id);
    if (idx === -1) {
      this.state.knowledgeDocs.unshift(savedDoc);
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/knowledge-docs`, 'POST', savedDoc);
    } else {
      this.state.knowledgeDocs[idx] = savedDoc;
      void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/knowledge-docs/${encodeURIComponent(id)}`, 'PUT', savedDoc);
    }
    this.saveState();
    return savedDoc;
  }

  public deleteKnowledgeDoc(id: string) {
    const orgId = this.state.currentOrg.id;
    this.state.knowledgeDocs = this.state.knowledgeDocs.filter((d) => d.id !== id);
    this.saveState();
    void this.apiRequest(`/api/orgs/${encodeURIComponent(orgId)}/knowledge-docs/${encodeURIComponent(id)}`, 'DELETE');
  }

  // --- Organization Settings (Social Media, Branding, Telegram) ---
  private async getAuthHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.state.user?.id) {
      headers['x-user-id'] = this.state.user.id;
    }
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }
    } catch {
      // Optional Supabase session token
    }
    return headers;
  }

  private applySocialMediaToOrg(orgId: string, socialMedia: SocialMediaSettings) {
    const updateOrg = (o: Organization): Organization =>
      o.id === orgId
        ? {
            ...o,
            settings: {
              ...(o.settings || {}),
              socialMedia: {
                ...socialMedia,
              },
            },
          }
        : o;

    if (this.state.currentOrg.id === orgId) {
      this.state.currentOrg = updateOrg(this.state.currentOrg);
    }
    this.state.knownOrganizations = this.state.knownOrganizations.map(updateOrg);
    this.saveState();
  }

  private getApiUrl(path: string): string | null {
    if (typeof window === 'undefined' || !window.location?.origin) {
      return null;
    }
    const origin = window.location.origin;
    if (!origin.startsWith('http://') && !origin.startsWith('https://')) {
      return null;
    }
    return `${origin}${path}`;
  }

  public async hydrateOrganizationSettings(orgId?: string): Promise<SocialMediaSettings | null> {
    const targetOrgId = orgId || this.state.currentOrg?.id;
    if (!targetOrgId) return null;
    const url = this.getApiUrl(`/api/orgs/${encodeURIComponent(targetOrgId)}/settings`);
    if (!url) return null;
    try {
      const headers = await this.getAuthHeaders();
      const res = await fetch(url, {
        method: 'GET',
        headers,
      });
      if (!res.ok) return null;
      const data = await res.json();
      const socialMedia = data?.settings?.socialMedia as SocialMediaSettings | undefined;
      if (socialMedia) {
        this.applySocialMediaToOrg(targetOrgId, socialMedia);
        return socialMedia;
      }
    } catch (err) {
      console.warn('[Hydrate Org Settings Notice]:', err);
    }
    return null;
  }

  public updateOrganizationSettings(settingsUpdate: Partial<NonNullable<Organization['settings']>>) {
    const current = this.state.currentOrg;
    const updatedSettings = {
      ...(current.settings || {}),
      ...settingsUpdate,
      socialMedia: settingsUpdate.socialMedia
        ? {
            ...(current.settings?.socialMedia || {}),
            ...settingsUpdate.socialMedia,
          }
        : current.settings?.socialMedia,
    };
    const updatedOrg: Organization = {
      ...current,
      settings: updatedSettings,
    };
    this.state.currentOrg = updatedOrg;
    this.addKnownOrganization(updatedOrg);
    this.saveState();
  }

  public async saveSocialMedia(
    socialMedia: Partial<Record<SocialPlatform, string>>
  ): Promise<{
    ok: boolean;
    settings?: SocialMediaSettings;
    fieldErrors?: Partial<Record<SocialPlatform, string>>;
    error?: string;
  }> {
    const targetOrgId = this.state.currentOrg?.id;
    if (!targetOrgId) return { ok: false, error: 'No active organization.' };
    const url = this.getApiUrl(`/api/orgs/${encodeURIComponent(targetOrgId)}/settings`);
    if (!url) return { ok: false, error: 'API endpoint unavailable in current environment.' };

    try {
      const headers = await this.getAuthHeaders();
      const res = await fetch(url, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ socialMedia }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          fieldErrors: data.fieldErrors,
          error: data.message || data.error || 'Failed to save social media links.',
        };
      }

      const savedSocial = (data?.settings?.socialMedia || {}) as SocialMediaSettings;
      this.applySocialMediaToOrg(targetOrgId, savedSocial);
      this.logAction('Owner', 'updateSocialMedia', `Updated social media pages for ${this.state.currentOrg.name}`);
      return { ok: true, settings: savedSocial };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Network error while saving social media links.',
      };
    }
  }

  public async verifySocialMediaLinks(
    platform?: SocialPlatform,
    url?: string,
    socialMedia?: Partial<Record<SocialPlatform, string>>
  ): Promise<{
    ok: boolean;
    results?: Partial<Record<SocialPlatform, { url: string; handle: string; verification: SocialMediaVerification }>>;
    settings?: SocialMediaSettings;
    error?: string;
  }> {
    const targetOrgId = this.state.currentOrg?.id;
    if (!targetOrgId) return { ok: false, error: 'No active organization.' };
    const endpoint = this.getApiUrl(`/api/orgs/${encodeURIComponent(targetOrgId)}/social-media/verify`);
    if (!endpoint) return { ok: false, error: 'API endpoint unavailable in current environment.' };

    try {
      const headers = await this.getAuthHeaders();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ platform, url, socialMedia }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error: data.message || data.error || 'Failed to verify social media links.',
        };
      }

      const savedSocial = (data?.settings?.socialMedia || {}) as SocialMediaSettings;
      this.applySocialMediaToOrg(targetOrgId, savedSocial);
      return {
        ok: true,
        results: data.results || {},
        settings: savedSocial,
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Network error while verifying social media links.',
      };
    }
  }
}

export const store = new StoreService();

export function useAppStore() {
  const [state, setState] = useState<AppState>(store.getState());

  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      setState({ ...store.getState() });
    });
    return unsubscribe;
  }, []);

  return {
    state,
    resetDemoData: () => store.resetDemoData(),
    setLanguage: (lang: 'en' | 'my') => store.setLanguage(lang),
    setRole: (role: UserProfile['role']) => store.setRole(role),
    switchOrganization: (org: Organization, customUserId?: string) => store.switchOrganization(org, customUserId),
    addKnownOrganization: (org: Organization) => store.addKnownOrganization(org),
    addProduct: (p: Parameters<typeof store.addProduct>[0]) => store.addProduct(p),
    updateProduct: (id: string, updates: Parameters<typeof store.updateProduct>[1]) => store.updateProduct(id, updates),
    deleteProduct: (id: string) => store.deleteProduct(id),
    adjustInventory: (id: string, delta: number, reason: string) => store.adjustInventory(id, delta, reason),
    addCustomer: (c: Parameters<typeof store.addCustomer>[0]) => store.addCustomer(c),
    updateCustomer: (id: string, updates: Parameters<typeof store.updateCustomer>[1]) => store.updateCustomer(id, updates),
    deleteCustomer: (id: string) => store.deleteCustomer(id),
    addCustomerNote: (id: string, note: string) => store.addCustomerNote(id, note),
    sendMessage: (...args: Parameters<typeof store.sendMessage>) => store.sendMessage(...args),
    refreshInboxFromSupabase: (orgId?: string) => store.refreshInboxFromSupabase(orgId),
    refreshOrgDataFromSupabase: (orgId?: string) => store.refreshOrgDataFromSupabase(orgId),
    sendHumanAgentReply: (conversationId: string, text: string) => store.sendHumanAgentReply(conversationId, text),
    createDraftOrder: (data: Parameters<typeof store.createDraftOrder>[0]) => store.createDraftOrder(data),
    updateOrderStatus: (id: string, status: OrderStatus) => store.updateOrderStatus(id, status),
    deleteOrder: (id: string) => store.deleteOrder(id),
    addCampaign: (c: Parameters<typeof store.addCampaign>[0]) => store.addCampaign(c),
    updateCampaignStatus: (id: string, status: CampaignStatus) => store.updateCampaignStatus(id, status),
    deleteCampaign: (id: string) => store.deleteCampaign(id),
    addScheduledPost: (post: Parameters<typeof store.addScheduledPost>[0]) => store.addScheduledPost(post),
    updateScheduledPost: (id: string, updates: Parameters<typeof store.updateScheduledPost>[1]) =>
      store.updateScheduledPost(id, updates),
    deleteScheduledPost: (id: string) => store.deleteScheduledPost(id),
    handleApproval: (id: string, status: 'approved' | 'rejected', notes?: string) => store.handleApproval(id, status, notes),
    createApprovalRequest: (req: Parameters<typeof store.createApprovalRequest>[0]) => store.createApprovalRequest(req),
    dismissRecommendation: (id: string) => store.dismissRecommendation(id),
    saveKnowledgeDoc: (doc: Parameters<typeof store.saveKnowledgeDoc>[0]) => store.saveKnowledgeDoc(doc),
    deleteKnowledgeDoc: (id: string) => store.deleteKnowledgeDoc(id),
    logAction: (actor: string, action: string, details: string) => store.logAction(actor, action, details),
    updateOrganizationSettings: (settingsUpdate: Parameters<typeof store.updateOrganizationSettings>[0]) =>
      store.updateOrganizationSettings(settingsUpdate),
    hydrateOrganizationSettings: (orgId?: string) => store.hydrateOrganizationSettings(orgId),
    saveSocialMedia: (socialMedia: Parameters<typeof store.saveSocialMedia>[0]) =>
      store.saveSocialMedia(socialMedia),
    verifySocialMediaLinks: (
      platform?: SocialPlatform,
      url?: string,
      socialMedia?: Partial<Record<SocialPlatform, string>>
    ) => store.verifySocialMediaLinks(platform, url, socialMedia),
  };
}
