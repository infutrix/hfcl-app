import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { format } from "date-fns"
import { CheckCircle2, Clock3, Hand, LoaderCircle, Play, Plus, Search, type LucideIcon } from "lucide-react"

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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AppHeader, PageHeader, UserInfo } from "@/components/app-header"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useMe } from "@/hooks/use-auth"
import { useGetOperatorBatches, useGetOperatorDashboardStats, usePickBatch, useSearchBatches } from "@/hooks/use-cable"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import Notify from "@/lib/notification"
import type { Batch } from "@/lib/types/cable"

const SESSION_STATUS = {
  0: { label: "Pending", variant: "warning" },
  1: { label: "In Progress", variant: "info" },
  2: { label: "Completed", variant: "success" },
} as const

/** A stat card: small label and icon on top, the big value, and one helper line. */
function KpiCard({
  label,
  icon: Icon,
  value,
  helper,
}: {
  label: string
  icon: LucideIcon
  value: number | undefined
  helper: string
}) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardAction>
          <Icon className="size-4 text-muted-foreground" />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="text-3xl leading-none font-semibold tabular-nums">{value}</div>
        <p className="text-xs text-muted-foreground">{helper}</p>
      </CardContent>
    </Card>
  )
}

type BatchSetup = {
  sfgStage?: string | null
  cableType?: string | null
  cableProfile?: string | null
  fiberType?: string | null
  customer?: string | null
}

const BATCH_SETUP_HEADS = ["SFG Stage", "Cable Type", "Cable Profile", "Fiber Type", "Customer"]

/** The batch's preset configuration, one cell per BATCH_SETUP_HEADS column. */
function BatchSetupCells({ sfgStage, cableType, cableProfile, fiberType, customer }: BatchSetup) {
  return (
    <>
      <TableCell>{sfgStage || "-"}</TableCell>
      <TableCell>{cableType || "-"}</TableCell>
      <TableCell>{cableProfile || "-"}</TableCell>
      <TableCell>{fiberType || "-"}</TableCell>
      <TableCell>{customer || "-"}</TableCell>
    </>
  )
}

function formatDateTime(value: string) {
  return format(new Date(value), "dd-MM-yyyy hh:mm a")
}

export default function BatchesDashboard() {
  const { data: currentUser, isLoading: isUserLoading } = useMe()
  const { data: stats, isLoading: isStatsLoading } = useGetOperatorDashboardStats()
  const { data: batches, isLoading: isBatchesLoading } = useGetOperatorBatches()
  // My Tests lists only unfinished work; completed batches are counted in the Completed card.
  const openBatches = batches?.filter((session) => session.status !== 2) ?? []

  if (isStatsLoading || isBatchesLoading || isUserLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <LoaderCircle className="size-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const userName = [currentUser?.first_name, currentUser?.last_name].filter(Boolean).join(" ")

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader crumbs={[{ label: "Dashboard" }]}>
        <UserInfo name={userName} role={currentUser?.userRole.role} />
      </AppHeader>
      <div className="@container/main flex flex-1 flex-col">
        <div className="flex flex-col gap-6 p-6">
          <PageHeader
            title="Dashboard"
            description={`Welcome back${userName ? `, ${userName}` : ""}. Continue your open tests or pick up a new batch.`}
            actions={
              // Opens a blank QA dashboard: typing a batch number there creates the batch.
              <Button asChild>
                <Link to="/qa-dashboard">
                  <Plus data-icon="inline-start" />
                  Start New Batch
                </Link>
              </Button>
            }
          />
          {/* Stats */}
          <div className="grid gap-4 md:grid-cols-3">
            <KpiCard label="Pending" icon={Clock3} value={stats?.pending_count} helper="Waiting to start" />
            <KpiCard
              label="In Progress"
              icon={LoaderCircle}
              value={stats?.in_progress_count}
              helper="Currently processing"
            />
            <KpiCard
              label="Completed"
              icon={CheckCircle2}
              value={stats?.completed_count}
              helper="Successfully finished"
            />
          </div>

          {/* The tester's own batches that are still pending or in progress */}
          <Card>
            <CardHeader>
              <CardTitle>My Tests</CardTitle>
              <CardDescription>Batches you started or picked up that are still pending or in progress.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>S.no.</TableHead>
                    <TableHead>Batch / Drum No.</TableHead>
                    {BATCH_SETUP_HEADS.map((head) => (
                      <TableHead key={head}>{head}</TableHead>
                    ))}
                    <TableHead>Status</TableHead>
                    <TableHead>Last Updated</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!openBatches.length && (
                    <TableRow>
                      <TableCell
                        colSpan={BATCH_SETUP_HEADS.length + 5}
                        className="py-6 text-center text-muted-foreground"
                      >
                        No open tests. Pick up a batch below to start testing.
                      </TableCell>
                    </TableRow>
                  )}
                  {openBatches.map((session, index) => {
                    const status = SESSION_STATUS[session.status]
                    return (
                      <TableRow key={session.id}>
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell className="font-medium">{session.batch_name}</TableCell>
                        <BatchSetupCells
                          sfgStage={session.sfg_stage?.name}
                          cableType={session.cable_type?.name}
                          cableProfile={session.cable_profile?.cable_profile_name}
                          fiberType={session.fiber_type}
                          customer={session.customer?.name}
                        />
                        <TableCell>
                          <Badge variant={status?.variant ?? "outline"}>{status?.label ?? "Unknown"}</Badge>
                        </TableCell>
                        <TableCell>{formatDateTime(session.modified_at)}</TableCell>
                        <TableCell>
                          <Button size="sm" asChild>
                            <Link
                              to={{
                                pathname: "/qa-dashboard",
                                // Stage, profile and fiber type come from the batch itself.
                                search: `?batch_id=${session.batch?.id ?? ""}&otdr_id=${session.otdr_device?.id ?? ""}`,
                              }}
                            >
                              Start Working
                              <Play data-icon="inline-end" />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <AvailableBatches />
        </div>
      </div>
    </div>
  )
}

/**
 * Batches an admin has set up that nobody has picked up yet. Picking one up makes it the tester's:
 * no other tester can test it afterwards.
 */
function AvailableBatches() {
  const navigate = useNavigate()
  const [search, setSearch] = useState("")
  const query = useDebouncedValue(search.trim(), 300)
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useSearchBatches(
    query,
    true,
    "available"
  )
  const pickBatch = usePickBatch()
  const [batchToPick, setBatchToPick] = useState<Batch | null>(null)

  const available = data?.pages.flatMap((page) => page.items) ?? []
  const total = data?.pages[0]?.total ?? 0

  async function confirmPick() {
    if (!batchToPick) return
    try {
      const picked = await pickBatch.mutateAsync(batchToPick.id)
      Notify.success(`Batch ${picked.batch} is yours. Start testing.`)
      navigate({ pathname: "/qa-dashboard", search: `?batch_id=${picked.id}` })
    } catch (error) {
      Notify.error((error as { message?: string | string[] })?.message ?? "Could not pick up the batch.")
    } finally {
      setBatchToPick(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Available Batches</CardTitle>
        <CardDescription>
          New batches nobody has picked up yet{total ? ` (${total})` : ""}. Once you pick one up, only you can test it.
        </CardDescription>
        <CardAction>
          <InputGroup className="w-64">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search batch number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search available batches"
            />
          </InputGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Batch / Drum No.</TableHead>
              {BATCH_SETUP_HEADS.map((head) => (
                <TableHead key={head}>{head}</TableHead>
              ))}
              <TableHead>Created</TableHead>
              <TableHead>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(isPending || isError || available.length === 0) && (
              <TableRow>
                <TableCell
                  colSpan={BATCH_SETUP_HEADS.length + 3}
                  className={isError ? "py-6 text-center text-destructive" : "py-6 text-center text-muted-foreground"}
                >
                  {isPending
                    ? "Loading batches..."
                    : isError
                      ? "Could not load the available batches."
                      : query
                        ? `No available batch matches "${query}".`
                        : "No batches are waiting to be picked up."}
                </TableCell>
              </TableRow>
            )}
            {available.map((batch) => (
              <TableRow key={batch.id}>
                <TableCell className="font-medium">{batch.batch}</TableCell>
                <BatchSetupCells
                  sfgStage={batch.sfg_stage?.name}
                  cableType={batch.cable_type?.name}
                  cableProfile={batch.cable_profile?.cable_profile_name}
                  fiberType={batch.fiber_type}
                  customer={batch.customer?.name}
                />
                <TableCell>{formatDateTime(batch.created_at)}</TableCell>
                <TableCell>
                  <Button size="sm" onClick={() => setBatchToPick(batch)} disabled={pickBatch.isPending}>
                    Pick Up &amp; Start
                    <Hand data-icon="inline-end" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {hasNextPage && (
          <Button
            variant="outline"
            className="self-center"
            onClick={() => void fetchNextPage()}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? "Loading..." : "Load more"}
          </Button>
        )}
      </CardContent>

      <AlertDialog open={!!batchToPick} onOpenChange={(open) => !open && !pickBatch.isPending && setBatchToPick(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pick up batch {batchToPick?.batch}?</AlertDialogTitle>
            <AlertDialogDescription>
              Only you will be able to test this batch. Another tester can take it over only if an admin releases it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pickBatch.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pickBatch.isPending}
              onClick={(e) => {
                e.preventDefault()
                void confirmPick()
              }}
            >
              {pickBatch.isPending ? "Picking up..." : "Pick Up & Start Testing"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
