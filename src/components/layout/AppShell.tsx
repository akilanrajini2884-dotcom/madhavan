import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  BookOpen,
  Clock,
  FilePlus2,
  FolderOpen,
  Home,
  Menu,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Plus,
  Search,
  Settings,
  Star,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  usePreferencesStore,
  type NavRoute,
} from '../../store/usePreferencesStore';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: typeof Home;
  badge?: number;
}

interface AppShellProps {
  children: ReactNode;
  counts: Partial<Record<NavRoute, number>>;
  onOpenSearch: () => void;
  onCreateNotebook: () => void;
  onCreateNote: () => void;
  onImportPdf: () => void;
}

export function AppShell({
  children,
  counts,
  onOpenSearch,
  onCreateNotebook,
  onCreateNote,
  onImportPdf,
}: AppShellProps) {
  const {
    theme,
    accent,
    sidebarCollapsed,
    activeRoute,
    toggleTheme,
    setAccent,
    toggleSidebar,
    setActiveRoute,
  } = usePreferencesStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accentMenuOpen, setAccentMenuOpen] = useState(false);
  const accentPopoverRef = useRef<HTMLDivElement>(null);

  const primaryNav: NavItem[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'recent', label: 'Recent', icon: Clock, badge: counts.recent },
    {
      id: 'notebooks',
      label: 'Notebooks',
      icon: BookOpen,
      badge: counts.notebooks,
    },
    { id: 'folders', label: 'Folders', icon: FolderOpen, badge: counts.folders },
    {
      id: 'favorites',
      label: 'Favorites',
      icon: Star,
      badge: counts.favorites,
    },
    { id: 'shared', label: 'Shared', icon: Users, badge: counts.shared },
  ];

  const secondaryNav: NavItem[] = [
    { id: 'archive', label: 'Archive', icon: Archive, badge: counts.archive },
    { id: 'trash', label: 'Trash', icon: Trash2, badge: counts.trash },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenSearch]);

  // Close accent popover on outside click
  useEffect(() => {
    if (!accentMenuOpen) return;
    const handleClick = (event: MouseEvent) => {
      if (
        accentPopoverRef.current &&
        !accentPopoverRef.current.contains(event.target as Node)
      ) {
        setAccentMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [accentMenuOpen]);

  const handleSelectRoute = (route: NavRoute) => {
    setActiveRoute(route);
    setMobileMenuOpen(false);
  };

  const renderNavButton = (item: NavItem, collapsed: boolean) => {
    const Icon = item.icon;
    const isActive = activeRoute === item.id;
    return (
      <button
        key={item.id}
        type="button"
        title={collapsed ? item.label : undefined}
        onClick={() => handleSelectRoute(item.id)}
        className={`group relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition focus:ring-2 focus:ring-ring focus:outline-none ${
          isActive
            ? 'bg-accent-soft text-accent'
            : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
        } ${collapsed ? 'justify-center px-2' : ''}`}
      >
        <Icon className="h-4.5 w-4.5 shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 truncate text-left">{item.label}</span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isActive
                    ? 'bg-accent/15 text-accent'
                    : 'bg-surface-muted text-fg-subtle group-hover:bg-surface'
                }`}
              >
                {item.badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  const isMac =
    typeof navigator !== 'undefined' &&
    /mac/i.test(navigator.platform || navigator.userAgent);

  const showFullPageBg = activeRoute === 'home';

  return (
    <div
      className={`relative flex min-h-screen text-fg ${
        showFullPageBg ? 'isolate bg-slate-950' : 'bg-bg'
      }`}
    >
      {/* Full-viewport Home/Dashboard background photo */}
      {showFullPageBg && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <img
            src={`${import.meta.env.BASE_URL}trios.jpg`}
            alt=""
            className="h-full w-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-[#070714]/55 backdrop-blur-[2px]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_12%,rgba(139,61,255,0.28),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(101,217,14,0.10),transparent_40%)]" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070714]/45 via-[#0e0f21]/35 to-[#070714]/82" />
        </div>
      )}

      {/* Desktop Sidebar */}
      <motion.aside
        animate={{ width: sidebarCollapsed ? 76 : 252 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r lg:flex ${
          showFullPageBg
            ? 'border-white/15 bg-surface/82 backdrop-blur-md'
            : 'border-border bg-surface'
        }`}
      >
        {/* Brand */}
        <div
          className={`flex h-16 items-center border-b border-border px-4 ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelectRoute('home')}
            className="flex cursor-pointer items-center gap-2.5 focus:outline-none"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-xs">
              <PenTool className="h-4.5 w-4.5" />
            </div>
            {!sidebarCollapsed && (
              <div className="text-left leading-tight">
                <div className="text-sm font-bold tracking-tight text-fg">
                  AKILAN NOTES
                </div>
                <div className="text-[11px] text-fg-subtle">
                  Local-First Notes
                </div>
              </div>
            )}
          </button>
        </div>

        {/* Navigation Lists */}
        <nav
          aria-label="Primary navigation"
          className="flex flex-1 flex-col gap-1 overflow-y-auto p-3"
        >
          <div className="space-y-1">
            {primaryNav.map((item) => renderNavButton(item, sidebarCollapsed))}
          </div>

          <div className="my-3 border-t border-border" />

          <div className="space-y-1">
            {secondaryNav.map((item) => renderNavButton(item, sidebarCollapsed))}
          </div>
        </nav>

        {/* Footer Collapse Control */}
        <div className="border-t border-border p-3">
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={
              sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'
            }
            className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-fg-subtle transition hover:bg-surface-muted hover:text-fg ${
              sidebarCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </motion.aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex h-full w-68 flex-col border-r border-border bg-surface shadow-2xl"
            >
              <div className="flex h-16 items-center justify-between border-b border-border px-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-fg">
                    <PenTool className="h-4.5 w-4.5" />
                  </div>
                  <div className="leading-tight">
                    <div className="text-sm font-bold text-fg">AKILAN NOTES</div>
                    <div className="text-[11px] text-fg-subtle">
                      Local-First Notes
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="cursor-pointer rounded-lg p-1.5 text-fg-subtle hover:bg-surface-muted hover:text-fg"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
                <div className="space-y-1">
                  {primaryNav.map((item) => renderNavButton(item, false))}
                </div>
                <div className="my-3 border-t border-border" />
                <div className="space-y-1">
                  {secondaryNav.map((item) => renderNavButton(item, false))}
                </div>
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (with safe-area top inset for standalone / notched displays) */}
        <header
          className={`safe-pt sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b px-4 backdrop-blur-md sm:px-6 ${
            showFullPageBg
              ? 'border-white/15 bg-surface/78'
              : 'border-border bg-surface/85'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-fg-muted transition hover:bg-surface-muted hover:text-fg lg:hidden"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={onOpenSearch}
              className="flex h-9.5 w-full max-w-md cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-bg/70 px-3 text-left text-sm text-fg-subtle transition hover:border-border-strong hover:text-fg focus:ring-2 focus:ring-ring focus:outline-none"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">
                Search notebooks, notes, folders…
              </span>
              <kbd className="hidden shrink-0 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-fg-subtle sm:inline-block">
                {isMac ? '⌘K' : 'Ctrl+K'}
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Primary Creation Buttons */}
            <button
              type="button"
              onClick={onImportPdf}
              title="Import PDF"
              className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg transition hover:border-border-strong hover:bg-surface-muted sm:inline-flex"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Import PDF</span>
            </button>

            <button
              type="button"
              onClick={onCreateNote}
              title="Create New Note"
              className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg transition hover:border-border-strong hover:bg-surface-muted sm:inline-flex"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">New Note</span>
            </button>

            <button
              type="button"
              onClick={onCreateNotebook}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-lime px-3 py-2 text-xs font-bold text-lime-fg shadow-xs transition hover:bg-lime-hover focus:ring-2 focus:ring-ring focus:outline-none"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Notebook</span>
            </button>

            <div className="mx-0.5 hidden h-6 w-px bg-border sm:block" />

            {/* Accent Color Switcher */}
            <div className="relative" ref={accentPopoverRef}>
              <button
                type="button"
                onClick={() => setAccentMenuOpen((open) => !open)}
                title="Change accent color"
                aria-label="Change accent color"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg-muted transition hover:border-border-strong hover:bg-surface-muted hover:text-fg"
              >
                <Palette className="h-4 w-4 text-accent" />
              </button>

              <AnimatePresence>
                {accentMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-44 rounded-xl border border-border bg-surface p-2.5 shadow-xl"
                  >
                    <p className="mb-2 px-1 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase">
                      Accent Color
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {ACCENT_PRESETS.map((preset) => {
                        const isActive = accent === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setAccent(preset.id);
                              setAccentMenuOpen(false);
                            }}
                            title={preset.label}
                            aria-label={`Set accent to ${preset.label}`}
                            className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg p-1.5 text-[10px] font-medium transition hover:bg-surface-muted ${
                              isActive ? 'bg-surface-muted text-fg' : 'text-fg-subtle'
                            }`}
                          >
                            <span
                              style={{ backgroundColor: preset.swatch }}
                              className={`h-5 w-5 rounded-full ${
                                isActive
                                  ? 'ring-2 ring-fg ring-offset-2 ring-offset-surface'
                                  : ''
                              }`}
                            />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg-muted transition hover:border-border-strong hover:bg-surface-muted hover:text-fg"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4 text-accent" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
