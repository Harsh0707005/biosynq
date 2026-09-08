'use client';

import { useCallback, useEffect, useState } from 'react';
import { Webhook, Save, AlertCircle, CheckCircle2, Info, Send } from 'lucide-react';

interface WebhookSettings {
  subscriptionId: string | null;
  name: string | null;
  url: string | null;
  events: string[] | null;
  status: string | null;
  registeredAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

interface Subscription {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: string;
}

export default function NimbusPostWebhookSection() {
  const [settings, setSettings] = useState<WebhookSettings | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [endpointUrl, setEndpointUrl] = useState('');
  const [secretConfigured, setSecretConfigured] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/nimbuspost-webhook');
      const data = await res.json() as {
        settings: WebhookSettings | null;
        endpointUrl: string;
        secretConfigured: boolean;
        subscriptions: Subscription[];
        listError?: string | null;
      };
      if (!res.ok) throw new Error('Failed to load');
      setSettings(data.settings);
      setEndpointUrl(data.endpointUrl);
      setSecretConfigured(data.secretConfigured);
      setSubscriptions(data.subscriptions ?? []);
      setListError(data.listError ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function register() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/nimbuspost-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'register' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Registration failed');
      setSettings(data.settings ?? null);
      setSuccess(
        data.created
          ? 'Registered with NimbusPost. Tracking updates will mark orders SHIPPED / DELIVERED.'
          : 'Already registered — reusing the existing NimbusPost subscription for this URL.',
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/nimbuspost-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test', event: 'tracking.updated' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Test failed');
      setSuccess('Test event sent. Check that /api/webhooks/nimbuspost acknowledged it (and Shipping Logs / DB if linked to a real AWB).');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Test failed');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const isRegistered = Boolean(settings?.subscriptionId);

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Webhook size={20} className="text-teal-600" />
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Webhook (NimbusPost)</h2>
          <p className="text-sm text-slate-500">
            Auto-marks orders SHIPPED / DELIVERED from courier scans (and sends the usual email + WhatsApp).
          </p>
        </div>
      </div>

      <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 mb-6 text-sm ${
        isRegistered
          ? 'bg-teal-50 border-teal-200 text-teal-800'
          : 'bg-amber-50 border-amber-200 text-amber-800'
      }`}>
        <Info size={16} className="mt-0.5 shrink-0" />
        <div>
          {isRegistered ? (
            <>
              <span className="font-semibold">Registered</span>
              {settings?.name ? <> as &quot;{settings.name}&quot;</> : null}
              {settings?.status ? <> · status <span className="font-mono text-xs">{settings.status}</span></> : null}
              {settings?.registeredAt && (
                <span className="ml-1">
                  since {new Date(settings.registeredAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.
                </span>
              )}
            </>
          ) : (
            <>
              <span className="font-semibold">Not registered with NimbusPost yet.</span>{' '}
              The receiver at <span className="font-mono text-xs">{endpointUrl}</span> is live — register so NimbusPost starts sending events.
            </>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 px-5 py-4 mb-4 space-y-2 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Endpoint</span>
          <span className="font-mono text-xs text-slate-700 text-right break-all">{endpointUrl}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Signing secret</span>
          <span className={`text-xs font-semibold ${secretConfigured ? 'text-emerald-700' : 'text-red-600'}`}>
            {secretConfigured ? 'NIMBUSPOST_WEBHOOK_SECRET set' : 'Missing NIMBUSPOST_WEBHOOK_SECRET'}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Events</span>
          <span className="text-xs text-slate-700">order.updated, tracking.updated</span>
        </div>
        {settings?.subscriptionId && (
          <div className="flex justify-between gap-3">
            <span className="text-slate-400">Subscription ID</span>
            <span className="font-mono text-xs text-slate-700">{settings.subscriptionId}</span>
          </div>
        )}
      </div>

      {listError && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 mb-4 text-sm text-amber-800">
          <AlertCircle size={15} />
          Could not list remote subscriptions: {listError}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 mb-4 text-sm text-red-700">
          <AlertCircle size={15} />
          {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 mb-4 text-sm text-green-700">
          <CheckCircle2 size={15} />
          {success}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        <button
          type="button"
          disabled={busy || !secretConfigured}
          onClick={register}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
        >
          <Save size={15} />
          {busy ? 'Working…' : isRegistered ? 'Re-sync registration' : 'Register with NimbusPost'}
        </button>
        <button
          type="button"
          disabled={busy || !isRegistered}
          onClick={sendTest}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-white text-sm font-medium hover:bg-slate-900 disabled:opacity-50 transition-colors"
        >
          <Send size={15} />
          Send test event
        </button>
      </div>

      {subscriptions.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Subscriptions on NimbusPost account
          </p>
          <div className="space-y-2">
            {subscriptions.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                <p className="font-semibold text-slate-800">{s.name || s.id}</p>
                <p className="font-mono text-slate-500 break-all">{s.url}</p>
                <p className="text-slate-400 mt-0.5">
                  {s.status} · {s.events.join(', ') || 'no events'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
