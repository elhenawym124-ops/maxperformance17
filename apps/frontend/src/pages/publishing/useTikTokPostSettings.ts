import { useEffect, useRef, useState } from "react";
import { getTikTokCreatorInfo } from "../../services/socialPublishingService";
import { extractErrorMessage } from "./publishingUtils";
import {
  defaultTikTokPostSettings,
  type CreatorInfoState,
  type TikTokPostSettings,
} from "./TikTokPostFields";

export function useTikTokPostSettings(selectedTikTokKey: string) {
  const [creatorInfoByRef, setCreatorInfoByRef] = useState<
    Record<string, CreatorInfoState>
  >({});
  const [settingsByRef, setSettingsByRef] = useState<
    Record<string, TikTokPostSettings>
  >({});
  const [videoDurationSec, setVideoDurationSec] = useState<number | null>(null);
  const requestedTikTokRefs = useRef(new Set<string>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedTikTokKey) return;
    selectedTikTokKey.split("|").forEach((ref) => {
      if (!ref || requestedTikTokRefs.current.has(ref)) return;
      requestedTikTokRefs.current.add(ref);
      setCreatorInfoByRef((prev) => ({
        ...prev,
        [ref]: { loading: true, options: [], error: "" },
      }));
      getTikTokCreatorInfo(ref)
        .then((info) => {
          if (!mountedRef.current) return;
          setCreatorInfoByRef((prev) => ({
            ...prev,
            [ref]: {
              loading: false,
              options: Array.isArray(info?.privacyLevelOptions)
                ? info.privacyLevelOptions
                : [],
              error: "",
              nickname: info?.nickname || null,
              displayName: info?.displayName || null,
              commentDisabled: Boolean(info?.commentDisabled),
              duetDisabled: Boolean(info?.duetDisabled),
              stitchDisabled: Boolean(info?.stitchDisabled),
              maxVideoPostDurationSec:
                typeof info?.maxVideoPostDurationSec === "number"
                  ? info.maxVideoPostDurationSec
                  : null,
              directPostAudited: info?.directPostAudited === true,
            },
          }));
        })
        .catch((err) => {
          if (!mountedRef.current) return;
          requestedTikTokRefs.current.delete(ref);
          setCreatorInfoByRef((prev) => ({
            ...prev,
            [ref]: {
              loading: false,
              options: [],
              error: extractErrorMessage(err),
            },
          }));
        });
    });
  }, [selectedTikTokKey]);

  const settingsFor = (ref: string): TikTokPostSettings =>
    settingsByRef[ref] || defaultTikTokPostSettings();

  const removeSettings = (ref: string) => {
    setSettingsByRef((prev) => {
      if (!(ref in prev)) return prev;
      const next = { ...prev };
      delete next[ref];
      return next;
    });
  };

  const resetSettings = () => {
    setSettingsByRef({});
    setVideoDurationSec(null);
  };

  return {
    creatorInfoByRef,
    settingsByRef,
    setSettingsByRef,
    settingsFor,
    removeSettings,
    resetSettings,
    videoDurationSec,
    setVideoDurationSec,
  };
}
