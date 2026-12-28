import { z } from "zod";
import type { Provider } from "../../packages/sdk/contract";
import type { Settings, Weather } from "./manifest";

const cities: Record<Settings["location"], [number, number]> = {
  Vancouver: [49.28, -123.12],
  Seattle: [47.61, -122.33],
  Toronto: [43.65, -79.38],
  London: [51.51, -0.13],
  Tokyo: [35.68, 139.69],
};
const chance = z.number().int().min(0).max(100);
const observation = z.object({
  current: z.object({
    temperature_2m: z.number(),
    weather_code: z.number().int().min(0).max(99),
    is_day: z.union([z.literal(0), z.literal(1)]),
  }),
});
const hourly = z.object({
  time: z.array(z.iso.datetime({ local: true, precision: -1 })).length(4),
  temperature_2m: z.array(z.number()).length(4),
  precipitation_probability: z.array(chance).length(4),
});

function describe(code: number, day: boolean): [string, Weather["icon"]] {
  if (code < 2)
    return [code === 1 ? "Mostly clear" : day ? "Sunny" : "Clear", day ? "sun" : "moon"];
  if (code === 2) return ["Partly cloudy", day ? "cloudSun" : "cloudMoon"];
  if (code === 3) return ["Overcast", "cloud"];
  if ([45, 48].includes(code)) return ["Fog", "fog"];
  if ([51, 53, 55].includes(code)) return ["Drizzle", "rain"];
  if ([56, 57, 66, 67].includes(code)) return ["Freezing rain", "rain"];
  if ([61, 63, 65].includes(code))
    return [code === 61 ? "Light rain" : code === 65 ? "Heavy rain" : "Rain", "rain"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ["Snow", "snow"];
  if ([80, 81, 82].includes(code)) return ["Showers", "rain"];
  if ([95, 96, 99].includes(code)) return ["Thunderstorms", "storm"];
  throw new Error("Unsupported weather code");
}

export const provider: Provider<Settings, Weather> = {
  refreshMs: 15 * 60_000,
  expireMs: 60 * 60_000,
  async load(config, ctx) {
    ctx.signal.throwIfAborted();
    const { location, units, view } = config;
    const degrees = (c: number) => Math.round(units === "celsius" ? c : (c * 9) / 5 + 32);
    const live = ctx.mode === "live";
    const morning = ctx.mode === "morning";
    let [conditions, icon] = describe(morning ? 2 : 61, morning);
    let temperature = morning ? 14 : 12;
    let hours: Weather["hours"] = [];
    if (live) {
      const [lat, lon] = cities[location];
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        timezone: "auto",
        current: "temperature_2m,weather_code,is_day",
        ...(view === "current"
          ? {}
          : { hourly: "temperature_2m,precipitation_probability", forecast_hours: "4" }),
      }).toString();
      const response = await fetch(url, {
        signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(6000)]),
      });
      if (!response.ok) throw new Error("Weather unavailable");
      const body = await response.json();
      const { current } = observation.parse(body);
      temperature = current.temperature_2m;
      [conditions, icon] = describe(current.weather_code, current.is_day === 1);
      if (view !== "current") {
        const forecast = hourly.parse(body.hourly);
        // The first hourly slot is the current hour, not the next one.
        hours = forecast.time.slice(1).map((time, i) => ({
          label: time.slice(11, 16),
          degrees: degrees(forecast.temperature_2m[i + 1]),
          chance: forecast.precipitation_probability[i + 1],
        }));
      }
    } else if (view !== "current") {
      hours = (morning ? [20, 25, 30] : [60, 50, 40]).map((chance, i) => ({
        label: String((morning ? 9 : 19) + i).padStart(2, "0") + ":00",
        degrees: degrees(temperature + (morning ? 1 : -1) * (i + 1)),
        chance,
      }));
    }
    if (view === "precipitation") {
      conditions = hours[0].chance + (live ? "% precip." : "% rain");
      icon = "rain";
    }
    return { location, units, view, live, conditions, icon, degrees: degrees(temperature), hours };
  },
};
