import { ChevronDown, ChevronRight } from "lucide-react";
import { useState, type PropsWithChildren, type ReactNode } from "react";

interface PanelSectionProps extends PropsWithChildren {
  title: string;
  defaultOpen?: boolean;
  trailing?: ReactNode;
  className?: string;
}

export function PanelSection({
  title,
  defaultOpen = true,
  trailing,
  className = "",
  children,
}: PanelSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`panel-section ${className}`}>
      <button
        className="panel-section__header"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{title}</span>
        <span className="panel-section__header-end">
          {trailing}
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>
      {open && <div className="panel-section__body">{children}</div>}
    </section>
  );
}
