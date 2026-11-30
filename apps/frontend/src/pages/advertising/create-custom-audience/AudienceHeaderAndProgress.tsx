import React from "react";
import { ArrowLeftIcon, CheckCircleIcon } from "@heroicons/react/24/outline";

interface AudienceHeaderAndProgressProps {
  currentStep: number;
  onBack: () => void;
}

export const AudienceHeaderAndProgress: React.FC<AudienceHeaderAndProgressProps> = ({
  currentStep,
  onBack,
}) => {
  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <button
            onClick={onBack}
            aria-label="الرجوع إلى إدارة الجماهير"
            className="flex items-center gap-2 text-foreground hover:text-foreground mb-4"
          >
            <ArrowLeftIcon className="w-5 h-5" />
            رجوع
          </button>
          <h1 className="text-3xl font-bold text-foreground">
            إنشاء جمهور مخصص جديد
          </h1>
          <p className="mt-2 text-sm text-foreground">
            اتبع الخطوات لإنشاء جمهور مخصص لحملاتك الإعلانية
          </p>
        </div>
      </div>

      {/* Progress Steps */}
      <div className="bg-white p-6 rounded-lg shadow">
        <div className="flex items-center justify-between">
          {[1, 2, 3].map((step) => (
            <React.Fragment key={step}>
              <div className="flex flex-col items-center flex-1">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    step < currentStep
                      ? "bg-success text-white"
                      : step === currentStep
                        ? "bg-primary text-white"
                        : "bg-muted text-foreground"
                  }`}
                >
                  {step < currentStep ? (
                    <CheckCircleIcon className="w-6 h-6" />
                  ) : (
                    <span className="tabular-nums">{step}</span>
                  )}
                </div>
                <p
                  className={`mt-2 text-sm font-medium ${
                    step <= currentStep ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {step === 1 && "معلومات الجمهور"}
                  {step === 2 && "الإعدادات"}
                  {step === 3 && "المراجعة"}
                </p>
              </div>
              {step < 3 && (
                <div
                  className={`flex-1 h-1 mx-4 ${
                    step < currentStep ? "bg-success" : "bg-muted"
                  }`}
                />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    </>
  );
};
