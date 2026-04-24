import { ComponentType, RefObject, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  CircleHelp,
  FileText,
  Layers,
  LibraryBig,
  LucideProps,
  Upload,
} from "lucide-react";

import { Button } from "@/components/ui/button";

export type TourStep = {
  id: string;
  title: string;
  description: string;
  /** Optional target reference — kept for API compatibility, not used for positioning */
  targetRef?: RefObject<HTMLElement | null>;
  placement?: "top" | "right" | "bottom" | "left";
  offsetX?: number;
  offsetY?: number;
};

type StepIconMap = Record<string, ComponentType<LucideProps>>;

const DEFAULT_ICONS: StepIconMap = {
  header: CircleHelp,
  history: LibraryBig,
  fetch: Upload,
  workspace: FileText,
};

function resolveIcon(id: string): ComponentType<LucideProps> {
  return DEFAULT_ICONS[id] ?? Layers;
}

export function OnboardingTour({
  steps,
  open,
  onComplete,
}: {
  steps: TourStep[];
  open: boolean;
  onComplete: () => void | Promise<void>;
}) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setCurrentStepIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        void onComplete();
      }
    }

    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [onComplete, open]);

  if (!open || typeof document === "undefined" || steps.length === 0) {
    return null;
  }

  const currentStep = steps[currentStepIndex];
  const isLastStep = currentStepIndex === steps.length - 1;
  const Icon = resolveIcon(currentStep.id);

  function goNext() {
    if (isLastStep) {
      void onComplete();
      return;
    }
    setCurrentStepIndex((step) => step + 1);
  }

  function goBack() {
    setCurrentStepIndex((step) => Math.max(0, step - 1));
  }

  return createPortal(
    <div
      aria-describedby="tour-description"
      aria-labelledby="tour-title"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/75 backdrop-blur-[2px] p-4"
      role="dialog"
    >
      <div
        className="relative w-full max-w-[420px] overflow-hidden rounded-xl border border-border/60 bg-card shadow-2xl shadow-black/40"
      >
        <div className="flex items-center justify-between border-b border-border/50 bg-muted/20 px-4 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
            Quick tour
          </p>
          <p className="font-mono text-[10px] text-muted-foreground/70">
            {currentStepIndex + 1} / {steps.length}
          </p>
        </div>

        <div className="flex flex-col items-center gap-5 px-6 pt-8 pb-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary ring-1 ring-primary/25">
            <Icon size={26} strokeWidth={1.75} />
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight text-foreground" id="tour-title">
              {currentStep.title}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground" id="tour-description">
              {currentStep.description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 pb-4">
          {steps.map((step, index) => (
            <span
              aria-current={index === currentStepIndex ? "step" : undefined}
              className={
                index === currentStepIndex
                  ? "h-1.5 w-6 rounded-full bg-primary"
                  : "h-1.5 w-1.5 rounded-full bg-muted-foreground/30"
              }
              key={step.id}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/50 bg-muted/10 px-4 py-3">
          <Button onClick={() => void onComplete()} size="sm" variant="ghost">
            Skip
          </Button>
          <div className="flex gap-2">
            {currentStepIndex > 0 ? (
              <Button onClick={goBack} size="sm" variant="outline">
                Back
              </Button>
            ) : null}
            <Button onClick={goNext} size="sm">
              {isLastStep ? "Got it" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
