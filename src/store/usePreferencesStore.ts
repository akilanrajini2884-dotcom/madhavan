import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark';

export type AccentPreset =
  | 'indigo'
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'sky'
  | 'violet';

export type NavRoute =
  | 'home'
  | 'recent'
  | 'notebooks'
  | 'folders'
  | 'favorites'
  | 'shared'
  | 'archive'
  | 'trash'
  | 'settings';

export type ViewMode = 'grid' | 'list';

export const ACCENT_PRESETS: Array<{
  id: AccentPreset;
  label: string;
  swatch: string;
}> = [
  { id: 'indigo', label: 'Indigo', swatch: '#4f46e5' },
  { id: 'emerald', label: 'Emerald', swatch: '#059669' },
  { id: 'rose', label: 'Rose', swatch: '#e11d48' },
  { id: 'amber', label: 'Amber', swatch: '#d97706' },
  { id: 'sky', label: 'Sky', swatch: '#0284c7' },
  { id: 'violet', label: 'Violet', swatch: '#7c3aed' },
];

const VALID_ROUTES = new Set<NavRoute>([
  'home',
  'recent',
  'notebooks',
  'folders',
  'favorites',
  'shared',
  'archive',
  'trash',
  'settings',
]);

export function parseRouteFromHash(hash: string): NavRoute {
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (!cleaned) return 'home';
  if (VALID_ROUTES.has(cleaned as NavRoute)) {
    return cleaned as NavRoute;
  }
  return 'home';
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem('inkflow-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function getInitialAccent(): AccentPreset {
  if (typeof window === 'undefined') return 'indigo';
  const saved = window.localStorage.getItem('inkflow-accent');
  if (ACCENT_PRESETS.some((preset) => preset.id === saved)) {
    return saved as AccentPreset;
  }
  return 'indigo';
}

interface PreferencesState {
  theme: ThemeMode;
  accent: AccentPreset;
  sidebarCollapsed: boolean;
  viewMode: ViewMode;
  activeRoute: NavRoute;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setAccent: (accent: AccentPreset) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setViewMode: (mode: ViewMode) => void;
  setActiveRoute: (route: NavRoute) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: getInitialTheme(),
      accent: getInitialAccent(),
      sidebarCollapsed: false,
      viewMode: 'grid',
      activeRoute:
        typeof window !== 'undefined'
          ? parseRouteFromHash(window.location.hash)
          : 'home',

      setTheme: (theme) => set({ theme }),
      toggleTheme: () =>
        set((state) => ({
          theme: state.theme === 'light' ? 'dark' : 'light',
        })),
      setAccent: (accent) => set({ accent }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setViewMode: (viewMode) => set({ viewMode }),
      setActiveRoute: (activeRoute) => {
        if (typeof window !== 'undefined') {
          const targetHash = activeRoute === 'home' ? '#/' : `#/${activeRoute}`;
          if (window.location.hash !== targetHash) {
            window.history.pushState(null, '', targetHash);
          }
        }
        set({ activeRoute });
      },
    }),
    {
      name: 'inkflow-preferences',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        theme: state.theme,
        accent: state.accent,
        sidebarCollapsed: state.sidebarCollapsed,
        viewMode: state.viewMode,
      }),
    },
  ),
);
