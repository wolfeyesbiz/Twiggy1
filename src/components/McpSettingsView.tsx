import { useState } from 'react';
import { Check, Copy, Lock, Server } from 'lucide-react';
import { getAuthToken } from '../lib/api';

const MCP_TOOLS = [
  { name: 'search_restaurants', desc: 'Filter open restaurants and dishes by city, cuisine, diet, allergens, price, spice, and ETA.' },
  { name: 'get_menu', desc: 'Retrieve restaurant menu with deterministic safety flags for the authenticated user.' },
  { name: 'add_to_cart', desc: 'Add a dish after verifying open status, availability, diet, and allergens.' },
  { name: 'view_cart', desc: 'Return live cart items, totals in ₹, delivery fee, ETA breakdown, and warnings.' },
  { name: 'preview_order', desc: 'Generate a single-use, expiring confirmation_id bound to user and cart version.' },
  { name: 'place_order', desc: 'Atomically consume confirmation_id, revalidate all rules, and place the order.' },
  { name: 'track_order', desc: 'Return live order status and full transition timeline for the authenticated user.' },
  { name: 'cancel_order', desc: 'Cancel an eligible order belonging to the authenticated user.' },
];

export function McpSettingsView() {
  const [copied, setCopied] = useState<'url' | 'curl' | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const mcpUrl = `${origin}/mcp`;
  const hasToken = Boolean(getAuthToken());

  const curlSnippet = `curl -X POST ${origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'`;

  async function copyText(key: 'url' | 'curl', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-white px-6 py-6">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="border-b border-[#e4e4e4] pb-5">
          <h1 className="text-2xl font-bold tracking-tight text-[#191919]">
            MCP Server & Privacy
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#606060]">
            External AI assistants such as MCP Inspector, Claude Desktop, and Cursor can connect directly to Twiggy using Streamable HTTP with Bearer authentication.
          </p>
        </header>

        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Server className="h-4.5 w-4.5 text-[#eb1700]" />
            <h2 className="text-base font-bold text-[#191919]">Streamable HTTP Endpoint</h2>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#e4e4e4] bg-[#f7f7f7] px-4 py-3">
            <code className="truncate font-mono text-xs text-[#191919]">{mcpUrl}</code>
            <button
              type="button"
              onClick={() => copyText('url', mcpUrl)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#d4d4d4] bg-white px-3 text-xs font-semibold text-[#191919] hover:border-[#191919]"
            >
              {copied === 'url' ? <Check className="h-3.5 w-3.5 text-[#1d8f1d]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'url' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="text-xs text-[#606060]">
            Transport: Streamable HTTP (POST/GET/DELETE) · Auth: <code className="font-mono">Authorization: Bearer &lt;TOKEN&gt;</code> · Active session token: {hasToken ? 'Ready in memory' : 'Sign in to obtain a session'}
          </p>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#191919]">Generate an Evaluation Token</h2>
            <button
              type="button"
              onClick={() => copyText('curl', curlSnippet)}
              className="inline-flex h-7 items-center gap-1 text-xs font-semibold text-[#eb1700] hover:text-[#b71000]"
            >
              {copied === 'curl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'curl' ? 'Copied' : 'Copy curl'}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-[#e4e4e4] bg-[#191919] p-4 font-mono text-xs leading-relaxed text-white">
            {curlSnippet}
          </pre>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-[#191919]">Registered MCP Tools (8)</h2>
          <div className="divide-y divide-[#efefef] rounded-xl border border-[#e4e4e4]">
            {MCP_TOOLS.map((t) => (
              <div key={t.name} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
                <code className="w-44 shrink-0 font-mono text-xs font-bold text-[#eb1700]">
                  {t.name}
                </code>
                <span className="text-xs leading-relaxed text-[#606060]">{t.desc}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[#e4e4e4] bg-[#f7f7f7] p-5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#191919]" />
            <h2 className="text-sm font-bold text-[#191919]">Security & AI Privacy Notice</h2>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#606060]">
            <li>All stored chat messages, delivery addresses, and phone numbers are encrypted at rest with AES-256-GCM using a server-side key.</li>
            <li>Conversation prompts sent to Genie are processed by Google Gemini on the server using server-side credentials — this is not client-only end-to-end encryption.</li>
            <li>Dietary, allergen, open-status, price, and confirmation checks are enforced deterministically by backend code, never delegated to the AI model.</li>
            <li>Restaurant descriptions are sanitized and wrapped as untrusted data to block prompt injection instructions.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
