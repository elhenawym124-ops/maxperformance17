import React from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import {
  useTelegramSettingsController,
  TelegramSettingsHeader,
  TelegramBotsTab,
  TelegramUserbotsTab,
} from "./telegram-settings";

const TelegramSettings: React.FC = () => {
  const {
    derivedTheme,
    activeTab,
    setActiveTab,
    bots,
    isLoading,
    isChecking,
    showAddForm,
    setShowAddForm,
    newBotToken,
    setNewBotToken,
    newBotLabel,
    setNewBotLabel,
    userbots,
    showAddUserbotForm,
    setShowAddUserbotForm,
    connectionStep,
    newUserbotLabel,
    setNewUserbotLabel,
    newUserbotApiId,
    setNewUserbotApiId,
    newUserbotApiHash,
    setNewUserbotApiHash,
    newUserbotPhone,
    setNewUserbotPhone,
    verificationCode,
    setVerificationCode,
    password,
    setPassword,
    showApiHash,
    setShowApiHash,
    showPassword,
    setShowPassword,
    handleStartConnection,
    handleAskReconnect,
    handleVerifyCode,
    handleDeleteUserbot,
    handleConnect,
    handleDisconnect,
    handleToggleInbox,
    resetForm,
  } = useTelegramSettingsController();

  if (isChecking) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Loading Telegram Status...</div>;
  }

  return (
    <div
      className={`p-6 w-full ${
        derivedTheme === "dark" ? "bg-muted text-foreground" : "bg-white text-foreground"
      }`}
    >
      <TelegramSettingsHeader
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        botsCount={bots.length}
        userbotsCount={userbots.length}
        derivedTheme={derivedTheme}
      />

      <div
        dir="rtl"
        className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm"
      >
        <div className="flex items-center gap-2.5">
          <Send className="size-4 shrink-0 text-primary" />
          <div>
            <p className="font-bold text-foreground">ربط تليجرام المالك بالمساعد الذكي ومدير الوكالة</p>
            <p className="text-xs text-muted-foreground">
              بعد إضافة بوت الشركة أدناه، اربط حسابك الشخصي لتتحدث مباشرة مع مدير الوكالة على تليجرام بخصوصية كاملة.
            </p>
          </div>
        </div>
        <Link
          to="/connect/telegram"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:opacity-95"
        >
          ربط حساب المالك
        </Link>
      </div>

      <div className="mt-6">
        {activeTab === "bots" && (
          <TelegramBotsTab
            bots={bots}
            isLoading={isLoading}
            showAddForm={showAddForm}
            setShowAddForm={setShowAddForm}
            newBotLabel={newBotLabel}
            setNewBotLabel={setNewBotLabel}
            newBotToken={newBotToken}
            setNewBotToken={setNewBotToken}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            derivedTheme={derivedTheme}
          />
        )}

        {activeTab === "userbots" && (
          <TelegramUserbotsTab
            userbots={userbots}
            isLoading={isLoading}
            showAddUserbotForm={showAddUserbotForm}
            setShowAddUserbotForm={setShowAddUserbotForm}
            connectionStep={connectionStep}
            newUserbotLabel={newUserbotLabel}
            setNewUserbotLabel={setNewUserbotLabel}
            newUserbotApiId={newUserbotApiId}
            setNewUserbotApiId={setNewUserbotApiId}
            newUserbotApiHash={newUserbotApiHash}
            setNewUserbotApiHash={setNewUserbotApiHash}
            newUserbotPhone={newUserbotPhone}
            setNewUserbotPhone={setNewUserbotPhone}
            verificationCode={verificationCode}
            setVerificationCode={setVerificationCode}
            password={password}
            setPassword={setPassword}
            showApiHash={showApiHash}
            setShowApiHash={setShowApiHash}
            showPassword={showPassword}
            setShowPassword={setShowPassword}
            onStartConnection={handleStartConnection}
            onAskReconnect={handleAskReconnect}
            onVerifyCode={handleVerifyCode}
            onDeleteUserbot={handleDeleteUserbot}
            onToggleInbox={handleToggleInbox}
            onResetForm={resetForm}
            derivedTheme={derivedTheme}
          />
        )}
      </div>
    </div>
  );
};

export default TelegramSettings;
