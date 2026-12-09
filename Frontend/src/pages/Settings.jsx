import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import { Select, SelectItem } from '../components/ui/Select';
import toast from 'react-hot-toast';
import { getProfileSettings, updateProfileSettings } from '../services/settingsService';
import NotificationPreferences from '../components/notifications/NotificationPreferences';

export const Settings = () => {
  const { settings, setSettings } = useApp();
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileAvatar, setProfileAvatar] = useState('');

  useEffect(() => {
    async function loadProfile() {
      const { data, error } = await getProfileSettings();
      if (!error && data) {
        setProfileName(data.name || '');
        setProfileEmail(data.email || '');
        setProfileAvatar(data.avatar || '');
      }
    }

    loadProfile();
  }, []);

  const handleCurrencyChange = (e) => {
    setSettings(prev => ({
      ...prev,
      currency: e.target.value
    }));
    toast.success(`Currency switched to ${e.target.value}`);
  };

  const handleLanguageChange = (e) => {
    setSettings(prev => ({
      ...prev,
      language: e.target.value
    }));
    toast.success(`Language set to ${e.target.value}`);
  };

  const handlePrivacyToggle = () => {
    setSettings(prev => {
      const mode = !prev.privacyMode;
      toast.success(mode ? 'Privacy mask enabled' : 'Privacy mask disabled');
      return {
        ...prev,
        privacyMode: mode
      };
    });
  };

  const handleProfileSave = async () => {
    const { error } = await updateProfileSettings({ name: profileName, email: profileEmail, avatar: profileAvatar });
    if (!error) {
      toast.success('Profile saved');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto text-left">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Settings</h1>
        <p className="text-sm text-slate-400 mt-1">Your profile, display preferences and notifications.</p>
      </div>

      <div className="space-y-6">
          {/* Main Setting Cards */}
          <Card hover={false} className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-white">Profile</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Your name and email as shown across FinFlow</p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleProfileSave}>Save Profile</Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input value={profileName} onChange={(e) => setProfileName(e.target.value)} className="rounded-xl bg-white/5 border border-white/10 text-white text-xs py-2 px-3 outline-none" placeholder="Name" />
              <input value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} className="rounded-xl bg-white/5 border border-white/10 text-white text-xs py-2 px-3 outline-none" placeholder="Email" />
            </div>
            <h3 className="text-sm font-bold text-white border-b border-white/5 pb-3">Preference Settings</h3>
            
            {/* Currency */}
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-white">Default Currency Symbol</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Used across transaction cards and totals</p>
              </div>
              <Select
                value={settings.currency}
                onChange={handleCurrencyChange}
              >
                <SelectItem value="₹">₹ (Rupees)</SelectItem>
                <SelectItem value="$">$ (USD)</SelectItem>
                <SelectItem value="€">€ (Euro)</SelectItem>
                <SelectItem value="£">£ (Pound)</SelectItem>
              </Select>
            </div>

            {/* Language */}
            <div className="flex items-center justify-between pt-2 border-t border-white/5">
              <div>
                <h4 className="text-xs font-bold text-white">System Language</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Applies locale translations</p>
              </div>
              <Select
                value={settings.language}
                onChange={handleLanguageChange}
              >
                <SelectItem value="English">English</SelectItem>
                <SelectItem value="Hindi">Hindi</SelectItem>
                <SelectItem value="Spanish">Spanish</SelectItem>
                <SelectItem value="French">French</SelectItem>
              </Select>
            </div>

            {/* Locked Dark Theme */}
            <div className="flex items-center justify-between pt-2 border-t border-white/5">
              <div>
                <h4 className="text-xs font-bold text-white">Display Theme</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Dark Premium is the default preset</p>
              </div>
              <span className="text-xs font-bold text-[#10b981] bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/20">
                Dark Premium
              </span>
            </div>

            {/* Privacy Mode */}
            <div className="flex items-center justify-between pt-2 border-t border-white/5">
              <div>
                <h4 className="text-xs font-bold text-white">Privacy Mask</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Hide sensitive balances and amounts on screen</p>
              </div>
              <button
                onClick={handlePrivacyToggle}
                className={`relative w-11 h-6 rounded-full transition-colors ${settings.privacyMode ? 'bg-[#10b981]' : 'bg-white/10'}`}
                title="Toggle privacy mask"
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.privacyMode ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>
          </Card>

          {/* Sprint 14: Notification Preferences */}
          <Card hover={false} className="space-y-1">
            <h3 className="text-sm font-bold text-white border-b border-white/5 pb-3 mb-1">Notification Preferences</h3>
            <p className="text-xs text-slate-500 pb-2">Choose which notifications you want to receive.</p>
            <NotificationPreferences />
          </Card>

      </div>
    </div>
  );
};

export default Settings;
