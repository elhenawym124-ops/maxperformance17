import { useTranslation } from "react-i18next";
import { getSavedEducationTabLabel } from "../../../config/educationLabels";
import { useSidebarSettings } from "../../../contexts/SidebarSettingsContext";

/** The page's name exactly as the side menu shows it, including a name the company chose. */
export function useEducationTabLabel(tabId: string): string {
  const { t, i18n } = useTranslation();
  const settings = useSidebarSettings()?.educationSettings;
  const isEn = i18n?.language === "en";
  const key = tabId.replace(/(^|-)([a-z])/g, (_, _dash: string, letter: string) => letter.toUpperCase());
  return getSavedEducationTabLabel(settings, tabId, isEn) ?? t(`sidebar.education${key}`);
}
