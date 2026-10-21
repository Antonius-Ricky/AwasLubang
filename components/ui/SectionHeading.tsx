import type { ReactNode } from "react";

type Props = {
  /** Small sign-plate label above the title, e.g. "01" or "Fitur". */
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  id?: string;
  as?: "h1" | "h2" | "h3";
};

export function SectionHeading({ eyebrow, title, description, id, as: Tag = "h2" }: Props) {
  return (
    <div className="max-w-2xl">
      {eyebrow && (
        <p className="mb-3 inline-block rounded-sign bg-signal px-2 py-0.5 font-mono text-xs font-bold uppercase tracking-widest text-asphalt">
          {eyebrow}
        </p>
      )}
      <Tag id={id} className="text-4xl text-ivory sm:text-5xl">
        {title}
      </Tag>
      {description && <p className="mt-4 text-lg text-muted">{description}</p>}
    </div>
  );
}
