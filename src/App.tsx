import {
  Bot,
  Box,
  Compass,
  Home,
  Sliders,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AquaAIAssistant } from './components/AquaAIAssistant';
import { DigitalTwin3D } from './components/DigitalTwin3D';
import { IntelligenceHub } from './components/IntelligenceHub';
import { ProfileAndSettings } from './components/ProfileAndSettings';
import { UserDashboard } from './components/UserDashboard';
import { api } from './lib/api';
import type { DashboardResponse, LiveTankTick } from './types';

type SiteTab = 'home' | 'intelligence' | 'twin' | 'aquaai' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<SiteTab>('home');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [liveTanks, setLiveTanks] = useState<Record<number, LiveTankTick>>({});
  const [wsConnected, setWsConnected] = useState(false);

  const fetchDashboard = useCallback(async () => {
    try {
      const data = await api.get<DashboardResponse>('/api/dashboard');
      setDashboard(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [theme]);

  // Real-time WebSocket Telemetry Connection
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let closed = false;

    const connect = () => {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type: string;
            tanks?: LiveTankTick[];
          };
          if (payload.type === 'telemetry:tick' && Array.isArray(payload.tanks)) {
            setLiveTanks((prev) => {
              const next = { ...prev };
              for (const t of payload.tanks!) {
                next[t.tankId] = t;
              }
              return next;
            });
          } else if (payload.type === 'tank:updated' || payload.type === 'telemetry:hardware') {
            fetchDashboard();
          }
        } catch {
          // ignore malformed frames
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [fetchDashboard]);

  const navLinks: Array<{ id: SiteTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'intelligence', label: 'Intelligence', icon: Compass },
    { id: 'twin', label: 'Digital Twin', icon: Box },
    { id: 'aquaai', label: 'AquaAI', icon: Bot },
    { id: 'settings', label: 'Settings', icon: Sliders },
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-[#071426] dark:text-white transition-colors">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 dark:border-cyan-400/15 dark:bg-[#071426]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Brand Title */}
          <button
            onClick={() => setActiveTab('home')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            IMBRIX AI
          </button>

          {/* Zone 2: Primary Desktop Navigation */}
          <nav className="hidden items-center gap-6 md:flex">
            {navLinks.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'text-[#00D9FF]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setActiveTab('aquaai')}
              className="rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-4 py-2 text-xs font-semibold text-[#071426] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Ask AquaAI
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 md:pb-12">
        {activeTab === 'home' && (
          <UserDashboard
            data={dashboard}
            liveTanks={liveTanks}
            wsConnected={wsConnected}
            onRefresh={fetchDashboard}
            onNavigateTab={(t) => setActiveTab(t === 'profile' ? 'settings' : t)}
          />
        )}
        {activeTab === 'intelligence' && (
          <IntelligenceHub dashboard={dashboard} onRefreshDashboard={fetchDashboard} />
        )}
        {activeTab === 'twin' && <DigitalTwin3D dashboard={dashboard} liveTanks={liveTanks} />}
        {activeTab === 'aquaai' && <AquaAIAssistant />}
        {activeTab === 'settings' && (
          <ProfileAndSettings
            dashboard={dashboard}
            theme={theme}
            onToggleTheme={setTheme}
            onRefreshDashboard={fetchDashboard}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-cyan-400/15 bg-[#071426]/95 py-2 md:hidden">
        {navLinks.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] ${
                active ? 'text-[#00D9FF]' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
