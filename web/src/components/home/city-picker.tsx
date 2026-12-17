import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, MapPin, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { type City, OPEN_METEO, chooseCity, searchCities, useCities } from "@/lib/weather";

// CityPicker chooses whose weather Home's sky shows: the cities chosen
// before, and a search for any other.
export function CityPicker({ onPick }: { onPick?: () => void }) {
  const { current, recent } = useCities();
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setName(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  const searching = typed.trim().length >= 2;
  const search = useQuery({
    queryKey: ["cities", name],
    queryFn: ({ signal }) => searchCities(name, signal),
    enabled: searching && name.length >= 2,
    staleTime: Infinity,
    retry: false,
  });
  const pick = (city: City | null) => {
    chooseCity(city);
    setTyped("");
    onPick?.();
  };
  const rows = searching ? (search.data ?? []) : [...(current ? [current] : []), ...recent];
  const waiting = searching && (search.isFetching || name !== typed.trim());

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="City, or city and province"
          aria-label="Search for a city"
          autoComplete="off"
          className="h-12 pl-10 text-base"
        />
      </div>
      <ul aria-label={searching ? "Cities found" : "Your cities"} aria-busy={waiting} className="mt-2 divide-y divide-border">
        {rows.map((city) => (
          <li key={city.id}>
            <button
              type="button"
              aria-current={city.id === current?.id || undefined}
              onClick={() => pick(city)}
              className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
            >
              <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{city.name}</span>
                {city.region && <span className="block truncate text-sm text-muted-foreground">{city.region}</span>}
              </span>
              {city.id === current?.id && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
            </button>
          </li>
        ))}
        {!searching && current && (
          <li>
            <button type="button" onClick={() => pick(null)} className="flex min-h-14 w-full items-center gap-3 text-left text-muted-foreground">
              <X className="h-4 w-4 shrink-0" aria-hidden /> No city, just the time of day
            </button>
          </li>
        )}
      </ul>
      <p role="status" className="min-h-5 pt-1 text-sm text-muted-foreground">
        {searching && !waiting && (search.isError ? "Couldn't search just now." : rows.length === 0 ? `No city called ${typed.trim()}.` : "")}
      </p>
      <p className="max-w-[60ch] pt-2 text-xs leading-relaxed text-muted-foreground">
        Weather data by{" "}
        <a href={OPEN_METEO} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          Open-Meteo.com
        </a>{" "}
        (CC BY 4.0). This device asks it directly for the city you choose, to the nearest 11 km or so. Your cities are kept
        on this device only.
      </p>
    </div>
  );
}
