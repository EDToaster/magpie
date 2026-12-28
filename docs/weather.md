# Weather

In Studio, select a city, Celsius or Fahrenheit, and current conditions, precipitation or a three-hour outlook. Morning and evening use fictional examples regardless of city. Live mode also works in preview and shows the selected city, so choose a location suitable for guests.

Only the server contacts the [Open-Meteo forecast API](https://open-meteo.com/en/docs), using the preset city centre rather than GPS or resident information. Times are local to the selected city. Precipitation is the probability for the hour ending at the next whole hour, not a daily total. The host refreshes every 15 minutes and expires readings after one hour. Requests time out after six seconds; failures are reported to the host rather than replaced with synthetic weather.

Weather data by [Open-Meteo](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Magpie rounds and converts temperatures and translates weather codes into icons and descriptions. The [free endpoint is for non-commercial use](https://open-meteo.com/en/terms), including personal home automation.
