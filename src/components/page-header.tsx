export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="suite-page-header mb-8 flex flex-wrap items-start justify-between gap-5">
      <div className="min-w-0 max-w-2xl flex-auto">
        <h1 className="font-sans text-3xl font-bold leading-tight tracking-tight text-[color:var(--ink)] sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 text-sm leading-6 text-[color:var(--ink-muted)] sm:text-base">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
