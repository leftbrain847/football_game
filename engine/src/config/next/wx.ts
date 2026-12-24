/** Conditions (lane WX of docs/away/queue.md). Weather, stamina and penalties, each with its own switch. Off by default: with `enabled` false nothing here is read. */
import { DEFAULT_NEXT_WEATHER, type NextWeatherConfig } from './wx_weather';

export interface NextWxConfig {
  enabled: boolean;
  weather: NextWeatherConfig;
}

export const DEFAULT_NEXT_WX: NextWxConfig = { enabled: false, weather: DEFAULT_NEXT_WEATHER };
