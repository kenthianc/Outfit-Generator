import { createContext, useContext, useState, type ReactNode } from 'react';

type PreviewState = {
  favorites: string[];
  toggleFavorite: (id: string) => void;
  planned: Record<string, string>;
  plan: (date: string, outfitId: string) => void;
  preferences: string[];
  togglePreference: (style: string) => void;
};

const PreviewContext = createContext<PreviewState | null>(null);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [planned, setPlanned] = useState<Record<string, string>>({});
  const [preferences, setPreferences] = useState(['Minimalist', 'Smart casual']);
  const toggle = (values: string[], value: string) => values.includes(value) ? values.filter(item => item !== value) : [...values, value];

  return <PreviewContext.Provider value={{
    favorites,
    toggleFavorite: id => setFavorites(current => toggle(current, id)),
    planned,
    plan: (date, outfitId) => setPlanned(current => ({ ...current, [date]: outfitId })),
    preferences,
    togglePreference: style => setPreferences(current => toggle(current, style)),
  }}>{children}</PreviewContext.Provider>;
}

export function usePreview() {
  const value = useContext(PreviewContext);
  if (!value) throw new Error('PreviewProvider is missing');
  return value;
}
