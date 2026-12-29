import Cable from "@/lib/repositories/cable.repository"
import type {
  Batch,
  BatchCablePhysicalParametersPayload,
  BatchCableProfileLinkPayload,
  BatchCableProfileLinkResponse,
  BatchFiberTestingData,
  BatchInUseError,
  CableProfile,
  Customer,
  FiberType,
  OperatorBatchesResponse,
  OperatorDashboardStats,
  SaveBatchFiberLengthAndIorPayload,
  SaveBatchFiberTestingDataPayload,
  SfgStage,
  UpdateBatchPayload,
  VernierResponse,
} from "@/lib/types/cable"
import type { ApiErrorResponse } from "@/lib/types/common"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

export const useGetOperatorDashboardStats = () => {
  return useQuery<OperatorDashboardStats, ApiErrorResponse>({
    queryFn: Cable.getOperatorDashboardStats,
    queryKey: ["operator-dashboard-stats"],
  })
}

export const useGetOperatorBatches = () => {
  return useQuery<OperatorBatchesResponse[], ApiErrorResponse>({
    queryFn: Cable.getOperatorBatches,
    queryKey: ["operator-batches"],
  })
}

export const useGetAllBatches = () => {
  return useQuery<Batch[], ApiErrorResponse>({
    queryFn: Cable.getAllBatches,
    queryKey: ["batches"],
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}

export const useGetBatch = (id: number | undefined) => {
  return useQuery<Batch, ApiErrorResponse>({
    queryKey: ["batches", id],
    queryFn: () => Cable.getBatch(id as number),
    enabled: !!id,
    refetchOnWindowFocus: false,
  })
}

/** Keeps the batch query and the dashboard lists in step after a batch is started or changed. */
function useBatchCacheSync() {
  const queryClient = useQueryClient()
  return (batch: Batch) => {
    queryClient.setQueryData(["batches", batch.id], batch)
    void queryClient.invalidateQueries({ queryKey: ["operator-batches"] })
    void queryClient.invalidateQueries({ queryKey: ["operator-dashboard-stats"] })
  }
}

/** Starts (or opens, or with take_over takes over) a batch by its number. */
export const useStartBatch = () => {
  const syncBatch = useBatchCacheSync()
  return useMutation<Batch, ApiErrorResponse | BatchInUseError, { batch_name: string; take_over?: boolean }>({
    mutationFn: Cable.startBatch,
    onSuccess: syncBatch,
  })
}

/** Saves one or more batch fields picked on the QA dashboard. */
export const useUpdateBatch = () => {
  const syncBatch = useBatchCacheSync()
  return useMutation<Batch, ApiErrorResponse, { id: number; data: UpdateBatchPayload }>({
    mutationFn: ({ id, data }) => Cable.updateBatch(id, data),
    onSuccess: syncBatch,
  })
}

export const useGetAllCustomers = () => {
  return useQuery<Customer[], ApiErrorResponse>({
    queryFn: Cable.getAllCustomers,
    queryKey: ["customers"],
    refetchOnWindowFocus: false,
  })
}

/** Adds a customer from the QA dashboard and refreshes the customer list. */
export const useCreateCustomer = () => {
  const queryClient = useQueryClient()
  return useMutation<Customer, ApiErrorResponse, { name: string }>({
    mutationFn: Cable.createCustomer,
    onSuccess: (customer) => {
      queryClient.setQueryData<Customer[]>(["customers"], (list) => (list ? [...list, customer] : [customer]))
      void queryClient.invalidateQueries({ queryKey: ["customers"] })
    },
  })
}

export const useGetFiberTypes = () => {
  return useQuery<FiberType[], ApiErrorResponse>({
    queryKey: ["fiber-types"],
    queryFn: Cable.getFiberTypes,
    staleTime: 5 * 60 * 1000,
  })
}

export const useCreateFiberType = () => {
  const queryClient = useQueryClient()
  return useMutation<FiberType, ApiErrorResponse, { name: string }>({
    mutationFn: Cable.createFiberType,
    onSuccess: (fiberType) => {
      queryClient.setQueryData<FiberType[]>(["fiber-types"], (list) => (list ? [...list, fiberType] : [fiberType]))
      void queryClient.invalidateQueries({ queryKey: ["fiber-types"] })
    },
  })
}

export const useGetAllSfgStages = () => {
  return useQuery<SfgStage[], ApiErrorResponse>({
    queryFn: Cable.getAllSfgStages,
    queryKey: ["sfg-stages"],
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}

export const useGetAllCableProfiles = () => {
  return useQuery<CableProfile[], ApiErrorResponse>({
    queryFn: Cable.getAllCableProfiles,
    queryKey: ["cable-profiles"],
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}

export const useGetAllVerniers = () => {
  return useQuery<VernierResponse[], ApiErrorResponse>({
    queryFn: Cable.getAllVerniers,
    queryKey: ["verniers"],
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}

export const useGetBatchFiberTestingData = (batchCableProfileLinkId: number) => {
  return useQuery<BatchFiberTestingData, ApiErrorResponse>({
    queryFn: () => Cable.getBatchFiberTestingData(batchCableProfileLinkId),
    queryKey: ["batch-fiber-testing-data", batchCableProfileLinkId],
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    enabled: !!batchCableProfileLinkId,
  })
}

export const useSaveBatchCableProfileLink = () => {
  return useMutation<BatchCableProfileLinkResponse, ApiErrorResponse, BatchCableProfileLinkPayload>({
    mutationFn: Cable.saveBatchCableProfileLink,
  })
}

export const useSaveBatchCablePhysicalParameters = () => {
  const queryClient = useQueryClient()
  return useMutation<void, ApiErrorResponse, Partial<BatchCablePhysicalParametersPayload>>({
    mutationFn: Cable.saveBatchCablePhysicalParameters,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["batch-fiber-testing-data"],
      })
    },
  })
}

export const useSaveBatchFiberTestingData = () => {
  const queryClient = useQueryClient()
  return useMutation<void, ApiErrorResponse, SaveBatchFiberTestingDataPayload>({
    mutationFn: Cable.saveBatchFiberTestingData,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["batch-fiber-testing-data"],
      })
    },
  })
}

export const useSaveBatchFiberLengthAndIor = () => {
  const queryClient = useQueryClient()
  return useMutation<void, ApiErrorResponse, SaveBatchFiberLengthAndIorPayload>({
    mutationFn: Cable.saveBatchFiberLengthAndIor,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["batch-fiber-testing-data"],
      })
    },
  })
}
