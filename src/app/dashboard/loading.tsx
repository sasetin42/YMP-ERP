export default function DashboardLoading() {
  return (
    <div className="space-y-4 p-1" aria-busy="true" aria-label="Loading page">
      <div className="h-8 w-64 max-w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-4 w-40 max-w-full animate-pulse rounded bg-muted/70" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-xl border border-border/60 bg-card"
          />
        ))}
      </div>
      <div className="h-[46vh] min-h-[240px] animate-pulse rounded-xl border border-border/60 bg-card" />
    </div>
  );
}
