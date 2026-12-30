import React, { useMemo } from "react";
import { settingRows, settingText, useAcademyInfo } from "./academyData";
import "../../styles/academy-sketch.css";

interface BranchItem {
  name: string;
  address: string;
  mapUrl: string;
  phone: string;
  hours: string;
}

const isOnline = (name: string): boolean => /أونلاين|اونلاين|online/i.test(name);
const isSafeMapUrl = (value: string): boolean => /^https?:\/\//i.test(value.trim());

export const SketchBranches: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const { data: academy } = useAcademyInfo();
  const title = settingText(settings?.["title"], "قريبين منك.");
  const subtitle = settingText(settings?.["subtitle"], "");

  const items = useMemo<BranchItem[]>(() => {
    const custom = settingRows(settings?.["items"])
      .filter((parts) => Boolean(parts[0]))
      .map((parts) => ({
        name: parts[0] ?? "",
        address: parts[1] ?? "",
        mapUrl: parts[2] ?? "",
        phone: parts[3] ?? "",
        hours: "",
      }));
    if (custom.length > 0) return custom;

    return (academy?.branches ?? [])
      .filter((branch) => Boolean(branch.name?.trim()))
      .map((branch) => ({
        name: branch.name.trim(),
        address: branch.address?.trim() || "",
        mapUrl: branch.mapUrl?.trim() || "",
        phone: branch.phone?.trim() || "",
        hours: branch.hours?.trim() || "",
      }));
  }, [academy?.branches, settings]);

  if (items.length === 0) return null;

  return (
    <section id="branches" className="sk sk-branches" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <h2>{title}</h2>
        {subtitle ? <p className="sk-lead">{subtitle}</p> : null}
        <div className="sk-places">
          {items.map((branch, index) => {
            const cleanPhone = branch.phone.replace(/[^\d+]/g, "");
            return (
              <div
                key={`${branch.name}-${index}`}
                className={isOnline(branch.name) ? "sk-place sk-place-on" : "sk-place"}
              >
                <h3>{branch.name}</h3>
                {branch.address ? <p>{branch.address}</p> : null}
                {branch.hours ? <p className="sk-place-hours">{branch.hours}</p> : null}
                {branch.mapUrl || cleanPhone ? (
                  <div className="sk-place-links">
                    {branch.mapUrl && isSafeMapUrl(branch.mapUrl) ? (
                      <a href={branch.mapUrl} target="_blank" rel="noopener noreferrer">
                        الطريق على الخريطة
                      </a>
                    ) : null}
                    {cleanPhone ? (
                      <a href={`tel:${cleanPhone}`}>
                        <bdi dir="ltr" className="sk-num">
                          {branch.phone}
                        </bdi>
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
