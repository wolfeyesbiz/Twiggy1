import { useState } from 'react';
import { X } from 'lucide-react';
import { KNOWN_ALLERGENS, SUPPORTED_CITIES, type Diet, type UserProfile } from '../types';
import { api, setAuthToken } from '../lib/api';

interface AuthProfileModalProps {
  mode: 'profile' | 'auth';
  user: UserProfile | null;
  onClose: () => void;
  onAuthenticated: (user: UserProfile, token?: string) => void;
  onProfileUpdated: (user: UserProfile) => void;
}

export function AuthProfileModal({
  mode,
  user,
  onClose,
  onAuthenticated,
  onProfileUpdated,
}: AuthProfileModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'quick'>(mode === 'auth' ? 'quick' : 'quick');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(user?.full_name || 'Twiggy Customer');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.address || '');
  const [city, setCity] = useState<string>(user?.city || 'Bengaluru');
  const [diet, setDiet] = useState<Diet>(user?.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens || []);
  const [budget, setBudget] = useState<string>(String(user?.default_budget || 500));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function toggleAllergen(id: string) {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.updateProfile({
        full_name: fullName,
        phone,
        address,
        city,
        diet,
        allergens,
        default_budget: Math.max(50, Number(budget) || 500),
      });
      onProfileUpdated(res.data.user);
      setSuccess('Profile saved securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (tab === 'login') {
        const res = await api.login(email, password);
        setAuthToken(res.data.token);
        onAuthenticated(res.data.user, res.data.token);
        onClose();
      } else if (tab === 'register') {
        const res = await api.register({
          email,
          password,
          full_name: fullName,
          city,
          diet,
          allergens,
          default_budget: Math.max(50, Number(budget) || 500),
        });
        setAuthToken(res.data.token);
        onAuthenticated(res.data.user, res.data.token);
        onClose();
      } else {
        const res = await api.issueEvalToken({
          diet,
          allergens,
          city,
          budget: Math.max(50, Number(budget) || 500),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user, res.token);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e4e4e4] px-6 py-4">
          <h2 className="text-lg font-bold text-[#191919]">
            {mode === 'profile' ? 'Dietary Profile & Delivery' : 'Sign in to Twiggy'}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#606060] hover:bg-[#f7f7f7] hover:text-[#191919]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="max-h-[80vh] overflow-y-auto px-6 py-5">
          {mode === 'auth' && (
            <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-[#f7f7f7] p-1">
              {(
                [
                  { id: 'quick', label: 'Instant Session' },
                  { id: 'login', label: 'Sign In' },
                  { id: 'register', label: 'Register' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    tab === t.id ? 'bg-white text-[#191919] shadow-sm' : 'text-[#606060] hover:text-[#191919]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-[#fec7bd] bg-[#fff0ed] p-3 text-xs text-[#b71000]">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-4 rounded-lg border border-[#b9e1b9] bg-[#eef7ee] p-3 text-xs text-[#1d8f1d]">
              {success}
            </div>
          )}

          <form onSubmit={mode === 'profile' ? handleSaveProfile : handleAuthSubmit} className="space-y-4">
            {mode === 'auth' && (tab === 'login' || tab === 'register') && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#191919]">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-lg border border-[#d4d4d4] px-3 text-sm outline-none focus:border-[#191919]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#191919]">Password</label>
                  <input
                    type="password"
                    required
                    minLength={tab === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'register' ? 'Minimum 8 characters' : 'Your password'}
                    className="h-10 w-full rounded-lg border border-[#d4d4d4] px-3 text-sm outline-none focus:border-[#191919]"
                  />
                </div>
              </>
            )}

            {(mode === 'profile' || tab === 'register') && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#191919]">Full name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#d4d4d4] px-3 text-sm outline-none focus:border-[#191919]"
                  />
                </div>
                {mode === 'profile' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#191919]">
                      Phone (encrypted)
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98..."
                      className="h-10 w-full rounded-lg border border-[#d4d4d4] px-3 text-sm outline-none focus:border-[#191919]"
                    />
                  </div>
                )}
              </div>
            )}

            {mode === 'profile' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#191919]">
                  Delivery address (encrypted)
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House / flat, street, landmark"
                  className="h-10 w-full rounded-lg border border-[#d4d4d4] px-3 text-sm outline-none focus:border-[#191919]"
                />
              </div>
            )}

            {(mode === 'profile' || tab === 'register' || tab === 'quick') && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#191919]">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#d4d4d4] bg-white px-2.5 text-sm outline-none focus:border-[#191919]"
                    >
                      {SUPPORTED_CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#191919]">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as Diet)}
                      className="h-10 w-full rounded-lg border border-[#d4d4d4] bg-white px-2.5 text-sm outline-none focus:border-[#191919]"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-veg</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#191919]">Budget (₹)</label>
                    <input
                      type="number"
                      min={50}
                      max={100000}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#d4d4d4] px-3 text-sm tabular-nums outline-none focus:border-[#191919]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#191919]">
                    Restricted allergens (enforced by backend)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((a) => {
                      const active = allergens.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleAllergen(a.id)}
                          className={`h-8 rounded-full border px-3 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#eb1700] bg-[#eb1700] text-white'
                              : 'border-[#e4e4e4] bg-[#f7f7f7] text-[#191919] hover:border-[#191919]'
                          }`}
                        >
                          {a.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={saving}
              className="mt-2 flex h-11 w-full items-center justify-center rounded-full bg-[#eb1700] px-5 text-sm font-bold text-white transition-colors hover:bg-[#d91400] disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : mode === 'profile'
                  ? 'Save Preferences'
                  : tab === 'login'
                    ? 'Sign In'
                    : tab === 'register'
                      ? 'Create Account'
                      : 'Start Isolated Session'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
