import React from "react";
import type { useCreateAdWizardController } from "./useCreateAdWizardController";

interface WizardStepperProps {
  controller: ReturnType<typeof useCreateAdWizardController>;
}

export const WizardStepper: React.FC<WizardStepperProps> = ({ controller }) => {
  const { wizardSteps, currentStep } = controller;

  return (
    <div className="mb-8 w-full">
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-w-4xl mx-auto px-2 sm:px-4">
        {wizardSteps.map((step) => (
          <div key={step.id} className="flex flex-col items-center relative">
            <div
              className={
                "relative z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all " +
                (currentStep === step.id
                  ? "bg-primary text-primary-foreground ring-4 ring-primary/25"
                  : currentStep > step.id
                    ? "bg-success text-white"
                    : "bg-card border border-border/70 text-muted-foreground")
              }
            >
              {step.icon}
            </div>
            <span
              className={
                "text-[11px] sm:text-xs mt-1.5 font-medium text-center leading-tight " +
                (currentStep === step.id
                  ? "text-primary font-bold"
                  : "text-muted-foreground")
              }
            >
              {step.title}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
