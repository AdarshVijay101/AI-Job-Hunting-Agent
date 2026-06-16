interface TableSkeletonProps {
  cols?: number
  rows?: number
}

export function TableSkeleton({ cols = 5, rows = 6 }: TableSkeletonProps) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 overflow-hidden animate-pulse">
      {/* Filter bar */}
      <div className="px-4 py-3 border-b border-gray-200 dark:border-zinc-800 flex gap-3">
        <div className="h-7 w-48 rounded-md bg-gray-100 dark:bg-zinc-800" />
        <div className="h-7 w-32 rounded-md bg-gray-100 dark:bg-zinc-800" />
      </div>
      {/* Header */}
      <div className="flex px-4 py-2.5 border-b border-gray-200 dark:border-zinc-800 gap-4">
        {Array.from({ length: cols }).map((_, i) => (
          <div key={i} className="h-3 rounded bg-gray-100 dark:bg-zinc-800 flex-1" />
        ))}
      </div>
      {/* Rows */}
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex px-4 py-3 border-b border-gray-200/60 dark:border-zinc-800/60 gap-4">
          {Array.from({ length: cols }).map((_, j) => (
            <div key={j} className="h-4 rounded bg-gray-100/70 dark:bg-zinc-800/70 flex-1" />
          ))}
        </div>
      ))}
    </div>
  )
}
