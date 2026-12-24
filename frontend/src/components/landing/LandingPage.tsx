import {
  ArrowRight,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Store,
  Terminal,
  Truck,
} from 'lucide-react';
import { BrandMark } from '../BrandMark';

interface LandingPageProps {
  onNavigateAuth: (tab: 'login' | 'signup' | 'sandbox') => void;
}

const SAMPLE_REQUESTS = [
  'Order something spicy under ₹300 that arrives in 30 min, no peanuts',
  '300 ke andar kuch spicy veg mangwa de',
  'Show me Jain-friendly dinner options near me',
  'Preview my cart and wait before placing',
];

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

const FEATURES = [
  {
    Icon: ShieldCheck,
    title: 'Code-Level Safety Guardrails',
    description:
      'Diet rules (Jain, Veg, Eggetarian, Non-Veg), allergen blocking, closed-restaurant checks, and the ₹2,000 high-value confirmation gate run strictly in backend code — never just the prompt.',
  },
  {
    Icon: Terminal,
    title: 'Remote MCP Server (/mcp)',
    description:
      'Connect Claude Desktop, Cursor, or MCP Inspector over Streamable HTTP with per-user bearer tokens and typed schemas across all 8 required commerce tools.',
  },
  {
    Icon: MessageSquare,
    title: 'Streaming Genie + Tool Trace',
    description:
      'Order in English or Hinglish with real-time SSE replies, inspectable tool calls, multi-turn cart edits, saved chat history, and explicit preview-to-place confirmation.',
  },
  {
    Icon: Store,
    title: 'Manual + AI Ordering Together',
    description:
      'Browse restaurants and menus manually or let Genie build your cart — both share the same PostgreSQL commerce backend, live cart, and order tracker.',
  },
  {
    Icon: Lock,
    title: 'Injection & Replay Defense',
    description:
      'Restaurant and menu content is treated as untrusted input. Secure, time-limited, single-use order confirmations protect against unauthorized and duplicate orders.',
  },
  {
    Icon: Truck,
    title: 'Live Order Lifecycle',
    description:
      'Track every order through PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED via authenticated Server-Sent Events.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Set your safety profile',
    description:
      'Choose your city, diet, excluded allergens, and default budget — or launch an isolated instant sandbox in one click.',
  },
  {
    step: '02',
    title: 'Browse or ask Genie',
    description:
      'Search menus directly or chat in natural language. Every add-to-cart call is checked deterministically against your profile.',
  },
  {
    step: '03',
    title: 'Preview, confirm & track',
    description:
      'Review the exact total, ETA, and confirmation ID before placing. Then watch your delivery advance in real time.',
  },
];

export function LandingPage({ onNavigateAuth }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-white text-[#1f1f1f] flex flex-col">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#e0e3e7] bg-white/95 backdrop-blur-sm">
        <div className="h-full max-w-[1280px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <a
            href="#top"
            className="flex items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d55d4] shrink-0"
          >
            <BrandMark size="sm" />
            <span className="text-[15px] sm:text-[16px] font-semibold tracking-tight text-[#1f1f1f]">
              Cravely AI <span className="font-normal text-[#5f6368]">· Twiggy Genie</span>
            </span>
          </a>

          <nav
            aria-label="Landing navigation"
            className="hidden md:flex items-center gap-6 text-xs font-medium text-[#5f6368]"
          >
            <a
              href="#features"
              className="hover:text-[#1f1f1f] rounded-full px-2 py-1 focus-visible:outline-2 focus-visible:outline-[#0d55d4] transition"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#1f1f1f] rounded-full px-2 py-1 focus-visible:outline-2 focus-visible:outline-[#0d55d4] transition"
            >
              How it works
            </a>
            <a
              href="#cities"
              className="hover:text-[#1f1f1f] rounded-full px-2 py-1 focus-visible:outline-2 focus-visible:outline-[#0d55d4] transition"
            >
              Cities &amp; MCP
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="px-3 sm:px-4 py-2 rounded-full text-xs font-medium text-[#07327c] hover:bg-[#f0f4f9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d55d4] transition cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('signup')}
              className="px-3.5 sm:px-4 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d55d4] transition cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1280px] mx-auto px-6 pt-16 pb-14 lg:pt-24 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f0f4f9] border border-[#e0e3e7] text-xs font-medium text-[#07327c]">
                <Sparkles className="h-3.5 w-3.5 text-[#0d55d4]" />
                Remote MCP Food Commerce · Streamable HTTP
              </div>

              <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.15] text-[#1f1f1f]">
                Order food safely from{' '}
                <span className="bg-gradient-to-r from-[#0d55d4] to-[#74a4e4] bg-clip-text text-transparent">
                  any AI assistant
                </span>
              </h1>

              <p className="text-base text-[#5f6368] leading-relaxed max-w-2xl">
                Cravely AI pairs a complete food-ordering web app with an authenticated MCP server
                and <strong className="font-medium text-[#1f1f1f]">Twiggy Genie</strong> — enforcing
                your diet, allergen shield, budget limits, and explicit order confirmation in server
                code.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigateAuth('sandbox')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-sm font-medium shadow-sm transition cursor-pointer"
                >
                  Try Instant Profile
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('login')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#f8fafd] hover:bg-[#f0f4f9] border border-[#e0e3e7] text-[#1f1f1f] text-sm font-medium transition cursor-pointer"
                >
                  Sign In to Account
                </button>
              </div>
            </div>

            {/* Interactive Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-[#e0e3e7] pb-3">
                  <div className="flex items-center gap-2">
                    <BrandMark size="sm" />
                    <div>
                      <div className="text-xs font-semibold text-[#1f1f1f]">Genie Preview</div>
                      <div className="text-[11px] text-[#5f6368]">Vegetarian · No peanuts</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-white border border-[#e0e3e7] text-[10px] font-mono font-medium text-[#07327c]">
                    /mcp
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[#5f6368]">
                    Try a real ordering request
                  </div>
                  {SAMPLE_REQUESTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onNavigateAuth('sandbox')}
                      className="w-full text-left px-4 py-3 rounded-2xl bg-white hover:bg-[#f0f4f9] border border-[#e0e3e7] hover:border-[#74a4e4] text-xs text-[#1f1f1f] flex items-center justify-between gap-2 transition cursor-pointer"
                    >
                      <span>&ldquo;{prompt}&rdquo;</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#0d55d4] shrink-0" />
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl bg-white border border-[#e0e3e7] p-3.5 flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-[#f0f4f9] text-[#0d55d4] flex items-center justify-center shrink-0">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div className="text-[11px] text-[#5f6368] leading-relaxed">
                    Every order requires a single-use, 5-minute confirmation ID issued by{' '}
                    <code className="text-[#07327c]">preview_order</code>.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="scroll-mt-20 border-t border-[#e0e3e7] bg-[#f8fafd] py-16">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="max-w-xl mb-10">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1f1f1f]">
                Built for real commerce &amp; AI safety
              </h2>
              <p className="mt-2 text-sm text-[#5f6368]">
                One backend powers the web storefront, the conversational agent, and external MCP
                clients.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {FEATURES.map(({ Icon, title, description }) => (
                <div
                  key={title}
                  className="rounded-3xl border border-[#e0e3e7] bg-white p-6 space-y-3"
                >
                  <div className="h-10 w-10 rounded-2xl bg-[#f0f4f9] border border-[#e0e3e7] text-[#0d55d4] flex items-center justify-center">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#1f1f1f]">{title}</h3>
                  <p className="text-xs text-[#5f6368] leading-relaxed">{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="scroll-mt-20 max-w-[1280px] mx-auto px-6 py-16">
          <div className="max-w-xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1f1f1f]">
              How it works
            </h2>
            <p className="mt-2 text-sm text-[#5f6368]">
              From craving to confirmed delivery in three safe steps.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {STEPS.map(({ step, title, description }) => (
              <div
                key={step}
                className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-6 space-y-2.5"
              >
                <span className="inline-block px-2.5 py-1 rounded-full bg-white border border-[#e0e3e7] text-[11px] font-mono font-semibold text-[#0d55d4]">
                  {step}
                </span>
                <h3 className="text-base font-semibold text-[#1f1f1f]">{title}</h3>
                <p className="text-xs text-[#5f6368] leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Cities & MCP Banner */}
        <section id="cities" className="scroll-mt-20 max-w-[1280px] mx-auto px-6 pb-20">
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f0f4f9] p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <h2 className="text-2xl font-semibold tracking-tight text-[#1f1f1f]">
                Ready to order in 6 Indian cities
              </h2>
              <p className="text-sm text-[#5f6368]">
                Create an account to save your profile, password, favourites, and chat history — or
                launch an instant profile immediately.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {CITIES.map((city) => (
                  <span
                    key={city}
                    className="px-3 py-1 rounded-full bg-white border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f]"
                  >
                    {city}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateAuth('signup')}
                className="px-6 py-3 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-sm font-medium shadow-sm transition cursor-pointer"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => onNavigateAuth('sandbox')}
                className="px-6 py-3 rounded-full bg-white hover:bg-[#f8fafd] border border-[#e0e3e7] text-[#1f1f1f] text-sm font-medium transition cursor-pointer"
              >
                Try Instant Profile
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e0e3e7] bg-white py-6">
        <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#5f6368]">
          <span>Cravely AI · Twiggy Genie</span>
          <span className="text-[#828485]">
            Demo environment · Restaurant availability and order statuses are simulated.
          </span>
        </div>
      </footer>
    </div>
  );
}

