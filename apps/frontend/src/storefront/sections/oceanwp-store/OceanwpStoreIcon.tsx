import React from "react";
import { OWS_ICON_SPRITE } from "./OceanwpStoreIconSprite";

export const Icon: React.FC<{
  name: string;
  className?: string;
  width?: number;
  height?: number;
  style?: React.CSSProperties;
}> = ({ name, className = "icon", width, height, style }) => (
  <svg className={className} width={width} height={height} style={style} aria-hidden="true">
    <use href={`#ows-i-${name}`} />
  </svg>
);

export const OwsIconSprite: React.FC = () => <>{OWS_ICON_SPRITE}</>;
