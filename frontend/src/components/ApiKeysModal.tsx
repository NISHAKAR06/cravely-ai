import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';
import {
  clearClientApiKeys,
  type ClientApiKeys,
  loadClientApiKeys,
  saveClientApiKeys,
} from '../api';

interface ApiKeysModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (keys: ClientApiKeys) => void;
}

export function ApiKeysModal({ open, onClose, onSaved }: ApiKeysModalProps) {
  const [keys, setKeys] = useState<ClientApiKeys>(() => loadClientApiKeys());
  const [showKeys, setShowKeys] = useState(false);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveClientApiKeys(keys);
    onSaved(keys);
    onClose();
  };

  const handleClear = () => {
    const empty: ClientApiKeys = {
      geminiKey: '',
      groqKey: '',
      openrouterKey: '',
      providerOrder: 'gemini,groq,openrouter',
    };
    clearClientApiKeys();
    setKeys(empty);
    onSaved(empty);
  };

  const inputType = showKeys ? 'text' : 'password';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f1f1f]/35 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#e0e3e7] bg-white text-[#1f1f1f] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 pt-6 pb-2">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-4.5 w-4.5 text-[#0d55d4]" />
            <h3 className="text-base font-semibold text-[#1f1f1f]">Configure API Keys</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#5f6368] hover:text-[#1f1f1f] hover:bg-[#f0f4f9] transition cursor-pointer"
            aria-label="Close API Keys dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="px-6 pb-6 space-y-4">
          <p className="text-xs leading-relaxed text-[#5f6368]">
            Enter your Gemini, Groq, or OpenRouter credentials for the multi-LLM fallback chain.
            Keys are stored only in your browser and sent per-request via HTTPS headers — never
            saved to the database.
          </p>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#1f1f1f]">Gemini API Key</span>
            <input
              type={inputType}
              value={keys.geminiKey}
              onChange={(e) => setKeys({ ...keys, geminiKey: e.target.value })}
              placeholder="AIzaSy..."
              autoComplete="off"
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] placeholder:text-[#828485] outline-none focus:border-[#0d55d4] focus:bg-white focus:ring-2 focus:ring-[#74a4e4]/30 font-mono transition"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#1f1f1f]">Groq API Key</span>
            <input
              type={inputType}
              value={keys.groqKey}
              onChange={(e) => setKeys({ ...keys, groqKey: e.target.value })}
              placeholder="gsk_..."
              autoComplete="off"
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] placeholder:text-[#828485] outline-none focus:border-[#0d55d4] focus:bg-white focus:ring-2 focus:ring-[#74a4e4]/30 font-mono transition"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#1f1f1f]">
              OpenRouter API Key{' '}
              <span className="text-[#828485] font-normal">(optional fallback)</span>
            </span>
            <input
              type={inputType}
              value={keys.openrouterKey}
              onChange={(e) => setKeys({ ...keys, openrouterKey: e.target.value })}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] placeholder:text-[#828485] outline-none focus:border-[#0d55d4] focus:bg-white focus:ring-2 focus:ring-[#74a4e4]/30 font-mono transition"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#1f1f1f]">Fallback Provider Order</span>
            <select
              value={keys.providerOrder}
              onChange={(e) => setKeys({ ...keys, providerOrder: e.target.value })}
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:bg-white focus:ring-2 focus:ring-[#74a4e4]/30 transition"
            >
              <option value="gemini,groq,openrouter">Gemini → Groq → OpenRouter</option>
              <option value="groq,gemini,openrouter">Groq → Gemini → OpenRouter</option>
              <option value="openrouter,gemini,groq">OpenRouter → Gemini → Groq</option>
            </select>
          </label>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => setShowKeys((v) => !v)}
              className="flex items-center gap-1.5 text-xs text-[#5f6368] hover:text-[#1f1f1f] transition cursor-pointer"
            >
              {showKeys ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showKeys ? 'Hide keys' : 'Show keys'}
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="flex items-center gap-1.5 text-xs text-[#b3261e] hover:opacity-80 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear saved keys
            </button>
          </div>

          <button
            type="submit"
            className="w-full mt-2 py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-sm font-medium text-white shadow-sm transition cursor-pointer"
          >
            Save &amp; Continue
          </button>
        </form>
      </div>
    </div>
  );
}
