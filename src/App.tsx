import React, { useState } from 'react';
import { Header } from './components/Header';
import { SidebarNav, NavTab } from './components/SidebarNav';
import { OverviewDashboard } from './components/OverviewDashboard';
import { UnifiedInbox } from './components/UnifiedInbox';
import { CustomerCRM } from './components/CustomerCRM';
import { ProductInventory } from './components/ProductInventory';
import { OrderManagement } from './components/OrderManagement';
import { CampaignAutopilot } from './components/CampaignAutopilot';
import { ContentCalendar } from './components/ContentCalendar';
import { ApprovalCenter } from './components/ApprovalCenter';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { SettingsPanel } from './components/SettingsPanel';
import { ChannelSimulator } from './components/ChannelSimulator';
import { AICopilotDrawer } from './components/AICopilotDrawer';
import { OnboardingWizard } from './components/OnboardingWizard';
import { CustomerChatWidget } from './components/CustomerChatWidget';
import { KnowledgeBase } from './components/KnowledgeBase';
import { AuthModal } from './components/AuthModal';
import { useAppStore } from './services/store';
import { ShieldAlert, ArrowLeft, LogIn } from 'lucide-react';
import { DEMO_ORGANIZATION } from './data/seedData';

export default function App() {
  const { state, switchOrganization } = useAppStore();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  if (showOnboarding) {
    return <OnboardingWizard onComplete={() => setShowOnboarding(false)} />;
  }

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
  };

  return (
    <div className="h-screen w-screen bg-[#FAF8F5] text-[#222222] flex flex-col font-sans overflow-hidden selection:bg-[#C5A880]/30 selection:text-[#222222] relative">
      {/* Top Header */}
      <Header
        onOpenCopilot={() => setIsCopilotOpen(true)}
        onNavigateTab={(tab) => handleSelectTab(tab as NavTab)}
        onOpenAuth={() => setIsAuthOpen(true)}
      />

      {/* Main Container with Sticky/Fixed Left Sidebar */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Sticky/Fixed Sidebar */}
        <SidebarNav
          activeTab={activeTab}
          setActiveTab={handleSelectTab}
          onOpenCopilot={() => setIsCopilotOpen(true)}
        />

        {/* Scrollable Main Workspace */}
        <main className="flex-1 overflow-y-auto min-w-0 p-2 sm:p-4">
          {state.accessDenied ? (
            <div className="max-w-2xl mx-auto my-12 p-6 neu-flat rounded-2xl border border-rose-300/40 text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-rose-100 flex items-center justify-center text-rose-600">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-rose-900">Tenant Access Restricted (RLS Enforced)</h2>
              <p className="text-sm text-slate-600">
                {state.accessErrorMessage ||
                  `You do not have authorization to view the catalog, orders, or customer records for "${state.currentOrg.name}". Tenant isolation ensures Shop A cannot see Shop B’s private data.`}
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => switchOrganization(DEMO_ORGANIZATION)}
                  className="neu-button px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 text-slate-700 hover:text-black"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Switch to Demo Store</span>
                </button>
                <button
                  onClick={() => setIsAuthOpen(true)}
                  className="neu-gold text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Log in as Store Member</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewDashboard
                  onNavigateTab={(tab) => handleSelectTab(tab as NavTab)}
                />
              )}
              {activeTab === 'inbox' && <UnifiedInbox onNavigateTab={(tab) => handleSelectTab(tab as NavTab)} />}
              {(activeTab === 'crm' || activeTab === 'customers') && <CustomerCRM />}
              {activeTab === 'products' && <ProductInventory />}
              {activeTab === 'orders' && <OrderManagement />}
              {activeTab === 'campaigns' && <CampaignAutopilot onNavigateTab={(tab) => handleSelectTab(tab as NavTab)} />}
              {activeTab === 'calendar' && <ContentCalendar />}
              {activeTab === 'approvals' && <ApprovalCenter />}
              {activeTab === 'knowledge' && <KnowledgeBase />}
              {activeTab === 'analytics' && <AnalyticsDashboard />}
              {activeTab === 'simulator' && <ChannelSimulator />}
              {activeTab === 'settings' && <SettingsPanel onNavigateTab={(tab) => handleSelectTab(tab as NavTab)} />}
            </>
          )}
        </main>
      </div>

      {/* Slide-over Business Copilot Drawer */}
      <AICopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        onNavigateTab={(tab) => handleSelectTab(tab as NavTab)}
      />

      {/* Floating Live Customer Chat Widget */}
      <CustomerChatWidget />

      {/* Primary Root Level Auth Modal */}
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </div>
  );
}
