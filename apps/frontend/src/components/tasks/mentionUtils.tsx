import React from "react";

// \w knows Latin letters only, so Arabic names need the Unicode classes.
const MENTION = /(@[\p{L}\p{N}]+_[\p{L}\p{N}_]+)/gu;

export const extractMentions = (text: string): string[] =>
  (text.match(MENTION) || []).map((mention) => mention.substring(1));

export const toMentionText = (user: { firstName: string; lastName: string }): string =>
  `@${user.firstName}_${user.lastName}`.replace(/\s+/g, "_");

export const renderWithMentions = (text: string): React.ReactNode => {
  const parts = text.split(MENTION);

  return parts.map((part, index) => {
    if (part.startsWith("@")) {
      return (
        <span key={index} className="text-indigo-600 font-medium">
          {part}
        </span>
      );
    }

    return part;
  });
};
