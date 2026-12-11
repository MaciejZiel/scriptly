import { PointerEvent, RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { blockEnd, type SpeechRate } from "@/lib/speechRate";
import { formatTimecode } from "@/lib/transcript";

// Words per second that fill the strip's full width. Fixed, so a fast talker looks wider than a
// slow one across recordings instead of every recording being stretched to its own peak.
export const FULL_WIDTH_RATE = 4;
// The reading line sits a third of the way down the text area, below the sticky toolbar.
const READING_LINE = 0.3;
const PAD = 10;
const LABEL_STEPS_MIN = [1, 2, 5, 10, 15, 20, 30, 60, 120];

type Geometry = { x0: number; tape: number; compact: boolean };

function geometry(width: number): Geometry {
  // Wide: time labels on the left, the tape, then the match ticks. Narrow (phones): tape and ticks only.
  return width < 60 ? { x0: 6, tape: 26, compact: true } : { x0: 46, tape: 30, compact: false };
}

/** The mirrored outline of the speech rate: wide where people talk fast, a thread where nobody talks. */
export function tapePath(rate: SpeechRate, height: number, g: Geometry) {
  const y = (seconds: number) => PAD + (seconds / rate.total) * (height - PAD * 2);
  const mid = g.x0 + g.tape / 2;
  const half = (value: number) => (value > 0 ? Math.max(0.6, (Math.min(value, FULL_WIDTH_RATE) / FULL_WIDTH_RATE) * (g.tape / 2)) : 0.4);
  const right: string[] = [];
  const left: string[] = [];
  rate.rates.forEach((value, index) => {
    const at = y(Math.min(rate.total, (index + 0.5) * rate.windowSeconds)).toFixed(1);
    const h = half(value);
    right.push(`${(mid + h).toFixed(1)},${at}`);
    left.unshift(`${(mid - h).toFixed(1)},${at}`);
  });
  return `${mid},${y(0)} ${right.join(" ")} ${mid},${y(rate.total)} ${left.join(" ")}`;
}

/** Labels every few minutes, as far apart as the strip's height allows. */
export function labelTimes(total: number, height: number) {
  const perPixel = total / Math.max(1, height - PAD * 2);
  const step = (LABEL_STEPS_MIN.find((minutes) => (minutes * 60) / perPixel >= 64) ?? 240) * 60;
  const times: number[] = [];
  for (let t = 0; t < total - step * 0.4; t += step) times.push(t);
  return [...times, total];
}

type View = { start: number; end: number; head: number };

type TapeSpineProps = {
  rate: SpeechRate;
  /** The reader's scrolling element, and the element whose children carry data-block. */
  scrollRef: RefObject<HTMLElement>;
  bodyRef: RefObject<HTMLElement>;
  /** Start of each rendered block, in the order they appear. */
  starts: number[];
  hits: number[];
  currentHit: number;
  /** Changes whenever the blocks are rendered differently (layout, search), to measure again. */
  layoutKey: string;
};

/**
 * The recording as a strip of tape down the edge of the reader: its width is the speech rate, the
 * bracket is the part on screen, the signal line is the reading head, ticks are search matches.
 * Pressing or dragging on it scrolls the reader to that moment.
 *
 * It is hidden from assistive technology on purpose. It only repeats what the page already gives in
 * text and with the keyboard: the timecodes, scrolling, and the search counter with its arrows. A
 * pointer-only scrubber announced as an image or a slider would be a second, worse way to do the same.
 */
export function TapeSpine({ rate, scrollRef, bodyRef, starts, hits, currentHit, layoutKey }: TapeSpineProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const draggingRef = useRef(false);
  const hereRef = useRef<Element | null>(null);

  const g = geometry(size.width);
  const usable = Math.max(1, size.height - PAD * 2);
  const y = useCallback((seconds: number) => PAD + (seconds / rate.total) * usable, [rate.total, usable]);
  const timeAt = (offsetY: number) => Math.min(rate.total, Math.max(0, ((offsetY - PAD) / usable) * rate.total));

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => setSize({ width: svg.clientWidth, height: svg.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const blocks = useCallback(
    () => Array.from(bodyRef.current?.querySelectorAll<HTMLElement>("[data-block]") ?? []),
    [bodyRef],
  );

  /** The reading line, in viewport pixels, and the top of the text area under the sticky toolbar. */
  const lines = useCallback(() => {
    const scroller = scrollRef.current!;
    const box = scroller.getBoundingClientRect();
    const toolbar = scroller.querySelector<HTMLElement>("[data-reader-toolbar]")?.offsetHeight ?? 0;
    const top = box.top + toolbar;
    return { box, top, reading: top + (box.bottom - top) * READING_LINE };
  }, [scrollRef]);

  /** Index of the last block whose top is at or above `pixel` (viewport coordinates), or -1. */
  const blockAt = (elements: HTMLElement[], pixel: number) => {
    let low = 0;
    let high = elements.length - 1;
    let found = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (elements[middle].getBoundingClientRect().top <= pixel) {
        found = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    return found;
  };

  const measure = useCallback(() => {
    const scroller = scrollRef.current;
    const elements = blocks();
    if (!scroller || elements.length === 0 || elements.length !== starts.length) return;
    const { box, top, reading } = lines();
    const timeAtPixel = (pixel: number) => {
      const index = blockAt(elements, pixel);
      if (index < 0) return { index: 0, time: starts[0] };
      const rect = elements[index].getBoundingClientRect();
      const fraction = rect.height > 0 ? Math.min(1, Math.max(0, (pixel - rect.top) / rect.height)) : 0;
      const end = blockEnd(starts, index, rate.total);
      return { index, time: starts[index] + fraction * (end - starts[index]) };
    };
    const head = timeAtPixel(reading);
    setView({ start: timeAtPixel(top).time, end: timeAtPixel(box.bottom).time, head: head.time });

    // The block at the reading head gets its timecode lit; set directly so the text does not re-render.
    const here = elements[head.index];
    if (hereRef.current !== here) {
      hereRef.current?.removeAttribute("data-here");
      here.setAttribute("data-here", "");
      hereRef.current = here;
    }
  }, [blocks, lines, rate.total, scrollRef, starts]);

  // The lit timecode belongs to the strip: clear it when the strip goes away.
  useEffect(
    () => () => {
      hereRef.current?.removeAttribute("data-here");
      hereRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    scroller.addEventListener("scroll", schedule, { passive: true });
    // Fonts loading or the window resizing moves the text under a still scroll position.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (bodyRef.current) observer?.observe(bodyRef.current);
    observer?.observe(scroller);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", schedule);
      observer?.disconnect();
    };
  }, [measure, scrollRef, bodyRef, layoutKey]);

  /** Scrolls the reader so that `seconds` sits on the reading line. */
  function seek(seconds: number) {
    const scroller = scrollRef.current;
    const elements = blocks();
    if (!scroller || elements.length === 0) return;
    let index = 0;
    for (let i = 0; i < starts.length && starts[i] <= seconds; i++) index = i;
    const end = blockEnd(starts, index, rate.total);
    const fraction = end > starts[index] ? Math.min(1, (seconds - starts[index]) / (end - starts[index])) : 0;
    const { box, reading } = lines();
    const rect = elements[index].getBoundingClientRect();
    const target = rect.top - box.top + scroller.scrollTop + fraction * rect.height;
    scroller.scrollTop = target - (reading - box.top);
  }

  function offsetY(event: PointerEvent<SVGSVGElement>) {
    return event.clientY - event.currentTarget.getBoundingClientRect().top;
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    draggingRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    seek(timeAt(offsetY(event)));
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    if (draggingRef.current) seek(timeAt(offsetY(event)));
    // The hover cue is for a mouse or trackpad; on touch the finger is the cue.
    // Pointer capture keeps reporting moves past the strip while dragging; keep the cue on it.
    if (event.pointerType === "mouse") setHoverY(Math.min(Math.max(offsetY(event), 0), size.height));
  }

  function stopDragging(event: PointerEvent<SVGSVGElement>) {
    draggingRef.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  const path = useMemo(
    () => (size.height > 0 ? tapePath(rate, size.height, geometry(size.width)) : ""),
    [rate, size.height, size.width],
  );
  const labels = useMemo(() => labelTimes(rate.total, size.height), [rate.total, size.height]);

  const left = g.x0 - 6;
  const span = g.tape + 12;
  const tickX = g.x0 + g.tape + (g.compact ? 2 : 4);
  const headY = view ? y(view.head) : null;
  const hoverTime = hoverY === null ? null : timeAt(hoverY);

  return (
    <div aria-hidden="true" className="relative min-h-0 select-none py-2" data-testid="tape-spine">
      <svg
        className="block h-full w-full cursor-pointer touch-none overflow-visible"
        onPointerCancel={stopDragging}
        onPointerDown={handlePointerDown}
        onPointerLeave={() => setHoverY(null)}
        onPointerMove={handlePointerMove}
        onPointerUp={stopDragging}
        ref={svgRef}
      >
        {size.height > 0 ? (
          <>
            {view ? (
              <g className="fill-foreground">
                <rect fillOpacity={0.09} height={Math.max(6, y(view.end) - y(view.start))} rx={3} width={span} x={left} y={y(view.start)} />
                <rect className="fill-muted-foreground" height={Math.max(6, y(view.end) - y(view.start))} rx={1} width={2} x={left} y={y(view.start)} />
              </g>
            ) : null}
            <polygon className="fill-tape" points={path} />
            <g className="fill-signal">
              {hits.map((time, index) => {
                const current = index === currentHit;
                return (
                  <rect
                    height={current ? 4 : 2}
                    key={index}
                    rx={1}
                    width={(current ? 8 : 6) - (g.compact ? 2 : 0)}
                    x={tickX}
                    y={y(time) - (current ? 2 : 1)}
                  />
                );
              })}
              {headY !== null ? <rect height={2} width={span} x={left} y={headY - 1} /> : null}
            </g>
            {hoverTime !== null && hoverY !== null ? (
              <rect className="fill-foreground" fillOpacity={0.55} height={1} width={span} x={left} y={hoverY} />
            ) : null}
            {g.compact ? null : (
              <g className="num text-[11px] [font-stretch:80%]">
                {labels
                  .filter((time) => Math.abs(y(time) - (hoverY ?? headY ?? -99)) > 12 && Math.abs(y(time) - (headY ?? -99)) > 12)
                  .map((time) => (
                    <text className="fill-faint" key={time} x={0} y={y(time) + 4}>
                      {formatTimecode(time)}
                    </text>
                  ))}
                {hoverTime !== null && hoverY !== null ? (
                  <text className="fill-foreground" x={0} y={hoverY + 4}>
                    {formatTimecode(hoverTime)}
                  </text>
                ) : headY !== null && view ? (
                  <text className="fill-signal font-semibold" x={0} y={headY + 4}>
                    {formatTimecode(view.head)}
                  </text>
                ) : null}
              </g>
            )}
          </>
        ) : null}
      </svg>
    </div>
  );
}
