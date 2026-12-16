import { Bell, Building2, Globe, SunMoon } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { DashboardResponse, NotificationItem } from '../types';

interface ProfileAndSettingsProps {
  dashboard: DashboardResponse | null;
  theme: 'dark' | 'light';
  onToggleTheme: (theme: 'dark' | 'light') => void;
  onRefreshDashboard: () => void;
}

export const ProfileAndSettings: React.FC<ProfileAndSettingsProps> = ({
  dashboard,
  theme,
  onToggleTheme,
  onRefreshDashboard,
}) => {
  const [buildingName, setBuildingName] = useState(dashboard?.building?.name || '');
  const [city, setCity] = useState(dashboard?.building?.city || '');
  const [language, setLanguage] = useState('en');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    heavyRain: true,
    tankFull: true,
    lowWater: true,
    leakage: true,
    waterQuality: true,
    iotDisconnect: true,
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (dashboard?.building) {
      setBuildingName(dashboard.building.name);
      setCity(dashboard.building.city);
    }
  }, [dashboard]);

  useEffect(() => {
    api
      .get<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    await api.put('/api/settings', {
      buildingName,
      city,
      language,
      theme,
      notificationPrefs: prefs,
    });
    onRefreshDashboard();
    setStatusMsg('Building configuration and display preferences saved.');
  };

  const handleMarkRead = async (id: number) => {
    await api.patch(`/api/notifications/${id}/read`);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
  };

  const handleMarkAllRead = async () => {
    await api.post('/api/notifications/read-all');
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs text-slate-400">Building Configuration, Alerts & Display Preferences</div>
        <h1 className="font-display mt-1 text-2xl font-bold text-white sm:text-3xl">System Settings</h1>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-[#00D69A]/40 bg-[#00D69A]/10 px-4 py-3 text-xs text-[#7AF5CF]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Building & Interface Settings */}
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-6 lg:col-span-6"
        >
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <Building2 className="h-5 w-5 text-[#00D9FF]" />
            <h2 className="font-display text-base font-semibold text-white">Property & Catchment Preferences</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Building Name</label>
              <input
                type="text"
                value={buildingName}
                onChange={(e) => setBuildingName(e.target.value)}
                className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs text-slate-300">
                <Globe className="h-3.5 w-3.5 text-cyan-300" /> Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-sm text-white"
              >
                <option value="en">English (US)</option>
                <option value="ta">Tamil (தமிழ்)</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="es">Español</option>
              </select>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs text-slate-300">
                <SunMoon className="h-3.5 w-3.5 text-cyan-300" /> Interface Theme
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-cyan-400/20 bg-[#071426] p-1">
                <button
                  type="button"
                  onClick={() => onToggleTheme('dark')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    theme === 'dark' ? 'bg-[#123A58] text-[#00D9FF]' : 'text-slate-400'
                  }`}
                >
                  Midnight Navy
                </button>
                <button
                  type="button"
                  onClick={() => onToggleTheme('light')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    theme === 'light' ? 'bg-[#123A58] text-[#00D9FF]' : 'text-slate-400'
                  }`}
                >
                  Daylight Slate
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-4">
            <div className="mb-2.5 text-xs font-medium text-slate-300">Alert Categories</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { key: 'heavyRain', label: 'Heavy Rainfall' },
                { key: 'tankFull', label: 'Tank Full / Overflow' },
                { key: 'lowWater', label: 'Low Water Reserve' },
                { key: 'leakage', label: 'Leakage Anomaly' },
                { key: 'waterQuality', label: 'Water Quality Alert' },
                { key: 'iotDisconnect', label: 'IoT Disconnection' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#071426] px-3 py-2 text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[item.key])}
                    onChange={(e) => setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                    className="accent-[#00D9FF]"
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-5 py-2.5 text-xs font-semibold text-[#071426] hover:opacity-90"
          >
            Save Settings
          </button>
        </form>

        {/* Notification Center */}
        <div className="flex flex-col rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <Bell className="h-5 w-5 text-[#00D9FF]" />
              <h2 className="font-display text-base font-semibold text-white">Notification Center</h2>
            </div>
            <button onClick={handleMarkAllRead} className="text-xs text-cyan-300 hover:underline">
              Mark All Read
            </button>
          </div>

          <div className="mt-4 max-h-[440px] flex-1 space-y-2.5 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="rounded-lg border border-white/10 bg-[#071426] p-6 text-center text-xs text-slate-400">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-lg border p-3.5 text-xs transition-colors ${
                    n.is_read
                      ? 'border-white/5 bg-[#071426]/50 text-slate-400'
                      : 'border-cyan-400/30 bg-[#071426] text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{n.title}</span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10px] uppercase ${
                          n.severity === 'critical'
                            ? 'text-[#FF4D5A]'
                            : n.severity === 'warning'
                              ? 'text-[#FFAA33]'
                              : 'text-[#00D9FF]'
                        }`}
                      >
                        {n.severity}
                      </span>
                      {!n.is_read && (
                        <button
                          onClick={() => handleMarkRead(n.id)}
                          className="text-[11px] text-[#00D69A] hover:underline"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-300">{n.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
