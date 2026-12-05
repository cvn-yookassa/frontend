// Shared Tailwind recipes. A component composes these instead of new CSS,
// so every button, field and card has the same size, spacing and states.
const press =
  "inline-flex items-center justify-center gap-2 min-h-10 px-3 rounded-lg text-sm font-medium whitespace-nowrap transition-[background-color,border-color,color,opacity,transform] duration-150 active:translate-y-px disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

export const ui = {
  btn: press + " border border-line bg-card hover:bg-soft",
  primary: press + " border border-ink bg-ink text-paper hover:opacity-90",
  ghost: press + " text-accent hover:bg-accent-soft",
  link: "inline-flex items-center gap-1 py-1 text-[13px] text-mute transition-colors hover:text-ink [&_svg]:size-3.5",
  icon: "inline-grid size-10 place-items-center rounded-lg text-mute transition-colors hover:bg-soft hover:text-ink [&_svg]:size-[18px]",
  chip: "inline-flex min-h-8 items-center rounded-full border border-line bg-card px-3 font-mono text-[13px] font-semibold transition-colors hover:border-accent hover:text-accent",
  label: "grid gap-2 text-[13px]",
  input:
    "block w-full min-h-10 rounded-lg border border-line bg-paper px-3 text-sm transition-shadow placeholder:text-mute focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent-soft",
  help: "text-xs text-mute",
  card: "grid gap-4 rounded-2xl border border-line bg-card p-6 shadow-[0_1px_2px_#0000000a] max-sm:p-4",
  eyebrow: "block text-xs text-mute",
  h3: "text-xl font-semibold tracking-tight",
  hint: "text-[13px] text-mute",
  feedback: "rounded-lg bg-soft px-4 py-3",
  row: "group flex w-full min-h-13 items-center gap-3 border-b border-line px-1 py-3 text-left transition-colors hover:bg-soft [&>svg:last-child]:size-4 [&>svg:last-child]:text-mute [&>svg:last-child]:transition-transform hover:[&>svg:last-child]:translate-x-0.5",
  feedRow:
    "group flex w-full min-h-13 items-center gap-3 rounded-lg border border-line bg-card px-4 py-3 text-left transition-colors hover:bg-soft [&>svg:last-child]:size-4 [&>svg:last-child]:text-mute",
  actions: "flex flex-wrap items-center gap-2",
  // ui-sdk SegmentedControl parts.
  segRoot:
    "relative isolate inline-flex max-w-full flex-wrap gap-0.5 rounded-[10px] bg-soft p-[3px]",
  segItem:
    "min-h-[34px] rounded-lg px-3 text-sm text-mute transition-colors hover:text-ink data-checked:font-semibold data-checked:text-ink disabled:opacity-40",
  segIndicator:
    "absolute -z-10 top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) w-(--segmented-control-indicator-width) h-(--segmented-control-indicator-height) rounded-lg bg-card shadow-sm transition-all duration-200 ease-out data-[activation-direction=none]:transition-none not-data-visible:hidden",
  // ui-sdk Collapsible parts.
  disclosure: "border-t border-line",
  disclosureTrigger:
    "flex w-full items-center justify-between py-3 text-sm font-medium transition-colors hover:text-accent [&_svg]:size-4 [&_svg]:text-mute [&_svg]:transition-transform data-open:[&_svg]:rotate-180",
  disclosurePanel:
    "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-starting-style:h-0 data-ending-style:h-0",
};

const tones = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-danger-soft text-danger",
  "": "bg-soft text-mute",
};
export const badge = (tone = "") =>
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold " +
  (tones[tone] || tones[""]);

// Joins conditional classes into one string for components that forward `class`.
export const cx = (...parts) => parts.flat().filter(Boolean).join(" ");
