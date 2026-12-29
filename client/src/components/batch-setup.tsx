import { useMemo, useState } from "react"
import { format } from "date-fns"
import { Check, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  useGetAllCableProfiles,
  useGetAllCustomers,
  useGetAllSfgStages,
  useStartBatch,
  useUpdateBatch,
} from "@/hooks/use-cable"
import { CustomerCombobox } from "@/components/customer-combobox"
import { FIBER_TYPE_GROUPS, isKnownFiberType } from "@/lib/fiber-types"
import Notify from "@/lib/notification"
import type { Batch, BatchInUseError, UpdateBatchPayload } from "@/lib/types/cable"

type Props = {
  /** The batch open on the dashboard, if any. */
  batch: Batch | undefined
  currentUserId: number | undefined
  /** A batch was started, opened or taken over: show it. */
  onOpen: (batch: Batch) => void
  /** The cable profile changed: the testing session must be opened again on the new profile. */
  onProfileChanged: () => void
}

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: string | string[] } | null)?.message
  if (Array.isArray(message)) return message.join(", ")
  return message || fallback
}

function isBatchInUse(error: unknown): error is BatchInUseError {
  return (error as { code?: string } | null)?.code === "BATCH_IN_USE"
}

function testerName(user: { first_name?: string; last_name?: string } | null | undefined): string {
  return [user?.first_name, user?.last_name].filter(Boolean).join(" ") || "Another tester"
}

/**
 * Batch Details on the QA dashboard. The tester types the batch (drum) number and presses Done:
 * a new number creates the batch, an existing one opens it. Each dropdown below saves to the batch
 * as soon as it is picked. Remount it (key) when another batch opens so the number box resets.
 */
export function BatchSetup({ batch, currentUserId, onOpen, onProfileChanged }: Props) {
  const [batchNumber, setBatchNumber] = useState(batch?.batch ?? "")
  const [cableTypeFilter, setCableTypeFilter] = useState(batch?.cable_type?.id.toString() ?? "")
  // Another tester holds the batch the tester asked for: confirm before taking it over.
  const [takeOver, setTakeOver] = useState<{ batchName: string; holder: string } | null>(null)
  // Picking another cable profile would delete what is saved: confirm first.
  const [pendingProfileId, setPendingProfileId] = useState<number | null>(null)

  const { data: customers = [], isPending: isCustomersPending } = useGetAllCustomers()
  const { data: sfgStages = [], isPending: isSfgStagesPending } = useGetAllSfgStages()
  const { data: cableProfiles = [], isPending: isCableProfilesPending } = useGetAllCableProfiles()
  const startBatch = useStartBatch()
  const updateBatch = useUpdateBatch()

  const heldByOther = !!batch?.assigned_to && !!currentUserId && batch.assigned_to.id !== currentUserId
  const canEdit = !!batch && !heldByOther && !updateBatch.isPending
  const trimmedNumber = batchNumber.trim()

  const cableTypes = useMemo(() => {
    const byId = new Map<number, string>()
    for (const profile of cableProfiles) {
      if (profile.cable_type) byId.set(profile.cable_type.id, profile.cable_type.name)
    }
    return [...byId].map(([id, name]) => ({ id, name }))
  }, [cableProfiles])

  const profileOptions = useMemo(
    () => cableProfiles.filter((profile) => !cableTypeFilter || profile.cable_type?.id.toString() === cableTypeFilter),
    [cableProfiles, cableTypeFilter]
  )
  const profileValue =
    batch?.cable_profile && profileOptions.some((p) => p.id === batch.cable_profile?.id)
      ? batch.cable_profile.id.toString()
      : ""
  const activeCustomers = customers.filter((c) => c.status || c.id === batch?.customer?.id)

  function openBatch(batchName: string, takeOverBatch: boolean) {
    startBatch.mutate(
      { batch_name: batchName, take_over: takeOverBatch || undefined },
      {
        onSuccess: (opened) => {
          setTakeOver(null)
          onOpen(opened)
        },
        onError: (error) => {
          if (!takeOverBatch && isBatchInUse(error)) {
            setTakeOver({ batchName, holder: error.assigned_to.name })
            return
          }
          setTakeOver(null)
          Notify.error(errorMessage(error, "Could not open the batch."))
        },
      }
    )
  }

  function save(data: UpdateBatchPayload, after?: () => void) {
    if (!batch) return
    updateBatch.mutate(
      { id: batch.id, data },
      {
        onSuccess: () => after?.(),
        onError: (error) => {
          // Results were saved since this screen last loaded the batch: ask before deleting them.
          if (data.cable_profile_id && !data.reset_test_data && error.statusCode === 409) {
            setPendingProfileId(data.cable_profile_id)
            return
          }
          Notify.error(errorMessage(error, "Could not save the batch."))
        },
      }
    )
  }

  function saveProfile(profileId: number, resetTestData: boolean) {
    const profile = cableProfiles.find((p) => p.id === profileId)
    save(
      {
        cable_profile_id: profileId,
        ...(profile?.cable_type ? { cable_type_id: profile.cable_type.id } : {}),
        ...(resetTestData ? { reset_test_data: true } : {}),
      },
      onProfileChanged
    )
  }

  function handleProfileChange(value: string) {
    const profileId = parseInt(value)
    if (!batch || profileId === batch.cable_profile?.id) return
    if (batch.cable_profile && batch.testing?.has_saved_data) {
      setPendingProfileId(profileId)
      return
    }
    saveProfile(profileId, false)
  }

  const pendingProfileName = cableProfiles.find((p) => p.id === pendingProfileId)?.cable_profile_name
  const fiberTypeIsCustom = !!batch?.fiber_type && !isKnownFiberType(batch.fiber_type)

  return (
    <div className="flex flex-col gap-2">
      <form
        className="grid grid-cols-10 items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (trimmedNumber) openBatch(trimmedNumber, false)
        }}
      >
        <label htmlFor="batch-number" className="col-span-2 font-medium text-foreground">
          Batch / Drum No.
        </label>
        <Input
          id="batch-number"
          className="col-span-6"
          placeholder="Enter batch number"
          autoComplete="off"
          value={batchNumber}
          onChange={(e) => setBatchNumber(e.target.value)}
        />
        <Button
          type="submit"
          className="col-span-2 h-8 w-full text-xs"
          disabled={!trimmedNumber || trimmedNumber === batch?.batch || startBatch.isPending}
        >
          {startBatch.isPending ? <Loader2 className="animate-spin" /> : <Check />}
          Done
        </Button>
      </form>

      {heldByOther && batch && (
        <div className="flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{testerName(batch.assigned_to)} is testing this batch.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setTakeOver({ batchName: batch.batch, holder: testerName(batch.assigned_to) })}
          >
            Test as mine
          </Button>
        </div>
      )}

      <div className="grid grid-cols-10 items-center gap-2">
        <label className="col-span-2 font-medium text-foreground">Plant</label>
        <Input readOnly className="col-span-3" value={batch?.plant?.plant_name ?? ""} title={batch?.plant?.location} />
        <label className="col-span-2 font-medium text-foreground">Customer</label>
        <div className="col-span-3">
          <CustomerCombobox
            customers={activeCustomers}
            value={batch?.customer}
            disabled={!canEdit || isCustomersPending}
            onSelect={(customerId) => save({ customer_id: customerId })}
          />
        </div>
      </div>

      <div className="grid grid-cols-10 items-center gap-2">
        <label className="col-span-2 font-medium text-foreground">SFG Stage</label>
        <div className="col-span-3">
          <Select
            value={batch?.sfg_stage?.id.toString() ?? ""}
            onValueChange={(value) => save({ sfg_stage_id: parseInt(value) })}
          >
            <SelectTrigger className="w-full" disabled={!canEdit || isSfgStagesPending}>
              <SelectValue placeholder="Select stage" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>SFG Stages</SelectLabel>
                {sfgStages
                  .filter((stage) => !stage.deleted && (stage.status || stage.id === batch?.sfg_stage?.id))
                  .map((stage) => (
                    <SelectItem key={stage.id} value={stage.id.toString()}>
                      {stage.name}
                    </SelectItem>
                  ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <label className="col-span-2 font-medium text-foreground">Fiber Type</label>
        <div className="col-span-3">
          <Select value={batch?.fiber_type ?? ""} onValueChange={(value) => save({ fiber_type: value })}>
            <SelectTrigger className="w-full" disabled={!canEdit}>
              <SelectValue placeholder="Select fiber type" />
            </SelectTrigger>
            <SelectContent>
              {fiberTypeIsCustom && batch && (
                <SelectGroup>
                  <SelectLabel>Current</SelectLabel>
                  <SelectItem value={batch.fiber_type}>{batch.fiber_type}</SelectItem>
                </SelectGroup>
              )}
              {FIBER_TYPE_GROUPS.map((group) => (
                <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.types.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-10 items-center gap-2">
        <label className="col-span-2 font-medium text-foreground">Cable Type</label>
        <div className="col-span-3">
          {/* Only narrows the profile list; the batch's cable type is saved with the profile. */}
          <Select value={cableTypeFilter} onValueChange={setCableTypeFilter}>
            <SelectTrigger className="w-full" disabled={!canEdit || isCableProfilesPending}>
              <SelectValue placeholder="Select cable type" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Cable Types</SelectLabel>
                {cableTypes.map((type) => (
                  <SelectItem key={type.id} value={type.id.toString()}>
                    {type.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <label className="col-span-2 font-medium text-foreground">Profile</label>
        <div className="col-span-3">
          <Select value={profileValue} onValueChange={handleProfileChange}>
            <SelectTrigger className="w-full" disabled={!canEdit || isCableProfilesPending}>
              <SelectValue placeholder={isCableProfilesPending ? "Loading..." : "Select profile"} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Cable Profiles</SelectLabel>
                {profileOptions.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id.toString()}>
                    {profile.cable_profile_name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-10 items-center gap-2">
        <label className="col-span-2 font-medium text-foreground">Created On</label>
        <Input
          readOnly
          className="col-span-3"
          value={batch?.created_at ? format(new Date(batch.created_at), "dd-MM-yyyy HH:mm") : ""}
        />
        <label className="col-span-2 font-medium text-foreground">Status</label>
        <Input readOnly className="col-span-3" value={batch ? (batch.status ? "Active" : "Inactive") : ""} />
      </div>

      {updateBatch.isPending && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" /> Saving...
        </p>
      )}
      {!batch && (
        <p className="text-xs text-muted-foreground">
          Enter the batch number and press Done. A new number creates the batch.
        </p>
      )}

      <AlertDialog open={!!takeOver} onOpenChange={(open) => !open && !startBatch.isPending && setTakeOver(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Batch already in use</AlertDialogTitle>
            <AlertDialogDescription>
              {takeOver?.holder} is testing batch {takeOver?.batchName}. Do you really want to continue testing it as
              yours? From now on the fiber tests on this batch are recorded under your name, and {takeOver?.holder} can
              no longer test it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={startBatch.isPending}>No</AlertDialogCancel>
            <AlertDialogAction
              disabled={startBatch.isPending}
              onClick={(e) => {
                // Keep the dialog open until the take-over is saved.
                e.preventDefault()
                if (!takeOver) return
                setBatchNumber(takeOver.batchName)
                openBatch(takeOver.batchName, true)
              }}
            >
              {startBatch.isPending && <Loader2 className="animate-spin" />}
              Yes, test as mine
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingProfileId != null} onOpenChange={(open) => !open && setPendingProfileId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change cable profile?</AlertDialogTitle>
            <AlertDialogDescription>
              Data is already saved for profile {batch?.cable_profile?.cable_profile_name}
              {batch?.testing?.tested_fibers ? ` (${batch.testing.tested_fibers} fiber(s) tested)` : ""}. Switching to{" "}
              {pendingProfileName ?? "the new profile"} clears that data and you have to start the tests again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current profile</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pendingProfileId != null) saveProfile(pendingProfileId, true)
                setPendingProfileId(null)
              }}
            >
              Clear data and change
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
