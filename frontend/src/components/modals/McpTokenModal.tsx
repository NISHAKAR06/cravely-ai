import { useState } from 'react';
import { AlertTriangle, Check, Copy, Loader2, X } from 'lucide-react';
import * as api from '../../api';

interface McpTokenModalProps {
  open: boolean;
  token: string;
  onClose: () => void;
}

export function McpTokenModal({ open, token, onClose }: McpTokenModalProps) {
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'token' | 'config' | null>(null);

  if (!open) return null;

  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.issueMcpToken(token);
      setMcpToken(res.token);
      setExpiresAt(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const mcpUrl = api.getMcpEndpointUrl();
  const mcpConfigJson = mcpToken
    ? JSON.stringify(
        {
          mcpServers: {
            'twiggy-genie': {
              url: mcpUrl,
              headers: { Authorization: `Bearer ${mcpToken}` },
            },
          },
        },
        null,
        2
      )
    : '';

  const handleCopy = async (kind: 'token' | 'config', text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div
      className="fixed inset-0 bg-[#1f1f1f]/35 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mcp-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#e0e3e7] bg-white p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 id="mcp-modal-title" className="text-base font-semibold text-[#1f1f1f]">
            Connect External MCP Client
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MCP token dialog"
            className="p-1.5 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-[#5f6368] leading-relaxed">
          Generate a bearer token scoped to your diet &amp; allergen profile for Claude Desktop,
          Cursor, or MCP Inspector.
        </p>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-2.5 text-xs text-[#b3261e] flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={loading}
          className="w-full py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
        >
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {loading
            ? 'Generating token…'
            : mcpToken
              ? 'Regenerate 7-Day MCP Token'
              : 'Generate 7-Day MCP Token'}
        </button>

        {mcpToken && expiresAt && (
          <p className="text-[11px] text-[#5f6368] text-center">
            Expires{' '}
            {new Date(expiresAt).toLocaleString([], {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
        )}

        {mcpToken && (
          <div className="space-y-2">
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopy('token', mcpToken)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-[11px] font-medium text-[#1f1f1f] transition cursor-pointer"
              >
                {copied === 'token' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copied === 'token' ? 'Token Copied' : 'Copy Token'}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('config', mcpConfigJson)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0d55d4]/10 hover:bg-[#0d55d4]/15 border border-[#0d55d4]/25 text-[11px] font-medium text-[#07327c] transition cursor-pointer"
              >
                {copied === 'config' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copied === 'config' ? 'Config Copied' : 'Copy JSON'}
              </button>
            </div>
            <pre className="p-3.5 rounded-2xl bg-[#f8fafd] border border-[#e0e3e7] text-[11px] font-mono text-[#07327c] overflow-x-auto">
              {mcpConfigJson}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

