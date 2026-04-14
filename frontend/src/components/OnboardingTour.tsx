import { RefObject, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { Badge } from "@/components/ui/badge";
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

  const gap = 18;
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
      <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]" />

      {targetRect ? (
        <div
          className="absolute rounded-[1.75rem] border border-primary/70 shadow-[0_0_0_9999px_rgba(2,6,23,0.68)] transition-all duration-300"
          style={{
            top: `${targetRect.top - 8}px`,
            left: `${targetRect.left - 8}px`,
            width: `${targetRect.width + 16}px`,
            height: `${targetRect.height + 16}px`,
          }}
        />
      ) : null}

      <div
        className="pointer-events-auto absolute w-[min(380px,calc(100vw-2rem))] transition-all duration-300"
        style={coachmarkStyle}
      >
        <Card className="border-primary/30 bg-popover/95">
          <CardHeader className="pb-4">
            <Badge className="w-fit" variant="secondary">
              Step {currentStepIndex + 1} of {steps.length}
            </Badge>
            <CardTitle className="display-title text-2xl">{currentStep.title}</CardTitle>
            <CardDescription className="leading-6 text-muted-foreground">{currentStep.description}</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-3">
            <Button onClick={() => void onComplete()} size="sm" variant="ghost">
              Skip tour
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
