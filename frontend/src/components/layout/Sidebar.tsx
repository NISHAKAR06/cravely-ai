import {
  Clock,
  Heart,
  History,
  Home,
  MessageSquarePlus,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import type { NavPage } from '../../types';
import { BrandMark } from '../BrandMark';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  onNewChat: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; Icon: typeof Home }> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'chat', label: 'Genie Chat', Icon: Sparkles },
  { id: 'history', label: 'Chat History', Icon: History },
  { id: 'restaurants', label: 'Restaurants', Icon: Store },
  { id: 'orders', label: 'My Orders', Icon: Clock },
  { id: 'favourites', label: 'Favourites', Icon: Heart },
  { id: 'profile', label: 'My Profile', Icon: User },
];

export function Sidebar({
  activePage,
  onNavigate,
  onNewChat,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="h-full flex flex-col bg-[#f8fafd] border-r border-[#e0e3e7] w-60 p-3.5 shrink-0">
      <div className="flex items-center justify-between px-1.5 mb-5">
        <div className="flex items-center gap-2.5">
          <BrandMark size="sm" />
          <span className="text-[15px] font-semibold tracking-tight text-[#1f1f1f]">Cravely</span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden p-1.5 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          onNewChat();
          onCloseMobile();
        }}
        className="w-full mb-4 flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium shadow-sm transition cursor-pointer"
      >
        <MessageSquarePlus className="h-4 w-4" />
        New Chat
      </button>

      <nav className="flex-1 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onNavigate(id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-full text-xs font-medium transition cursor-pointer ${
                active
                  ? 'bg-[#e8eef7] text-[#07327c]'
                  : 'text-[#5f6368] hover:bg-[#f0f4f9] hover:text-[#1f1f1f]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#0d55d4]' : ''}`} />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      <div className="hidden md:block h-full">{navContent}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="fixed inset-0 bg-[#1f1f1f]/30" onClick={onCloseMobile} />
          <div className="relative z-50 h-full shadow-xl">{navContent}</div>
        </div>
      )}
    </>
  );
}

