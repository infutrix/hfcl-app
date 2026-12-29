import { useState } from "react"
import { Check, ChevronsUpDown, Loader2, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useCreateFiberType } from "@/hooks/use-cable"
import Notify from "@/lib/notification"
import type { FiberType } from "@/lib/types/cable"
import { cn } from "@/lib/utils"

type Props = {
  fiberTypes: FiberType[]
  /** The batch's fiber type name, which may be one that is no longer in the list. */
  value: string | null | undefined
  disabled?: boolean
  /** The list could not be loaded (for example a server without the fiber types update). */
  loadError?: boolean
  onSelect: (name: string) => void
}

/**
 * Fiber type picker for the QA dashboard: search the shared list, or type a new name and add it.
 * The list comes grouped by category (Single Mode, Multi Mode, ..., Other) and keeps that order.
 */
export function FiberTypeCombobox({ fiberTypes, value, disabled, loadError, onSelect }: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const createFiberType = useCreateFiberType()

  const query = search.trim()
  const matches = fiberTypes.filter((t) => t.name.toLowerCase().includes(query.toLowerCase()))
  const exactMatch = fiberTypes.some((t) => t.name.toLowerCase() === query.toLowerCase())
  const groups = matches.reduce<{ category: string; types: FiberType[] }[]>((acc, type) => {
    const group = acc.find((g) => g.category === type.category)
    if (group) group.types.push(type)
    else acc.push({ category: type.category, types: [type] })
    return acc
  }, [])

  function pick(name: string) {
    setOpen(false)
    setSearch("")
    if (name !== value) onSelect(name)
  }

  function create() {
    if (!query) return
    createFiberType.mutate(
      { name: query },
      {
        onSuccess: (fiberType) => {
          Notify.success(`Fiber type "${fiberType.name}" added.`)
          pick(fiberType.name)
        },
        onError: (error) => {
          const message = Array.isArray(error.message) ? error.message.join(", ") : error.message
          Notify.error(message || "Could not add the fiber type.")
        },
      }
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value || "Select fiber type"}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search or type a new fiber type..." value={search} onValueChange={setSearch} />
          <CommandList>
            {loadError && <CommandEmpty>Could not load the fiber types from the server.</CommandEmpty>}
            {!loadError && matches.length === 0 && !query && <CommandEmpty>No fiber types yet.</CommandEmpty>}
            {groups.map((group) => (
              <CommandGroup key={group.category} heading={group.category}>
                {group.types.map((type) => (
                  <CommandItem key={type.id} value={type.id.toString()} onSelect={() => pick(type.name)}>
                    <Check className={cn(type.name === value ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{type.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {!loadError && query && !exactMatch && (
              <>
                {matches.length > 0 && <CommandSeparator />}
                <CommandGroup>
                  <CommandItem value={`create:${query}`} onSelect={create} disabled={createFiberType.isPending}>
                    {createFiberType.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                    Add fiber type "{query}"
                  </CommandItem>
                </CommandGroup>
              </>
            )}
            {!loadError && !query && (
              <>
                {matches.length > 0 && <CommandSeparator />}
                <CommandGroup>
                  {/* Not selectable: tells the tester how to add a fiber type that isn't listed. */}
                  <CommandItem value="add-hint" disabled>
                    <Plus />
                    Type a name above to add a new fiber type
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
