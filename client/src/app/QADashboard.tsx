import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ArrowLeft, EthernetPort, Loader2, LogOut, MonitorPlay, Printer, Save } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  useConnectOtdr,
  useGetAllOtdrDevices,
  useGetOtdrConnectionStatus,
  useRunSkippyLengthAndIor,
  useRunSkippyMetricsWithImage,
  useRunSkippyMetricsWithUploadedImage,
} from "@/hooks/use-otdr"
import {
  useGetAllCableProfiles,
  useGetAllVerniers,
  useGetBatch,
  useGetBatchFiberTestingData,
  useSaveBatchCablePhysicalParameters,
  useSaveBatchCableProfileLink,
  useSaveBatchFiberLengthAndIor,
  useSaveBatchFiberTestingData,
} from "@/hooks/use-cable"
import { useLogout, useMe } from "@/hooks/use-auth"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import type { ColorPrediction, SkippyMetricsWithImageResponse } from "@/lib/types/otdr"
import Otdr from "@/lib/repositories/otdr.repository"
import Notify from "@/lib/notification"
import { compressForUpload } from "@/lib/image-compression"
import { printSticker } from "@/lib/print-sticker"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { OK_NOT_OK, type BatchCablePhysicalParametersPayload } from "@/lib/types/cable"
import { useSearchParams } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { BatchCombobox } from "@/components/batch-combobox"
import { buildLimits, isFiberPassed, readingStatus } from "@/lib/fiber-range"

export default function QaDashboard() {
  // states
  const [searchParams, setSearchParams] = useSearchParams()
  const params_batch_id = searchParams.get("batch_id")
  const params_otdr_id = searchParams.get("otdr_id")

  const [cablePhysicalParameters, setCablePhysicalParameters] =
    useState<Partial<BatchCablePhysicalParametersPayload> | null>(null)
  const [otdr, setOtdr] = useState(params_otdr_id || "")
  const [batch, setBatch] = useState(params_batch_id || "")
  // Fiber number of a fiber that already passed and was tested again; its readings are kept.
  const [alreadyTestedFiber, setAlreadyTestedFiber] = useState<number | null>(null)
  const [batchCableProfileLinkId, setBatchCableProfileLinkId] = useState<number | undefined>(undefined)
  const [selectedFilters, setSelectedFilters] = useState<{
    attribute1_value?: string
    attribute2_value?: string
  }>({})
  const [devTestImage, setDevTestImage] = useState<File | null>(null)
  const [lastTestedFiberId, setLastTestedFiberId] = useState<number | null>(null)
  const lastTestedRowRef = useRef<HTMLTableRowElement | null>(null)
  const sessionLinkRequestRef = useRef(0)
  const [pendingFiberTest, setPendingFiberTest] = useState<{
    result: SkippyMetricsWithImageResponse
    currentAttribute1?: string
    currentAttribute2?: string
    detectedAttribute1?: string
    detectedAttribute2?: string
  } | null>(null)

  // queries
  const { data: otdrDevices, isPending: isOtdrDevicesPending } = useGetAllOtdrDevices()
  const { data: verniers, isPending: isVerniersPending } = useGetAllVerniers()
  const queryClient = useQueryClient()
  const { data: selectedBatch } = useGetBatch(batch ? parseInt(batch) : undefined)
  const { data: cableProfiles, isPending: isCableProfilesPending } = useGetAllCableProfiles()

  // The admin presets SFG stage, cable profile, fiber type and customer on the batch; the tester
  // only picks the batch, the OTDR device and the vernier.
  const sfgStage = selectedBatch?.sfg_stage?.id.toString() ?? ""
  const cableProfile = selectedBatch?.cable_profile?.id.toString() ?? ""
  const fiberType = selectedBatch?.fiber_type ?? ""
  const missingBatchConfig = selectedBatch
    ? [
        !selectedBatch.sfg_stage && "SFG stage",
        !selectedBatch.cable_profile && "cable profile",
        !selectedBatch.fiber_type && "fiber type",
      ].filter(Boolean)
    : []
  const { data: batchFiberTestingData, isLoading: isBatchFiberTestingDataLoading } = useGetBatchFiberTestingData(
    batchCableProfileLinkId ?? 0
  )
  const { data: otdrStatus, isLoading: isStatusLoading, refetch: refetchOtdrStatus } = useGetOtdrConnectionStatus()
  const { data: currentUser } = useMe()

  // mutations
  const { mutateAsync: saveBatchCableProfileLink, isPending: isSaveBatchCableProfileLinkPending } =
    useSaveBatchCableProfileLink()
  const { mutate: saveBatchCablePhysicalParameters, isPending: isSaveBatchCablePhysicalParametersPending } =
    useSaveBatchCablePhysicalParameters()
  const saveBatchFiberTestingData = useSaveBatchFiberTestingData()
  const saveBatchFiberLengthAndIor = useSaveBatchFiberLengthAndIor()
  const connectOtdr = useConnectOtdr()
  const runSkippyMetricsWithImage = useRunSkippyMetricsWithImage()
  const runSkippyMetricsWithUploadedImage = useRunSkippyMetricsWithUploadedImage()
  const runSkippyLengthAndIor = useRunSkippyLengthAndIor()

  const handleStartTestingLengthAndIor = async () => {
    const result = await runSkippyLengthAndIor.mutateAsync({
      timeoutMs: 10000,
      testAt: {
        "1310": !!selectedCableProfile?.wavelength_configs.find((w) => w.wavelength === 1310),
        "1550": !!selectedCableProfile?.wavelength_configs.find((w) => w.wavelength === 1550),
        "1625": !!selectedCableProfile?.wavelength_configs.find((w) => w.wavelength === 1625),
      },
      developerMode: import.meta.env.DEV,
    })

    await saveBatchFiberLengthAndIor.mutateAsync({
      batch_cable_profile_id: batchCableProfileLinkId || 0,
      otdr_length_km: result.length || 0,
      wavelength_testing: [
        ...(result.ior[1310] !== undefined
          ? [
              {
                ior_value_in_nm: "1310",
                fiber_value: result.ior[1310]?.toString() || "",
              },
            ]
          : []),
        ...(result.ior[1550] !== undefined
          ? [
              {
                ior_value_in_nm: "1550",
                fiber_value: result.ior[1550]?.toString() || "",
              },
            ]
          : []),
        ...(result.ior[1625] !== undefined
          ? [
              {
                ior_value_in_nm: "1625",
                fiber_value: result.ior[1625]?.toString() || "",
              },
            ]
          : []),
      ],
    })
  }

  const handleStartTestingLosses = async () => {
    const testAt = {
      "1310": !!selectedCableProfile?.wavelength_configs.find((w) => w.wavelength === 1310),
      "1550": !!selectedCableProfile?.wavelength_configs.find((w) => w.wavelength === 1550),
      "1625": !!selectedCableProfile?.wavelength_configs.find((w) => w.wavelength === 1625),
    }
    const cableType = selectedCableProfile?.colorProfile.cable_type || "IBR"

    // In development there's no camera server, so an attached image (sent to the
    // real AI prediction server) is used in place of the hardcoded dummy response.
    const result =
      import.meta.env.DEV && devTestImage
        ? await runSkippyMetricsWithUploadedImage.mutateAsync({
            image: devTestImage,
            timeoutMs: 10000,
            testAt,
            cableType,
          })
        : await runSkippyMetricsWithImage.mutateAsync({
            timeoutMs: 10000,
            testAt,
            developerMode: import.meta.env.DEV,
            cableType,
          })

    // attribute2 only forms a "locked group" (alongside attribute1) for cable types with
    // three levels (Strand>Ribbon>Fiber, Type>Tube>Fiber) — for FLAT_RIBBON (Ribbon>Fiber)
    // attribute2 *is* the per-shot fiber identity, so it's never locked/compared.
    const detectedAttribute1 = getAttribute1Value(result.colorPrediction)
    const detectedAttribute2 =
      result.colorPrediction.cableType === "FLAT_RIBBON" ? undefined : getAttribute2Value(result.colorPrediction)

    const attribute1Changed =
      !!selectedFilters.attribute1_value &&
      !!detectedAttribute1 &&
      detectedAttribute1 !== selectedFilters.attribute1_value
    const attribute2Changed =
      !!selectedFilters.attribute2_value &&
      !!detectedAttribute2 &&
      detectedAttribute2 !== selectedFilters.attribute2_value

    if (attribute1Changed || attribute2Changed) {
      setPendingFiberTest({
        result,
        currentAttribute1: selectedFilters.attribute1_value,
        currentAttribute2: selectedFilters.attribute2_value,
        detectedAttribute1,
        detectedAttribute2,
      })
      return
    }

    await finalizeFiberTest(
      result,
      selectedFilters.attribute1_value ?? detectedAttribute1,
      selectedFilters.attribute2_value ?? detectedAttribute2
    )
  }

  // Persists a fiber test reading against the confirmed attribute1/attribute2 group —
  // "confirmed" meaning either it matched what was already selected, or the user chose
  // it from the mismatch popup — never the raw per-shot AI detection unchecked.
  const finalizeFiberTest = async (
    result: SkippyMetricsWithImageResponse,
    attribute1_value?: string,
    attribute2_value?: string
  ) => {
    setSelectedFilters({
      attribute1_value,
      attribute2_value: result.colorPrediction.cableType === "FLAT_RIBBON" ? undefined : attribute2_value,
    })

    const matchedRow = batchFiberTestingData?.rows.find((row) => {
      if (result.colorPrediction.cableType === "FLAT_RIBBON") {
        return (
          row.attribute1_value === attribute1_value &&
          row.attribute2_value === getAttribute2Value(result.colorPrediction)
        )
      }
      return (
        row.attribute1_value === attribute1_value &&
        row.attribute2_value === attribute2_value &&
        row.attribute3_value === getAttribute3Value(result.colorPrediction)
      )
    })

    setLastTestedFiberId(matchedRow?.id ?? null)

    // A fiber that already passed at every wavelength is not tested again: keep its readings.
    if (matchedRow && isFiberPassed(matchedRow.fiber_wavelengths, lossLimits)) {
      setAlreadyTestedFiber(matchedRow.fiber_number)
      return
    }

    // Developer-mode runs without an attached image never saved one ("N/A ..."), so only warn for real captures.
    // The upload copy is compressed to under 1 MB; the full-size original stays in otdr-runs/.
    const capturedImage = !result.savedFiles.image.startsWith("N/A")
    const image = capturedImage
      ? await Otdr.getRunImage(result.runId)
          .then(compressForUpload)
          .catch(() => null)
      : null
    if (capturedImage && !image) {
      Notify.warning("Fiber photo could not be prepared; the test is saved without it.")
    }

    await saveBatchFiberTestingData.mutateAsync({
      fibre_id: matchedRow?.id || 0,
      image,
      fiber_wavelengths: [
        ...(result.loss[1310] !== undefined
          ? [
              {
                wavelength_nm: "1310",
                measured_value: result.loss[1310]?.toString() || "",
              },
            ]
          : []),
        ...(result.loss[1550] !== undefined
          ? [
              {
                wavelength_nm: "1550",
                measured_value: result.loss[1550]?.toString() || "",
              },
            ]
          : []),
        ...(result.loss[1625] !== undefined
          ? [
              {
                wavelength_nm: "1625",
                measured_value: result.loss[1625]?.toString() || "",
              },
            ]
          : []),
      ],
      ai_response: JSON.stringify(result.colorPrediction),
    })
  }

  const resolvePendingFiberTest = async (useDetected: boolean) => {
    if (!pendingFiberTest) return
    const { result, currentAttribute1, currentAttribute2, detectedAttribute1, detectedAttribute2 } = pendingFiberTest
    setPendingFiberTest(null)
    await finalizeFiberTest(
      result,
      useDetected ? detectedAttribute1 : currentAttribute1,
      useDetected ? detectedAttribute2 : currentAttribute2
    )
  }

  const handleConnect = async () => {
    await connectOtdr.mutateAsync({ connectionType: "connect", developerMode: import.meta.env.DEV })
    await refetchOtdrStatus()
  }

  const handleDisconnect = async () => {
    await connectOtdr.mutateAsync({ connectionType: "disconnect", developerMode: import.meta.env.DEV })
    await refetchOtdrStatus()
  }

  const [isPrintingSticker, setIsPrintingSticker] = useState(false)

  const handlePrintSticker = async () => {
    if (!selectedBatch) return
    setIsPrintingSticker(true)
    try {
      await printSticker({
        batchId: selectedBatch.batch,
        customer: selectedBatch.customer?.name,
        cableProfile: selectedCableProfile?.cable_profile_name,
        fiberType,
        sfgStage: selectedBatch.sfg_stage?.name,
        otdrLengthKm: batchFiberTestingData?.batch_cable_profile.otdr_length_km,
        status: cablePhysicalParameters?.status === "PASS" ? "PASS" : "PENDING",
        operator: currentUser ? `${currentUser.first_name} ${currentUser.last_name}`.trim() : undefined,
        remarks: cablePhysicalParameters?.remark,
        printedAt: format(new Date(), "dd-MM-yyyy HH:mm"),
      })
    } catch (error) {
      Notify.error(
        error instanceof Error ? `Could not print the sticker: ${error.message}` : "Could not print the sticker."
      )
    } finally {
      setIsPrintingSticker(false)
    }
  }

  const logout = useLogout()

  // derived states
  const selectedCableProfile = cableProfiles?.find((profile) => profile.id === parseInt(cableProfile))
  const lossLimits = useMemo(() => buildLimits(selectedCableProfile?.wavelength_configs), [selectedCableProfile])

  const connectionBadgeVariant = useMemo(() => {
    if (!otdrStatus) {
      return "secondary" as const
    }

    if (otdrStatus.state === "connected") {
      return "default" as const
    }

    if (otdrStatus.state === "connecting") {
      return "secondary" as const
    }

    return "destructive" as const
  }, [otdrStatus])

  const checkIfAllSelected = useMemo(
    () => otdr && sfgStage && batch && cableProfile && fiberType,
    [otdr, sfgStage, batch, cableProfile, fiberType]
  )

  const isLossTestDisabled =
    otdrStatus?.state !== "connected" ||
    !checkIfAllSelected ||
    !batchCableProfileLinkId ||
    runSkippyMetricsWithImage.isPending ||
    runSkippyMetricsWithUploadedImage.isPending ||
    saveBatchFiberTestingData.isPending ||
    isBatchFiberTestingDataLoading ||
    isSaveBatchCableProfileLinkPending

  // Space presses the loss Test button, except while typing or while a dialog / dropdown is open.
  // Listening in the capture phase stops Space from also activating whatever button has focus
  // (for example OTDR Disconnect).
  const lossTestShortcutRef = useRef({ disabled: true, run: () => {} })
  useEffect(() => {
    lossTestShortcutRef.current = { disabled: isLossTestDisabled, run: () => void handleStartTestingLosses() }
  })
  useEffect(() => {
    const isSpaceShortcut = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false
      const target = e.target as HTMLElement | null
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return false
      const overlayOpen = document.querySelector(
        "[role='dialog'], [role='alertdialog'], [role='listbox'], [data-slot='popover-content']"
      )
      return !overlayOpen
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSpaceShortcut(e)) return
      e.preventDefault()
      e.stopPropagation()
      const shortcut = lossTestShortcutRef.current
      if (!e.repeat && !shortcut.disabled) shortcut.run()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (!isSpaceShortcut(e)) return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("keyup", onKeyUp, true)
    return () => {
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("keyup", onKeyUp, true)
    }
  }, [])

  const attribute1HeaderLabel =
    batchFiberTestingData?.headers.find((h) => h.key === "attribute1_value")?.label || "Attribute 1"
  const attribute2HeaderLabel =
    batchFiberTestingData?.headers.find((h) => h.key === "attribute2_value")?.label || "Attribute 2"

  const uniqueAttribute1_values = useMemo(() => {
    if (!batchFiberTestingData) return []
    const uniqueValues = new Set(batchFiberTestingData.rows.map((row) => row.attribute1_value))
    return Array.from(uniqueValues)
  }, [batchFiberTestingData])

  const uniqueAttribute2_values = useMemo(() => {
    if (!batchFiberTestingData) return []
    const rows = selectedFilters.attribute1_value
      ? batchFiberTestingData.rows.filter((row) => row.attribute1_value === selectedFilters.attribute1_value)
      : batchFiberTestingData.rows
    const uniqueValues = new Set(rows.map((row) => row.attribute2_value))
    return Array.from(uniqueValues)
  }, [batchFiberTestingData, selectedFilters.attribute1_value])

  const selectedFiltersFiberTestingData = useMemo(() => {
    if (!batchFiberTestingData) return null
    return {
      headers: batchFiberTestingData.headers,
      rows: batchFiberTestingData.rows.filter((row) => {
        const attribute1Match = selectedFilters.attribute1_value
          ? row.attribute1_value === selectedFilters.attribute1_value
          : true
        const attribute2Match = selectedFilters.attribute2_value
          ? row.attribute2_value === selectedFilters.attribute2_value
          : true
        return attribute1Match && attribute2Match
      }),
    }
  }, [batchFiberTestingData, selectedFilters])

  async function handleSaveBatchCableProfileLink() {
    if (checkIfAllSelected) {
      // Selections can change faster than sessions are created; only the latest selection's session may win.
      const requestId = ++sessionLinkRequestRef.current
      try {
        const data = await saveBatchCableProfileLink({
          batch_id: parseInt(batch),
          otdr_device_id: parseInt(otdr),
          cable_profile_id: parseInt(cableProfile),
          customer_id: selectedBatch?.customer?.id,
          stage_id: parseInt(sfgStage),
          fiber_type: fiberType,
        })
        if (requestId === sessionLinkRequestRef.current) {
          setBatchCableProfileLinkId(data.id)
        }
      } catch (error) {
        if (requestId === sessionLinkRequestRef.current) {
          Notify.error((error as { message?: string | string[] })?.message ?? "Could not open the testing session.")
        }
      }
    }
  }

  function getAttribute1Value(colorPrediction: ColorPrediction) {
    if (colorPrediction.cableType === "IBR") {
      return colorPrediction.strand?.color
    } else if (colorPrediction.cableType === "FLAT_RIBBON") {
      return `R${colorPrediction.ribbon?.markings}`
    } else if (colorPrediction.cableType === "MULTI_TUBE") {
      // The AI only predicts the tube's color, not its Inner/Outer layer — derive the
      // Type from the rows already generated for this profile (color -> layer is fixed
      // per cable profile), so it stays undefined (no comparison) if that's ambiguous.
      const tubeColor = colorPrediction.tube_color?.color
      const matchingTypes = new Set(
        (batchFiberTestingData?.rows ?? [])
          .filter((row) => row.attribute2_value === tubeColor)
          .map((row) => row.attribute1_value)
      )
      return matchingTypes.size === 1 ? Array.from(matchingTypes)[0] : undefined
    }
  }

  function getAttribute2Value(colorPrediction: ColorPrediction) {
    if (colorPrediction.cableType === "IBR") {
      return `R${colorPrediction.ribbon?.markings_score}`
    }
    if (colorPrediction.cableType === "FLAT_RIBBON") {
      return colorPrediction.fiber?.color
    }
    if (colorPrediction.cableType === "MULTI_TUBE") {
      return colorPrediction.tube_color?.color
    }
  }

  function getAttribute3Value(colorPrediction: ColorPrediction) {
    if (colorPrediction.cableType === "IBR") {
      return colorPrediction.fiber?.color
    }
    if (colorPrediction.cableType === "MULTI_TUBE") {
      if (colorPrediction.fiber_markings?.pattern_id === 1) {
        return `${colorPrediction.fiber_color?.color}-Ring`
      } else if (colorPrediction.fiber_markings?.pattern_id === 2) {
        return `${colorPrediction.fiber_color?.color}-DoubleRing`
      }
      return colorPrediction.fiber_color?.color
    }
    return null
  }

  // automatically save link between selected batch, cable profile, sfg stage and otdr device when any of them changes and all are selected.
  // Waits for the batch and profile lists: on a refresh the selections come straight from the URL, before the main
  // server has been discovered (the lists only load once it has), and customer_id is read from the loaded batch.
  const sessionLinkReady = !!checkIfAllSelected && !!selectedBatch && !!selectedCableProfile
  useEffect(() => {
    if (sessionLinkReady) void handleSaveBatchCableProfileLink()
  }, [otdr, sfgStage, batch, cableProfile, fiberType, sessionLinkReady])

  // clear filters when batch changes
  useEffect(() => {
    setSelectedFilters({
      attribute1_value: undefined,
      attribute2_value: undefined,
    })
    setLastTestedFiberId(null)
  }, [selectedCableProfile])

  // scroll the latest tested fiber row into view if it isn't already visible
  useEffect(() => {
    if (lastTestedFiberId == null) return
    lastTestedRowRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [lastTestedFiberId])

  // initialize selected filters to first available value (index 0) when lists load
  useEffect(() => {
    if (uniqueAttribute1_values && uniqueAttribute1_values.length && !selectedFilters.attribute1_value) {
      setSelectedFilters((prev) => ({ ...prev, attribute1_value: uniqueAttribute1_values[0] }))
    }
    if (
      uniqueAttribute2_values &&
      selectedCableProfile?.colorProfile.cable_type === "IBR" &&
      uniqueAttribute2_values.length &&
      !selectedFilters.attribute2_value
    ) {
      setSelectedFilters((prev) => ({ ...prev, attribute2_value: uniqueAttribute2_values[0] }))
    }
    // when the attribute1 (Type) filter changes, the attribute2 (Tube) options are re-scoped
    // to that type — drop a previously selected tube that is no longer in the list
    if (
      selectedFilters.attribute2_value &&
      uniqueAttribute2_values &&
      !uniqueAttribute2_values.includes(selectedFilters.attribute2_value)
    ) {
      setSelectedFilters((prev) => ({ ...prev, attribute2_value: undefined }))
    }
  }, [uniqueAttribute1_values, uniqueAttribute2_values])

  // initialize cable physical parameters when batch fiber testing data loads
  useEffect(() => {
    if (batchFiberTestingData) {
      setCablePhysicalParameters(null)
      const physicalParameters: Partial<BatchCablePhysicalParametersPayload> = {
        vernier_id: batchFiberTestingData.batch_cable_profile.physical_params?.vernier?.id,
        iem: batchFiberTestingData.batch_cable_profile.physical_params?.iem,
        oem_length_of_sfg_m: batchFiberTestingData.batch_cable_profile.physical_params?.oem_length_of_sfg_m,
        inner_sheath_mm: batchFiberTestingData.batch_cable_profile.physical_params?.inner_sheath_mm,
        outer_sheath_mm: batchFiberTestingData.batch_cable_profile.physical_params?.outer_sheath_mm,
        cable_dia_mm: batchFiberTestingData.batch_cable_profile.physical_params?.cable_dia_mm,
        tube_id_od_nm: batchFiberTestingData.batch_cable_profile.physical_params?.tube_id_od_nm,
        frp_dia_nm: batchFiberTestingData.batch_cable_profile.physical_params?.frp_dia_nm,
        stripability_rib_separation:
          batchFiberTestingData.batch_cable_profile.physical_params?.stripability_rib_separation,
        visual_inspection: batchFiberTestingData.batch_cable_profile.physical_params?.visual_inspection,
        wpt: batchFiberTestingData.batch_cable_profile.physical_params?.wpt,
        wpt_drip: batchFiberTestingData.batch_cable_profile.physical_params?.wpt_drip,
        sheath_removal_r_lc: batchFiberTestingData.batch_cable_profile.physical_params?.sheath_removal_r_lc,
        fiber_seg_of_ribbon: batchFiberTestingData.batch_cable_profile.physical_params?.fiber_seg_of_ribbon,
        ribbon_print_qty: batchFiberTestingData.batch_cable_profile.physical_params?.ribbon_print_qty,
        color_of_fiber: batchFiberTestingData.batch_cable_profile.physical_params?.color_of_fiber,
        ribbon_rub_test: batchFiberTestingData.batch_cable_profile.physical_params?.ribbon_rub_test,
        ribbon_stiffness: batchFiberTestingData.batch_cable_profile.physical_params?.ribbon_stiffness,
        ribbon_separation: batchFiberTestingData.batch_cable_profile.physical_params?.ribbon_separation,
        remark: batchFiberTestingData.batch_cable_profile.physical_params?.remark,
        status: batchFiberTestingData.batch_cable_profile.physical_params?.status,
      }
      setCablePhysicalParameters(physicalParameters)
    }
  }, [batchFiberTestingData])

  useEffect(() => {
    setSearchParams({ batch_id: batch, otdr_id: otdr })
  }, [otdr, batch])

  return (
    <div className="grid grid-cols-12 gap-2 px-2 py-4">
      <div className="col-span-4 space-y-2">
        <div className="mb-8 flex justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="text-lg font-bold">
              Hai{" "}
              <span className="underline">
                {currentUser?.first_name} {currentUser?.last_name}
              </span>
              👋
            </h1>
            <Badge className="bg-green-600 text-xs">{currentUser?.userRole.role}</Badge>
          </div>
          <div className="flex flex-row gap-2">
            <Button variant="secondary" onClick={() => (window.location.href = "/dashboard")}>
              Back <ArrowLeft size={16} />
            </Button>
            <Button variant="destructive" onClick={logout}>
              Logout <LogOut size={16} />
            </Button>
          </div>
        </div>
        <Card className="relative overflow-visible rounded-none border border-muted-foreground p-4 ring-0">
          <h2 className="absolute -top-2 bg-background text-sm font-semibold">OTDR Connectivity</h2>
          <div className="space-y-2">
            <Badge variant={connectionBadgeVariant}>
              {isStatusLoading ? "Loading" : otdrStatus?.state ? otdrStatus.state : "Unknown"}
            </Badge>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">OTDR No.</label>
              <div className="col-span-8">
                <Select value={otdr} onValueChange={setOtdr}>
                  <SelectTrigger disabled={isOtdrDevicesPending} className="w-full">
                    <SelectValue placeholder="Select OTDR" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>OTDR Devices</SelectLabel>
                      {otdrDevices?.map((device, id) => (
                        <SelectItem key={id} value={device.id.toString()}>
                          {device.device_name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">OTDR IP/Port</label>
              <div className="col-span-5 grid grid-cols-3 gap-2">
                <Input readOnly className="col-span-2" placeholder="192.168.1.38" value={"192.168.1.38"} />
                <Input readOnly className="col-span-1" placeholder="2283" value={"2283"} />
              </div>
              <Button
                disabled={connectOtdr.isPending}
                onClick={otdrStatus?.state === "connected" ? handleDisconnect : handleConnect}
                variant={otdrStatus?.state === "connected" ? "destructive" : "default"}
                className="col-span-3 h-8 w-full text-xs"
              >
                {otdrStatus?.state === "connected" ? "Disconnect" : "Connect"}
                <EthernetPort />
              </Button>
            </div>
          </div>
        </Card>
        <Card className="relative overflow-visible rounded-none border border-muted-foreground p-4 ring-0">
          <h2 className="absolute -top-2 bg-background text-sm font-semibold">Batch Details</h2>
          <div className="space-y-2">
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">Batch / Drum No.</label>
              <div className="col-span-8">
                <BatchCombobox
                  value={selectedBatch}
                  onSelect={(picked) => {
                    queryClient.setQueryData(["batches", picked.id], picked)
                    setBatchCableProfileLinkId(undefined)
                    setBatch(picked.id.toString())
                  }}
                />
              </div>
            </div>
            {/* Everything below is preset by the admin on the batch; testers cannot change it. */}
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">Plant</label>
              <Input
                readOnly
                className="col-span-3"
                value={selectedBatch?.plant?.plant_name ?? ""}
                title={selectedBatch?.plant?.location}
              />
              <label className="col-span-2 font-medium text-foreground">Customer</label>
              <Input
                readOnly
                className="col-span-3"
                value={selectedBatch?.customer?.name ?? ""}
                title={selectedBatch?.customer?.company_name}
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">SFG Stage</label>
              <Input readOnly className="col-span-3" value={selectedBatch?.sfg_stage?.name ?? ""} />
              <label className="col-span-2 font-medium text-foreground">Fiber Type</label>
              <Input readOnly className="col-span-3" value={fiberType} />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">Cable Type</label>
              <Input readOnly className="col-span-3" value={selectedBatch?.cable_type?.name ?? ""} />
              <label className="col-span-2 font-medium text-foreground">Profile</label>
              <Input
                readOnly
                className="col-span-3"
                value={
                  selectedBatch?.cable_profile
                    ? isCableProfilesPending
                      ? "Loading..."
                      : (selectedCableProfile?.cable_profile_name ?? selectedBatch.cable_profile.cable_profile_name)
                    : ""
                }
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">Created On</label>
              <Input
                readOnly
                className="col-span-3"
                value={selectedBatch?.created_at ? format(new Date(selectedBatch.created_at), "dd-MM-yyyy HH:mm") : ""}
              />
              <label className="col-span-2 font-medium text-foreground">Status</label>
              <Input
                readOnly
                className="col-span-3"
                value={selectedBatch ? (selectedBatch.status ? "Active" : "Inactive") : ""}
              />
            </div>
            {missingBatchConfig.length > 0 && (
              <p className="text-xs text-destructive">
                This batch has no {missingBatchConfig.join(", ")} set. Ask an admin to complete the batch before
                testing.
              </p>
            )}
            {/* <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">
                Color/Coding
              </label>
              <div className="col-span-8">
                <Select value={colorCoding} onValueChange={setColorCoding}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Color/Coding" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>Color/Coding</SelectLabel>
                      <SelectItem value="Red">Red</SelectItem>
                      <SelectItem value="Blue">Blue</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div> */}
          </div>
        </Card>
        <Card className="relative overflow-visible rounded-none border border-muted-foreground p-4 ring-0">
          <h2 className="absolute -top-2 bg-background text-sm font-semibold">Current Profile Under Progress</h2>
          <div className="space-y-2">
            <div className="grid grid-cols-10 items-center gap-2">
              {selectedCableProfile?.colorProfile.cable_type === "IBR" && (
                <>
                  <label className="col-span-2 font-medium text-foreground">Strand Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.strandCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Ribbon Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.ribbonCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Fiber Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.fiberCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Total Fibers</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.totalFibers} readOnly />
                </>
              )}
              {selectedCableProfile?.colorProfile.cable_type === "FLAT_RIBBON" && (
                <>
                  <label className="col-span-2 font-medium text-foreground">Ribbon Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.ribbonCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Fiber Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.fiberCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Total Fibers</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.totalFibers} readOnly />
                </>
              )}
              {selectedCableProfile?.colorProfile.cable_type === "MULTI_TUBE" && (
                <>
                  <label className="col-span-2 font-medium text-foreground">Tube Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.tubeCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Fiber Count</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.fiberCount} readOnly />
                  <label className="col-span-2 font-medium text-foreground">Total Fibers</label>
                  <Input className="col-span-8" value={selectedCableProfile?.colorProfile.totalFibers} readOnly />
                </>
              )}
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <div className="col-span-2" />
              {selectedCableProfile?.wavelength_configs.map((config, id) => (
                <div className="col-span-2" key={id}>
                  <label className="col-span-2 font-medium text-foreground">{config.wavelength}(nm)</label>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              {selectedCableProfile && <label className="col-span-2 font-medium text-foreground">Loss (min)</label>}
              {selectedCableProfile?.wavelength_configs.map((config, id) => (
                <Input className="col-span-2" key={id} value={config.min_attenuation} readOnly />
              ))}
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              {selectedCableProfile && <label className="col-span-2 font-medium text-foreground">Loss (max)</label>}
              {selectedCableProfile?.wavelength_configs.map((config, id) => (
                <Input className="col-span-2" key={id} value={config.max_attenuation} readOnly />
              ))}
            </div>
          </div>
        </Card>
        <Card className="relative overflow-visible rounded-none border border-muted-foreground p-4 ring-0">
          <h2 className="absolute -top-2 bg-background text-sm font-semibold">OTDR Testing</h2>
          <div className="space-y-2">
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">OTDR Length (km)</label>
              <Input
                readOnly
                className="col-span-6"
                value={batchFiberTestingData?.batch_cable_profile.otdr_length_km ?? ""}
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">IOR</label>
              {selectedCableProfile?.wavelength_configs.map((config, id) => (
                <div className="col-span-2" key={id}>
                  <label className="col-span-2 font-medium text-foreground">{config.wavelength}(nm)</label>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-2 font-medium text-foreground">Fiber</label>
              {selectedCableProfile?.wavelength_configs.map((config, id) => (
                <Input
                  key={id}
                  readOnly
                  value={
                    batchFiberTestingData?.batch_cable_profile.wavelength_testing.find(
                      (e) => parseInt(e.ior_value_in_nm) === config.wavelength
                    )?.fiber_value ?? ""
                  }
                  id={config.wavelength.toString()}
                  className="col-span-2"
                />
              ))}
              <Button
                onClick={handleStartTestingLengthAndIor}
                disabled={
                  otdrStatus?.state !== "connected" ||
                  !checkIfAllSelected ||
                  runSkippyMetricsWithImage.isPending ||
                  isBatchFiberTestingDataLoading ||
                  isSaveBatchCableProfileLinkPending ||
                  isBatchFiberTestingDataLoading
                }
                className="col-span-2 h-8 w-full text-xs"
              >
                Test <MonitorPlay />
              </Button>
            </div>
          </div>
        </Card>
      </div>
      <div className="col-span-5 space-y-2">
        <Card className="relative h-full overflow-visible rounded-none border border-muted-foreground p-4 ring-0">
          <h2 className="absolute -top-2 bg-background text-sm font-semibold">OTDR Losses Testing</h2>
          <div className="space-y-2">
            {import.meta.env.DEV && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Dev mode: attach image (no camera server) — sent to the AI server as-is
                </label>
                <Input
                  type="file"
                  accept="image/*"
                  className="h-8 text-xs"
                  onChange={(e) => setDevTestImage(e.target.files?.[0] ?? null)}
                />
              </div>
            )}
            <Button
              onClick={handleStartTestingLosses}
              disabled={isLossTestDisabled}
              title="Shortcut: Space"
              className="h-8 w-full text-xs"
            >
              {runSkippyMetricsWithImage.isPending || runSkippyMetricsWithUploadedImage.isPending
                ? "Testing..."
                : "Test"}{" "}
              <MonitorPlay />
            </Button>
            {(isBatchFiberTestingDataLoading || isSaveBatchCableProfileLinkPending) && (
              <Loader2 className="m-auto size-5 animate-spin" />
            )}

            {selectedFiltersFiberTestingData &&
              !isSaveBatchCableProfileLinkPending &&
              !isBatchFiberTestingDataLoading && (
                <>
                  <div className="grid grid-cols-1 gap-2">
                    <div className="pb-1">
                      <ToggleGroup
                        type="single"
                        value={selectedFilters.attribute1_value}
                        defaultValue={uniqueAttribute1_values?.[0]}
                        className="flex-wrap"
                        onValueChange={(value) => {
                          if (!value) {
                            return
                          }
                          setSelectedFilters((prev) => ({ ...prev, attribute1_value: value }))
                        }}
                      >
                        {uniqueAttribute1_values?.map((value, id) => (
                          <ToggleGroupItem variant={"outline"} key={id} value={value} aria-label={`Toggle ${value}`}>
                            {value}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                    </div>
                    <div className="h-0.5 w-full bg-muted-foreground"></div>
                    {selectedCableProfile?.colorProfile.cable_type != "FLAT_RIBBON" && (
                      <div className="pb-1">
                        <ToggleGroup
                          type="single"
                          className="flex-wrap"
                          value={selectedFilters.attribute2_value}
                          defaultValue={uniqueAttribute2_values?.[0]}
                          onValueChange={(value) => {
                            if (!value) {
                              return
                            }
                            setSelectedFilters((prev) => ({ ...prev, attribute2_value: value }))
                          }}
                        >
                          {uniqueAttribute2_values?.map((value, id) => (
                            <ToggleGroupItem variant={"outline"} key={id} value={value} aria-label={`Toggle ${value}`}>
                              {value}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                      </div>
                    )}
                  </div>
                  <div className="max-h-148 overflow-x-auto border border-muted-foreground ring-0">
                    <Table className="border text-xs">
                      <TableHeader>
                        <TableRow className="sticky top-0 bg-blue-100 dark:bg-blue-950">
                          {selectedFiltersFiberTestingData?.headers.map((header) => (
                            <TableHead className="h-7 px-2 py-1 text-xs" key={header.key}>
                              {header.label}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedFiltersFiberTestingData?.rows.map((row, i) => (
                          <TableRow
                            key={i}
                            ref={row.id === lastTestedFiberId ? lastTestedRowRef : undefined}
                            className={cn(
                              i % 2 === 0 ? "bg-blue-50 dark:bg-blue-950/50" : "",
                              row.id === lastTestedFiberId &&
                                "bg-emerald-100 outline-2 -outline-offset-1 outline-emerald-500 dark:bg-emerald-950/60"
                            )}
                          >
                            <TableCell className="h-6 px-2 py-1 text-xs font-medium">
                              {row.fiber_number}
                              {row.id === lastTestedFiberId && (
                                <Badge
                                  variant="default"
                                  className="ml-1.5 h-4 bg-emerald-600 px-1 text-[9px] leading-none hover:bg-emerald-600"
                                >
                                  Latest
                                </Badge>
                              )}
                            </TableCell>

                            <TableCell className="h-6 px-2 py-1 text-xs">{row.attribute1_value}</TableCell>

                            <TableCell className="h-6 px-2 py-1 text-xs">{row.attribute2_value}</TableCell>

                            {row?.attribute3_value && (
                              <TableCell className="h-6 px-2 py-1 text-xs">{row?.attribute3_value}</TableCell>
                            )}

                            {row.fiber_wavelengths.map((wavelength, id) => {
                              const status = readingStatus(wavelength, lossLimits)
                              return (
                                <TableCell className="h-6 px-2 py-1 text-xs" key={id}>
                                  <Input
                                    readOnly
                                    aria-label={`${wavelength.wavelength_nm} nm loss, ${status.replace("_", " ")}`}
                                    className={cn(
                                      "h-6 px-2 py-1 text-xs",
                                      status === "in_range" &&
                                        "border border-emerald-600 bg-emerald-500/15 font-medium",
                                      status === "out_of_range" &&
                                        "border border-destructive bg-destructive/15 font-medium text-destructive"
                                    )}
                                    value={wavelength.measured_value}
                                  />
                                </TableCell>
                              )
                            })}
                            <TableCell className="h-6 px-2 py-1 text-xs">{row.testing_counter}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            {cableProfile && (
              <>
                <div className="grid grid-cols-7 items-center gap-2">
                  <label className="col-span-1" />
                  <label className="col-span-1 font-medium text-foreground">Tube ID</label>
                  <label className="col-span-1 font-medium text-foreground">Tube OD</label>
                  <label className="col-span-1 font-medium text-foreground">FRP</label>
                  <label className="col-span-1 font-medium text-foreground">Inner</label>
                  <label className="col-span-1 font-medium text-foreground">Outer</label>
                  <label className="col-span-1 font-medium text-foreground">Cable Dia</label>
                </div>
                <div className="grid grid-cols-7 items-center gap-2">
                  <label className="col-span-1 font-medium text-foreground">(Min)</label>
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[0].find((d) => d.key === "ID")?.value ??
                      ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[0].find((d) => d.key === "OD")?.value ??
                      ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[0].find((d) => d.key === "FRP")?.value ??
                      ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[0].find((d) => d.key === "Inner")
                        ?.value ?? ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[0].find((d) => d.key === "Outer")
                        ?.value ?? ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[0].find((d) => d.key === "Cable dia")
                        ?.value ?? ""
                    }
                  />
                </div>
                <div className="grid grid-cols-7 items-center gap-2">
                  <label className="col-span-1 font-medium text-foreground">(Max)</label>
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[1].find((d) => d.key === "ID")?.value ??
                      ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[1].find((d) => d.key === "OD")?.value ??
                      ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[1].find((d) => d.key === "FRP")?.value ??
                      ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[1].find((d) => d.key === "Inner")
                        ?.value ?? ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[1].find((d) => d.key === "Outer")
                        ?.value ?? ""
                    }
                  />
                  <Input
                    readOnly
                    className="col-span-1"
                    value={
                      batchFiberTestingData?.colorProfile.physical_dimensions[1].find((d) => d.key === "Cable dia")
                        ?.value ?? ""
                    }
                  />
                </div>
                <div className="grid grid-cols-7 items-center gap-2">
                  <label className="col-span-1 font-medium text-foreground">Remarks</label>
                  <Input
                    className="col-span-6 w-full"
                    placeholder="OTDR Test Remarks"
                    value={cablePhysicalParameters?.remark}
                    onChange={(e) => setCablePhysicalParameters({ ...cablePhysicalParameters, remark: e.target.value })}
                  />
                </div>
              </>
            )}
          </div>
        </Card>
      </div>
      <div className="col-span-3 space-y-2">
        <Card className="relative h-full overflow-visible rounded-none border border-muted-foreground p-4 ring-0">
          <h2 className="absolute -top-2 bg-background text-sm font-semibold">Physical Parameters</h2>
          <div className="space-y-2">
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">IEM</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.iem ?? ""}
                onChange={(e) => setCablePhysicalParameters({ ...cablePhysicalParameters, iem: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">OEM/Length of SFG (m)</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.oem_length_of_sfg_m ?? ""}
                onChange={(e) =>
                  setCablePhysicalParameters({ ...cablePhysicalParameters, oem_length_of_sfg_m: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Inner Sheath (mm)</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.inner_sheath_mm ?? ""}
                onChange={(e) =>
                  setCablePhysicalParameters({ ...cablePhysicalParameters, inner_sheath_mm: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Outer Sheath (mm)</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.outer_sheath_mm ?? ""}
                onChange={(e) =>
                  setCablePhysicalParameters({ ...cablePhysicalParameters, outer_sheath_mm: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Cable Dia (mm)</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.cable_dia_mm ?? ""}
                onChange={(e) =>
                  setCablePhysicalParameters({ ...cablePhysicalParameters, cable_dia_mm: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Stripability/Rib Separation</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.stripability_rib_separation}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      stripability_rib_separation: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Visual Inspection</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.visual_inspection}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      visual_inspection: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <div className="col-span-5 grid grid-cols-5 items-center gap-2">
                <label className="col-span-3 font-medium text-foreground">WPT</label>
                <div className="col-span-2">
                  <Select
                    // defaultValue="OK"
                    value={cablePhysicalParameters?.wpt}
                    onValueChange={(value: OK_NOT_OK) =>
                      setCablePhysicalParameters({
                        ...cablePhysicalParameters,
                        wpt: value,
                      })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {OK_NOT_OK.map((value, id) => (
                          <SelectItem key={id} value={value}>
                            {value}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="col-span-5 grid grid-cols-5 items-center gap-2">
                <label className="col-span-3 font-medium text-foreground">Drip</label>
                <div className="col-span-2">
                  <Select
                    // defaultValue="OK"
                    value={cablePhysicalParameters?.wpt_drip}
                    onValueChange={(value: OK_NOT_OK) =>
                      setCablePhysicalParameters({
                        ...cablePhysicalParameters,
                        wpt_drip: value,
                      })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {OK_NOT_OK.map((value, id) => (
                          <SelectItem key={id} value={value}>
                            {value}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Sheath Removal (R/LC)</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.sheath_removal_r_lc}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      sheath_removal_r_lc: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Tube ID/OD (nm)</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.tube_id_od_nm ?? ""}
                onChange={(e) =>
                  setCablePhysicalParameters({ ...cablePhysicalParameters, tube_id_od_nm: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">FRP Dia (nm)</label>
              <Input
                className="col-span-7"
                value={cablePhysicalParameters?.frp_dia_nm ?? ""}
                onChange={(e) => setCablePhysicalParameters({ ...cablePhysicalParameters, frp_dia_nm: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Fiber Seg of Ribbon</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.fiber_seg_of_ribbon}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      fiber_seg_of_ribbon: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Ribbon Print Qty</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.ribbon_print_qty}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      ribbon_print_qty: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Color of Fiber</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.color_of_fiber}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      color_of_fiber: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Vernier No.</label>
              <div className="col-span-7">
                <Select
                  value={cablePhysicalParameters?.vernier_id?.toString()}
                  onValueChange={(value: string) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      vernier_id: value ? parseInt(value) : undefined,
                    })
                  }
                  disabled={isVerniersPending}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Vernier" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {verniers?.map((vernier, id) => (
                        <SelectItem key={id} value={vernier.id.toString()}>
                          {vernier.vernier_no}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Ribbon Rub Test</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.ribbon_rub_test}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      ribbon_rub_test: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Ribbon Stiffness</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.ribbon_stiffness}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      ribbon_stiffness: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Ribbon Separation</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="OK"
                  value={cablePhysicalParameters?.ribbon_separation}
                  onValueChange={(value: OK_NOT_OK) =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      ribbon_separation: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {OK_NOT_OK.map((value, id) => (
                        <SelectItem key={id} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-10 items-center gap-2">
              <label className="col-span-3 font-medium text-foreground">Status</label>
              <div className="col-span-7">
                <Select
                  // defaultValue="PASS"
                  value={cablePhysicalParameters?.status}
                  onValueChange={(value: "PENDING" | "PASS") =>
                    setCablePhysicalParameters({
                      ...cablePhysicalParameters,
                      status: value,
                    })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="PASS">PASS</SelectItem>
                      <SelectItem value="FAIL">PENDING</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 items-center gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    disabled={
                      isSaveBatchCablePhysicalParametersPending ||
                      isBatchFiberTestingDataLoading ||
                      !batchCableProfileLinkId
                    }
                    variant="default"
                    className="col-span-1 h-8 w-full text-xs"
                  >
                    Save Results <Save />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Save test results?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The results for batch {selectedBatch?.batch ?? "-"} will be saved with status{" "}
                      {cablePhysicalParameters?.status === "PASS" ? "PASS" : "PENDING"}. Check the values before you
                      continue.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() =>
                        saveBatchCablePhysicalParameters({
                          ...cablePhysicalParameters,
                          batch_cable_profile_id: batchCableProfileLinkId,
                        })
                      }
                    >
                      Save
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button
                variant="secondary"
                onClick={handlePrintSticker}
                disabled={!selectedBatch || isPrintingSticker}
                className="col-span-1 h-8 w-full text-xs"
              >
                Print Sticker {isPrintingSticker ? <Loader2 className="animate-spin" /> : <Printer />}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <AlertDialog
        open={alreadyTestedFiber !== null}
        onOpenChange={(open) => {
          if (!open) setAlreadyTestedFiber(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fiber already tested.</AlertDialogTitle>
            <AlertDialogDescription>
              Fiber {alreadyTestedFiber} is already in range at every wavelength, so it cannot be tested again. Its
              saved readings were not changed. Move on to the next fiber.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>OK</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={!!pendingFiberTest}
        onOpenChange={(open) => {
          if (!open) setPendingFiberTest(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fiber group mismatch detected</DialogTitle>
            <DialogDescription>
              The AI read this fiber as belonging to a different {attribute1HeaderLabel.toLowerCase()}
              {pendingFiberTest?.detectedAttribute2 ? `/${attribute2HeaderLabel.toLowerCase()}` : ""} than the one
              currently selected. Keep testing under the current group, or switch to the one the AI detected.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2 rounded-md border text-xs">
            <div className="col-span-1 border-r p-2 font-medium text-muted-foreground"></div>
            <div className="col-span-1 border-r p-2 font-medium text-muted-foreground">Current</div>
            <div className="col-span-1 p-2 font-medium text-muted-foreground">Detected</div>

            <div className="col-span-1 border-t border-r p-2 font-medium">{attribute1HeaderLabel}</div>
            <div className="col-span-1 border-t border-r p-2">{pendingFiberTest?.currentAttribute1 ?? "—"}</div>
            <div
              className={cn(
                "col-span-1 border-t p-2",
                pendingFiberTest?.currentAttribute1 !== pendingFiberTest?.detectedAttribute1 &&
                  "font-semibold text-destructive"
              )}
            >
              {pendingFiberTest?.detectedAttribute1 ?? "—"}
            </div>

            {pendingFiberTest?.detectedAttribute2 && (
              <>
                <div className="col-span-1 border-t border-r p-2 font-medium">{attribute2HeaderLabel}</div>
                <div className="col-span-1 border-t border-r p-2">{pendingFiberTest?.currentAttribute2 ?? "—"}</div>
                <div
                  className={cn(
                    "col-span-1 border-t p-2",
                    pendingFiberTest?.currentAttribute2 !== pendingFiberTest?.detectedAttribute2 &&
                      "font-semibold text-destructive"
                  )}
                >
                  {pendingFiberTest?.detectedAttribute2 ?? "—"}
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => resolvePendingFiberTest(false)}>
              Keep current
            </Button>
            <Button onClick={() => resolvePendingFiberTest(true)}>Switch to detected</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
