import React from "react";
import { XCircleIcon } from "@heroicons/react/24/outline";

export interface TelegramAddBotModalProps {
  showAddForm: boolean;
  onClose: () => void;
  newBotLabel: string;
  setNewBotLabel: (val: string) => void;
  newBotToken: string;
  setNewBotToken: (val: string) => void;
  onConnect: () => void;
  isLoading: boolean;
  derivedTheme: string;
}

export function TelegramAddBotModal({
  showAddForm,
  onClose,
  newBotLabel,
  setNewBotLabel,
  newBotToken,
  setNewBotToken,
  onConnect,
  isLoading,
  derivedTheme,
}: TelegramAddBotModalProps) {
  if (!showAddForm) return null;

  return (
    <div
      className={`rounded-xl border p-6 shadow-sm transition-all ${
        derivedTheme === "dark"
          ? "border-border bg-muted"
          : "border-border bg-white"
      }`}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2
          className={`text-base font-bold ${
            derivedTheme === "dark" ? "text-white" : "text-foreground"
          }`}
        >
          Connect New Bot
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="text-muted-foreground transition-colors hover:text-foreground dark:hover:text-muted-foreground"
        >
          <XCircleIcon className="h-6 w-6" />
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label
            className={`block text-xs font-semibold ${
              derivedTheme === "dark" ? "text-muted-foreground" : "text-foreground"
            } mb-1`}
          >
            Label (Optional)
          </label>
          <input
            type="text"
            value={newBotLabel}
            onChange={(e) => setNewBotLabel(e.target.value)}
            placeholder="e.g. Sales Bot, Support Team"
            className={`w-full rounded-xl border p-3 text-xs outline-none transition focus:border-info focus:ring-1 focus:ring-info ${
              derivedTheme === "dark"
                ? "border-border bg-muted text-foreground placeholder-muted-foreground"
                : "border-border bg-white text-foreground placeholder-muted-foreground"
            }`}
          />
        </div>
        <div>
          <label
            className={`block text-xs font-semibold ${
              derivedTheme === "dark" ? "text-muted-foreground" : "text-foreground"
            } mb-1`}
          >
            Bot API Token <span className="text-destructive">*</span>
          </label>
          <input
            type="text"
            value={newBotToken}
            onChange={(e) => setNewBotToken(e.target.value)}
            placeholder="123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
            className={`w-full rounded-xl border p-3 font-mono text-xs outline-none transition focus:border-info focus:ring-1 focus:ring-info ${
              derivedTheme === "dark"
                ? "border-border bg-muted text-foreground placeholder-muted-foreground"
                : "border-border bg-white text-foreground placeholder-muted-foreground"
            }`}
          />
        </div>
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onConnect}
            disabled={isLoading || !newBotToken}
            className={`flex-1 rounded-xl py-2.5 text-xs font-semibold transition-all ${
              isLoading || !newBotToken
                ? "cursor-not-allowed bg-info text-white dark:bg-info/50"
                : "bg-info text-info-foreground hover:bg-info shadow-xs"
            }`}
          >
            {isLoading ? "Connecting..." : "Connect Bot"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="rounded-xl border border-border px-5 py-2.5 text-xs font-semibold text-foreground transition hover:bg-muted dark:border-border dark:text-muted-foreground dark:hover:bg-muted"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}