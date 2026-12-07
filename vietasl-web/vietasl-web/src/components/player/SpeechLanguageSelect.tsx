import { useSettingsStore } from '../../stores/settingsStore';
import type { AppSettings } from '../../types';

export function SpeechLanguageSelect({ disabled }: { disabled?: boolean }) {
  const { settings, updateSetting } = useSettingsStore();
  return (
    <select aria-label="Ngôn ngữ micro" title="Ngôn ngữ micro" disabled={disabled}
      className="max-w-28 rounded-lg border border-black/15 bg-white px-1 py-2 text-xs"
      value={settings.speechLanguage}
      onChange={event => updateSetting('speechLanguage', event.target.value as AppSettings['speechLanguage'])}>
      <option value="vi-VN">Tiếng Việt</option>
      <option value="en-US">English</option>
      <option value="auto">Auto Việt + Anh</option>
    </select>
  );
}
