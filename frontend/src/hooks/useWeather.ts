import { useEffect, useState } from 'react';

export type WeatherKind = 'sun' | 'cloud' | 'rain' | 'storm' | 'fog';

export interface WeatherSuggestion {
  temperatureC: number;
  conditionLabel: string;
  kind: WeatherKind;
  suggestionPrompt: string;
  suggestionTitle: string;
}

interface CacheEntry {
  fetchedAt: number;
  data: WeatherSuggestion;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const weatherCache = new Map<string, CacheEntry>();

function classifyWmo(code: number, tempC: number): { kind: WeatherKind; label: string } {
  if (code >= 95) return { kind: 'storm', label: 'Thunderstorm' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { kind: 'rain', label: 'Rainy' };
  }
  if (code === 45 || code === 48) return { kind: 'fog', label: 'Misty' };
  if (code >= 1 && code <= 3) {
    return { kind: 'cloud', label: tempC >= 30 ? 'Warm & cloudy' : 'Cloudy' };
  }
  if (tempC >= 32) return { kind: 'sun', label: 'Hot & sunny' };
  if (tempC <= 18) return { kind: 'cloud', label: 'Cool' };
  return { kind: 'sun', label: 'Clear' };
}

function buildSuggestion(
  kind: WeatherKind,
  tempC: number,
  diet: string,
  budgetInr: number
): { title: string; prompt: string } {
  const safeDiet = diet === 'jain' ? 'Jain' : diet === 'veg' ? 'veg' : diet === 'eggetarian' ? 'eggetarian' : '';
  const dietPart = safeDiet ? `${safeDiet} ` : '';
  const budgetPart = budgetInr > 0 ? ` under ₹${Math.min(budgetInr, 500)}` : '';

  if (kind === 'rain' || kind === 'storm') {
    return {
      title: 'Rainy comfort picks',
      prompt: `It's rainy (${Math.round(tempC)}°C). Suggest hot comforting ${dietPart}food${budgetPart}.`,
    };
  }
  if (tempC >= 31) {
    return {
      title: 'Cool down picks',
      prompt: `It's hot outside (${Math.round(tempC)}°C). Suggest light, refreshing ${dietPart}food${budgetPart}.`,
    };
  }
  if (tempC <= 19) {
    return {
      title: 'Warm cozy picks',
      prompt: `It's cool outside (${Math.round(tempC)}°C). Suggest warm spicy ${dietPart}comfort food${budgetPart}.`,
    };
  }
  return {
    title: 'Great weather picks',
    prompt: `Suggest popular ${dietPart}dishes${budgetPart} for ${Math.round(tempC)}°C weather.`,
  };
}

export function useWeather(
  lat: number | undefined,
  lng: number | undefined,
  diet: string = 'veg',
  budgetInr: number = 500
): WeatherSuggestion | null {
  const [weather, setWeather] = useState<WeatherSuggestion | null>(null);

  useEffect(() => {
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setWeather(null);
      return;
    }

    const key = `${lat.toFixed(2)},${lng.toFixed(2)}:${diet}:${budgetInr}`;
    const cached = weatherCache.get(key);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      setWeather(cached.data);
      return;
    }

    const controller = new AbortController();
    (async () => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
          String(lat)
        )}&longitude=${encodeURIComponent(String(lng))}&current=temperature_2m,weather_code`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return;
        const json = (await res.json()) as {
          current?: { temperature_2m?: number; weather_code?: number };
        };
        const tempC = json.current?.temperature_2m;
        const code = json.current?.weather_code;
        if (typeof tempC !== 'number' || typeof code !== 'number') return;

        const { kind, label } = classifyWmo(code, tempC);
        const suggestion = buildSuggestion(kind, tempC, diet, budgetInr);
        const entry: WeatherSuggestion = {
          temperatureC: Math.round(tempC),
          conditionLabel: label,
          kind,
          suggestionTitle: suggestion.title,
          suggestionPrompt: suggestion.prompt,
        };
        weatherCache.set(key, { fetchedAt: Date.now(), data: entry });
        if (!controller.signal.aborted) {
          setWeather(entry);
        }
      } catch {
        // Optional enhancement: stay quietly hidden if offline or blocked
      }
    })();

    return () => {
      controller.abort();
    };
  }, [lat, lng, diet, budgetInr]);

  return weather;
}

