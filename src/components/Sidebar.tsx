import React from 'react';
import {
  LayoutDashboard,
  CandlestickChart,
  BarChart3,
  Cpu,
  MessageCircle,
  Wallet,
  Award,
  Users,
  Workflow,
  PieChart,
  ShieldCheck,
  Settings,
  HelpCircle,
  Store,
  LockKeyhole,
  X,
} from 'lucide-react';
import type { NavPage } from '../types';

export const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'trade', label: 'Trade & Exchange', icon: CandlestickChart },
  { id: 'bi', label: 'Business Intelligence', icon: BarChart3 },
  { id: 'leadpulse', label: 'LeadPulse21 AI', icon: Cpu },
  { id: 'whatsapp', label: 'WhatsApp Hub', icon: MessageCircle },
  { id: 'wallet', label: 'Wallet & Payments', icon: Wallet },
  { id: 'points', label: 'Points & Rewards', icon: Award },
  { id: 'crm', label: 'CRM & Customers', icon: Users },
  { id: 'storefront', label: 'Storefront & Qatom', icon: Store },
  { id: 'automation', label: 'Automation', icon: Workflow },
  { id: 'analytics', label: 'Analytics & Reports', icon: PieChart },
  { id: 'security', label: 'Security & Access', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help & Support', icon: HelpCircle },
];

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  unreadChats: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  unreadChats,
}) => {
  React.useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const content = (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-white/10 bg-[#111111]/95 backdrop-blur-xl">
      {/* Brand Lockup */}
      <div className="px-4 pt-4 pb-3 border-b border-white/10">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0d6efd]">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor">
                <path d="M6.5 4.2a1.2 1.2 0 0 1 1.82-1.02l11.2 6.8a1.2 1.2 0 0 1 0 2.04l-11.2 6.8A1.2 1.2 0 0 1 6.5 17.8V4.2Z" />
              </svg>
            </div>
            <div>
              <div className="font-heading text-[17px] font-extrabold tracking-tight text-white leading-none">
                PLAYBEAT
              </div>
              <div className="mt-1 text-[9.5px] font-semibold tracking-[0.16em] text-slate-300 uppercase">
                GLOBAL ECOSYSTEM
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2.5 text-[9.5px] font-bold tracking-[0.11em] text-sky-400 uppercase">
          EVERYTHING DIGITAL. ONE PLATFORM.
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition-all ${
                active
                  ? 'bg-[#0d6efd] text-white ring-1 ring-white/20'
                  : 'text-slate-300/90 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-white' : 'text-slate-400 group-hover:text-sky-300'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'whatsapp' && unreadChats > 0 && (
                <span
                  className={`font-mono-num ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {unreadChats}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-2.5">
        <form method="post" action="/logout">
          <button
            type="submit"
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-400 transition-colors hover:bg-sky-400/10 hover:text-white"
          >
            <LockKeyhole className="h-4 w-4" />
            Lock workspace
          </button>
        </form>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-screen sticky top-0">{content}</div>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
