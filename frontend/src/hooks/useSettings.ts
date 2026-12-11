import { useCallback, useEffect, useState } from "react";

import { getSettings, patchSetting } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, SettingsMap } from "@/types";

const DEFAULT_SETTINGS: SettingsMap = {
  gemini_api_key: "",
};

export type SaveSettingOptions = { allowClear?: boolean };

/** Settings need write access; pass enabled=false on a read-only copy so nothing is requested. */
export function useSettings(enabled = true) {
  const [settings, setSettings] = useState<SettingsMap>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [savingKey, setSavingKey] = useState<keyof SettingsMap | null>(null);

  const refreshSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSettings(await getSettings());
    } catch (nextError) {
      setError(normalizeApiError(nextError));
    } finally {
      setLoading(false);
    }
  }, []);

  const saveSetting = useCallback(
    async (key: keyof SettingsMap, value: string, options: SaveSettingOptions = {}) => {
      setSavingKey(key);
      setError(null);
      try {
        const updatedSettings = await patchSetting(key, value, { allowClear: options.allowClear });
        setSettings(updatedSettings);
        return updatedSettings;
      } catch (nextError) {
        const normalizedError = normalizeApiError(nextError);
        setError(normalizedError);
        throw normalizedError;
      } finally {
        setSavingKey(null);
      }
    },
    [],
  );

  useEffect(() => {
    if (enabled) void refreshSettings();
    else setLoading(false);
  }, [enabled, refreshSettings]);

  return {
    settings,
    loading,
    error,
    savingKey,
    refreshSettings,
    saveSetting,
  };
}
