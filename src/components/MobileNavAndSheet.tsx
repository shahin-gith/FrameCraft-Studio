import React from 'react';
import {
  Download,
  Eraser,
  Layers,
  LayoutGrid,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { MobileSheetTab } from '../types/editor';

interface MobileBottomNavProps {
  activeTab: MobileSheetTab;
  onSelectTab: (tab: Exclude<MobileSheetTab, null>) => void;
}

const TABS: {
  id: Exclude<MobileSheetTab, null>;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'presets', label: 'Templates', Icon: LayoutGrid },
  { id: 'card', label: 'Card', Icon: Layers },
  { id: 'removebg', label: 'Remove BG', Icon: Eraser },
  { id: 'adjust', label: 'Pro Edit', Icon: SlidersHorizontal },
  { id: 'save', label: 'Save', Icon: Download },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Mobile editing tools"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] bg-slate-900/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-5 items-center px-1"
    >
      {TABS.map(({ id, label, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            aria-pressed={active}
            className={`flex flex-col items-center justify-center min-h-[46px] rounded-lg transition-colors ${
              active
                ? 'text-indigo-400'
                : 'text-slate-400 hover:text-slate-200 active:text-white'
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            <span className="mt-0.5 text-[11px] font-medium tracking-tight whitespace-nowrap">
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};

interface MobileBottomSheetProps {
  activeTab: MobileSheetTab;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  activeTab,
  title,
  onClose,
  children,
}) => {
  if (!activeTab) return null;

  return (
    <div className="lg:hidden fixed inset-x-0 bottom-[60px] top-[52px] z-30 pointer-events-none flex flex-col justify-end">
      <div
        onClick={onClose}
        aria-hidden="true"
        className="flex-1 pointer-events-auto bg-slate-950/35"
      />

      <div
        role="dialog"
        aria-label={title}
        className="pointer-events-auto flex flex-col max-h-[58dvh] rounded-t-2xl border-t border-slate-700/80 bg-slate-900/98 backdrop-blur-md shadow-2xl"
      >
        <div className="shrink-0 flex items-center justify-between px-4 pt-2 pb-2 border-b border-slate-800/80">
          <div className="w-9" aria-hidden="true" />
          <div className="flex flex-col items-center gap-1">
            <span
              className="h-1 w-9 rounded-full bg-slate-700"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-slate-200">
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll">{children}</div>
      </div>
    </div>
  );
};
