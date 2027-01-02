import { useEffect, useLayoutEffect, useState } from "react";

export type TourStep = {
  id: string;
  title: string;
  body: string;
  selectors: string[];
};

type Rect = { top: number; left: number; width: number; height: number };

function visibleTarget(selectors: string[]) {
  for (const selector of selectors) {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const match = nodes.find((node) => {
      const style = window.getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
    });
    if (match) return match;
  }
  return null;
}

export function SpotlightTour({
  steps,
  onClose,
}: {
  steps: TourStep[];
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const step = steps[index];

  const measure = () => {
    if (!step) return;
    const target = visibleTarget(step.selectors);
    if (!target) {
      setRect(null);
      return;
    }
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    const box = target.getBoundingClientRect();
    setRect({
      top: Math.max(8, box.top - 8),
      left: Math.max(8, box.left - 8),
      width: box.width + 16,
      height: box.height + 16,
    });
  };

  useLayoutEffect(() => {
    measure();
  }, [index, step]);

  useEffect(() => {
    const onWin = () => measure();
    window.addEventListener("resize", onWin);
    window.addEventListener("scroll", onWin, true);
    const timer = window.setTimeout(measure, 280);
    return () => {
      window.removeEventListener("resize", onWin);
      window.removeEventListener("scroll", onWin, true);
      window.clearTimeout(timer);
    };
  }, [index, step]);

  if (!step) return null;

  const last = index === steps.length - 1;
  const tooltipTop = rect ? Math.min(window.innerHeight - 220, rect.top + rect.height + 12) : 96;
  const tooltipLeft = rect ? Math.min(Math.max(12, rect.left), window.innerWidth - 332) : 16;

  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {!rect ? <div className="tour-scrim" /> : null}
      {rect ? (
        <div
          className="tour-hole"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        />
      ) : null}
      <div className="tour-card" style={{ top: tooltipTop, left: tooltipLeft }}>
        <div className="tour-kicker mono">
          {index + 1} / {steps.length}
        </div>
        <h2 id="tour-title">{step.title}</h2>
        <p>{step.body}</p>
        <div className="tour-actions">
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Skip tour
          </button>
          <div className="row">
            {index > 0 ? (
              <button className="btn" type="button" onClick={() => setIndex((value) => value - 1)}>
                Back
              </button>
            ) : null}
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                if (last) onClose();
                else setIndex((value) => value + 1);
              }}
            >
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export const DASHBOARD_TOUR_STEPS: TourStep[] = [
  {
    id: "create-job",
    title: "Create a Job",
    body: "Open a job from the pipeline with a client, site address and priority. That job becomes the spine for dispatch and documents.",
    selectors: ['[data-tour="create-job"]'],
  },
  {
    id: "assign-techs",
    title: "Assign Technicians",
    body: "Open a job and assign welders, electricians or other trades from the roster in one tap. Availability updates as they go on site.",
    selectors: ['[data-tour="assign-techs"]', '[data-tour="nav-jobs"]'],
  },
  {
    id: "build-pdf",
    title: "Build & Export PDF",
    body: "Draft a quotation or tax invoice, watch the A4 preview, then download, print or share the branded PDF from the browser.",
    selectors: ['[data-tour="build-pdf"]'],
  },
  {
    id: "brand-studio",
    title: "Brand Studio & Templates",
    body: "Set logo, colours, tax details, payment methods and the default A/B/C template. Replay this tour or onboarding anytime from Brand Studio.",
    selectors: ['[data-tour="brand-studio"]', '[data-tour="nav-more"]'],
  },
];
