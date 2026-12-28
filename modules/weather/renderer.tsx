import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from "lucide-react";
import type { Renderer as Component } from "../../packages/sdk/contract";
import type { Weather } from "./manifest";
import "./style.css";

const icons = {
  cloud: Cloud,
  fog: CloudFog,
  storm: CloudLightning,
  cloudMoon: CloudMoon,
  rain: CloudRain,
  snow: CloudSnow,
  cloudSun: CloudSun,
  moon: Moon,
  sun: Sun,
};

export const Renderer: Component<Weather> = ({ data, variant }) => {
  const Icon = icons[data.icon];
  const large = variant === "expanded" || variant === "focus";
  const forecast = data.view === "forecast" || (large && data.view === "precipitation");
  return (
    <div className="weather-module" data-size={variant}>
      {large && <div className="weather-city">{data.location}</div>}
      <div className="weather">
        <Icon aria-hidden="true" />
        {data.degrees}°{large && (data.units === "celsius" ? "C" : "F")}
        <span>{data.conditions}</span>
      </div>
      {forecast && variant !== "glance" && (
        <div className="weather-hours">
          {data.hours.map((hour, i) => (
            <div key={i}>
              <small>{hour.label}</small>
              {data.view === "precipitation" ? hour.chance + "%" : hour.degrees + "°"}
            </div>
          ))}
        </div>
      )}
      {data.live && (
        <div className="weather-credit">
          {!large && data.location + " · "}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
        </div>
      )}
    </div>
  );
};
