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
import { useCreateCustomer } from "@/hooks/use-cable"
import Notify from "@/lib/notification"
import type { Customer } from "@/lib/types/cable"
import { cn } from "@/lib/utils"

type Props = {
  customers: Customer[]
  value: { id: number; name: string } | null | undefined
  disabled?: boolean
  onSelect: (customerId: number) => void
}

/**
 * Customer picker for the QA dashboard: search the customers, or type a new name and create it.
 * A new customer only gets a name; the admin can add the other details later.
 */
export function CustomerCombobox({ customers, value, disabled, onSelect }: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const createCustomer = useCreateCustomer()

  const query = search.trim()
  const matches = customers.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))
  const exactMatch = customers.some((c) => c.name.toLowerCase() === query.toLowerCase())

  function pick(customerId: number) {
    setOpen(false)
    setSearch("")
    if (customerId !== value?.id) onSelect(customerId)
  }

  function create() {
    if (!query) return
    createCustomer.mutate(
      { name: query },
      {
        onSuccess: (customer) => {
          Notify.success(`Customer "${customer.name}" created.`)
          pick(customer.id)
        },
        onError: (error) => {
          const message = Array.isArray(error.message) ? error.message.join(", ") : error.message
          Notify.error(message || "Could not create the customer.")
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
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value?.name ?? "Select customer"}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search or type a new customer..." value={search} onValueChange={setSearch} />
          <CommandList>
            {matches.length === 0 && !query && <CommandEmpty>No customers yet.</CommandEmpty>}
            {matches.length > 0 && (
              <CommandGroup heading="Customers">
                {matches.map((customer) => (
                  <CommandItem key={customer.id} value={customer.id.toString()} onSelect={() => pick(customer.id)}>
                    <Check className={cn(customer.id === value?.id ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{customer.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {query && !exactMatch && (
              <>
                {matches.length > 0 && <CommandSeparator />}
                <CommandGroup>
                  <CommandItem value={`create:${query}`} onSelect={create} disabled={createCustomer.isPending}>
                    {createCustomer.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                    Create customer "{query}"
                  </CommandItem>
                </CommandGroup>
              </>
            )}
            {!query && (
              <>
                {matches.length > 0 && <CommandSeparator />}
                <CommandGroup>
                  {/* Not selectable: tells the tester how to add a customer that isn't listed. */}
                  <CommandItem value="create-hint" disabled>
                    <Plus />
                    Type a name above to create a new customer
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
