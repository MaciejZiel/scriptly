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
  offsetX?: number;
  offsetY?: number;
  targetRef: RefObject<HTMLElement | null>;
};

type TourRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

const VIEWPORT_PADDING = 16;
const COACHMARK_WIDTH = 340;
const COACHMARK_ESTIMATED_HEIGHT = 220;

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

function clamp(value: number, min: number, max: number) {
  if (max < min) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

function getHighlightStyle(rect: TourRect | null) {
  if (!rect || typeof window === "undefined") {
    return null;
  }

  const padding = rect.width < 140 && rect.height < 48 ? 3 : 6;
  const top = clamp(rect.top - padding, VIEWPORT_PADDING, window.innerHeight - VIEWPORT_PADDING);
  const left = clamp(rect.left - padding, VIEWPORT_PADDING, window.innerWidth - VIEWPORT_PADDING);
  const maxWidth = window.innerWidth - left - VIEWPORT_PADDING;
  const maxHeight = window.innerHeight - top - VIEWPORT_PADDING;

  return {
    top: `${top}px`,
    left: `${left}px`,
    width: `${clamp(rect.width + padding * 2, 0, maxWidth)}px`,
    height: `${clamp(rect.height + padding * 2, 0, maxHeight)}px`,
  };
}

function getCoachmarkPosition(
  rect: TourRect | null,
  placement: TourPlacement,
  offsetX = 0,
  offsetY = 0,
) {
  if (!rect) {
    return {
      top: `${VIEWPORT_PADDING}px`,
      left: `${VIEWPORT_PADDING}px`,
    };
  }

  if (typeof window === "undefined") {
    return {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
    };
  }

  const gap = 14;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const coachmarkWidth = Math.min(COACHMARK_WIDTH, viewportWidth - VIEWPORT_PADDING * 2);
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  let top: number;
  let left: number;

  switch (placement) {
    case "top":
      top = rect.top - COACHMARK_ESTIMATED_HEIGHT - gap;
      left = centerX - coachmarkWidth / 2;
      break;
    case "right":
      top = rect.height > COACHMARK_ESTIMATED_HEIGHT + 80
        ? rect.top + 28
        : centerY - COACHMARK_ESTIMATED_HEIGHT / 2;
      left = rect.left + rect.width + gap;
      break;
    case "left":
      top = rect.height > COACHMARK_ESTIMATED_HEIGHT + 80
        ? rect.top + 28
        : centerY - COACHMARK_ESTIMATED_HEIGHT / 2;
      left = rect.left - coachmarkWidth - gap;
      break;
    case "bottom":
    default:
      top = rect.top + rect.height + gap;
      left = centerX - coachmarkWidth / 2;
      break;
  }

  if (placement === "bottom" && top + COACHMARK_ESTIMATED_HEIGHT > viewportHeight - VIEWPORT_PADDING) {
    top = rect.top - COACHMARK_ESTIMATED_HEIGHT - gap;
  }
  if (placement === "top" && top < VIEWPORT_PADDING) {
    top = rect.top + rect.height + gap;
  }
  if (placement === "right" && left + coachmarkWidth > viewportWidth - VIEWPORT_PADDING) {
    left = rect.left - coachmarkWidth - gap;
  }
  if (placement === "left" && left < VIEWPORT_PADDING) {
    left = rect.left + rect.width + gap;
  }

  top = clamp(top + offsetY, VIEWPORT_PADDING, viewportHeight - COACHMARK_ESTIMATED_HEIGHT - VIEWPORT_PADDING);
  left = clamp(left + offsetX, VIEWPORT_PADDING, viewportWidth - coachmarkWidth - VIEWPORT_PADDING);

  return {
    top: `${top}px`,
    left: `${left}px`,
    width: `${coachmarkWidth}px`,
  };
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
    () => getCoachmarkPosition(
      targetRect,
      currentStep.placement ?? "bottom",
      currentStep.offsetX ?? 0,
      currentStep.offsetY ?? 0,
    ),
    [currentStep.offsetX, currentStep.offsetY, currentStep.placement, targetRect],
  );
  const highlightStyle = useMemo(() => getHighlightStyle(targetRect), [targetRect]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[100]">
      <div className="absolute inset-0 bg-background/70" />

      {highlightStyle ? (
        <div
          className="absolute rounded-xl border border-primary/50 shadow-[0_0_0_9999px_rgba(3,7,18,0.58)] transition-all duration-200"
          style={highlightStyle}
        />
      ) : null}

      <div
        className="pointer-events-auto absolute transition-all duration-200"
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
