import { RefObject, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type TourPlacement = "top" | "right" | "bottom" | "left";

export type TourStep = {
  id: string;
  title: string;
  description: string;
  placement?: TourPlacement;
  targetRef: RefObject<HTMLElement | null>;
};

type TourRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

function getRect(target: HTMLElement | null): TourRect | null {
  if (!target) {
    return null;
  }

  const rect = target.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  };
}

function getCoachmarkPosition(rect: TourRect | null, placement: TourPlacement) {
  if (!rect) {
    return {
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
    };
  }

  const gap = 14;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  switch (placement) {
    case "top":
      return {
        top: `${Math.max(rect.top - gap, 24)}px`,
        left: `${centerX}px`,
        transform: "translate(-50%, -100%)",
      };
    case "right":
      return {
        top: `${centerY}px`,
        left: `${rect.left + rect.width + gap}px`,
        transform: "translate(0, -50%)",
      };
    case "left":
      return {
        top: `${centerY}px`,
        left: `${Math.max(rect.left - gap, 24)}px`,
        transform: "translate(-100%, -50%)",
      };
    case "bottom":
    default:
      return {
        top: `${rect.top + rect.height + gap}px`,
        left: `${centerX}px`,
        transform: "translate(-50%, 0)",
      };
  }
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
  const [targetRect, setTargetRect] = useState<TourRect | null>(null);

  const currentStep = steps[currentStepIndex];

  useEffect(() => {
    if (!open) {
      return;
    }

    currentStep.targetRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
      inline: "center",
    });

    function updateRect() {
      setTargetRect(getRect(currentStep.targetRef.current));
    }

    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);

    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [currentStep, open]);

  useEffect(() => {
    if (!open) {
      setCurrentStepIndex(0);
    }
  }, [open]);

  const coachmarkStyle = useMemo(
    () => getCoachmarkPosition(targetRect, currentStep.placement ?? "bottom"),
    [currentStep.placement, targetRect],
  );

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[100]">
      <div className="absolute inset-0 bg-background/70" />

      {targetRect ? (
        <div
          className="absolute rounded-xl border border-primary/50 shadow-[0_0_0_9999px_rgba(3,7,18,0.58)] transition-all duration-200"
          style={{
            top: `${targetRect.top - 6}px`,
            left: `${targetRect.left - 6}px`,
            width: `${targetRect.width + 12}px`,
            height: `${targetRect.height + 12}px`,
          }}
        />
      ) : null}

      <div
        className="pointer-events-auto absolute w-[min(340px,calc(100vw-2rem))] transition-all duration-200"
        style={coachmarkStyle}
      >
        <Card className="surface-panel">
          <CardHeader className="space-y-3 pb-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">Guided tour</p>
              <div className="flex items-center gap-1.5">
                {steps.map((step, index) => (
                  <span
                    className={index === currentStepIndex ? "h-1.5 w-5 rounded-full bg-primary" : "h-1.5 w-1.5 rounded-full bg-muted-foreground/40"}
                    key={step.id}
                  />
                ))}
              </div>
            </div>
            <CardTitle className="text-base font-semibold tracking-tight">{currentStep.title}</CardTitle>
            <CardDescription className="leading-6 text-muted-foreground">{currentStep.description}</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-3 pt-0">
            <Button onClick={() => void onComplete()} size="sm" variant="ghost">
              Skip
            </Button>
            <div className="flex gap-2">
              {currentStepIndex > 0 ? (
                <Button onClick={() => setCurrentStepIndex((step) => step - 1)} size="sm" variant="outline">
                  Back
                </Button>
              ) : null}
              <Button
                onClick={() => {
                  if (currentStepIndex === steps.length - 1) {
                    void onComplete();
                    return;
                  }
                  setCurrentStepIndex((step) => step + 1);
                }}
                size="sm"
              >
                {currentStepIndex === steps.length - 1 ? "Finish" : "Next"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>,
    document.body,
  );
}
