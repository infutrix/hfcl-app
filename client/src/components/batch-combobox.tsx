import { useEffect, useRef, useState } from "react"
import { ChevronsUpDown, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useSearchBatches } from "@/hooks/use-cable"
import type { Batch } from "@/lib/types/cable"
import { cn } from "@/lib/utils"

const SEARCH_DEBOUNCE_MS = 300

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

/**
 * Batch picker for testers: type part of the batch number (or scan it) to search. Shows the 10
 * newest batches first and loads 10 more each time the list is scrolled to the end.
 */
export function BatchCombobox({
  value,
  onSelect,
  disabled,
}: {
  value: Batch | undefined
  onSelect: (batch: Batch) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const query = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS)

  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useSearchBatches(query, open)
  const batches = data?.pages.flatMap((page) => page.items) ?? []

  // Load the next page when the end of the list scrolls into view. Re-observing after each page
  // keeps loading while the sentinel stays visible (a short first page does not fill the list).
  const listRef = useRef<HTMLDivElement | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!open || !sentinel || !hasNextPage || isFetchingNextPage) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage()
      },
      { root: listRef.current, rootMargin: "48px" }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage, batches.length])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch("")
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value ? value.batch : "Search or scan batch number"}
          </span>
          <ChevronsUpDown data-icon="inline-end" className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Type batch number..." value={search} onValueChange={setSearch} />
          <CommandList ref={listRef}>
            {isPending ? (
              <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground">
                <Loader2 className="animate-spin" /> Loading batches...
              </div>
            ) : isError ? (
              <div className="py-6 text-center text-destructive">Could not load batches.</div>
            ) : (
              <>
                <CommandEmpty>{query ? `No batch matches "${query}".` : "No batches yet."}</CommandEmpty>
                {batches.length > 0 && (
                  <CommandGroup heading={query ? "Matching batches" : "Latest batches"}>
                    {batches.map((batch) => (
                      <CommandItem
                        key={batch.id}
                        value={String(batch.id)}
                        data-checked={value?.id === batch.id}
                        onSelect={() => {
                          onSelect(batch)
                          setOpen(false)
                          setSearch("")
                        }}
                      >
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">{batch.batch}</span>
                          <span className="truncate text-muted-foreground">
                            {[batch.cable_profile?.cable_profile_name, batch.customer?.name]
                              .filter(Boolean)
                              .join(" - ") || "No profile set"}
                          </span>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                <div ref={sentinelRef} aria-hidden className="h-px" />
                {isFetchingNextPage && (
                  <div className="flex items-center justify-center gap-2 py-2 text-muted-foreground">
                    <Loader2 className="animate-spin" /> Loading more...
                  </div>
                )}
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
