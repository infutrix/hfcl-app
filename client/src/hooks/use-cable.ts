import Cable from "@/lib/repositories/cable.repository"
import type {
  Batch,
  BatchCablePhysicalParametersPayload,
  BatchCableProfileLinkPayload,
  BatchCableProfileLinkResponse,
  BatchFiberTestingData,
  BatchSearchResponse,
  CableProfile,
  OperatorBatchesResponse,
  OperatorDashboardStats,
  SaveBatchFiberLengthAndIorPayload,
  SaveBatchFiberTestingDataPayload,
  SfgStage,
  VernierResponse,
} from "@/lib/types/cable"
import type { ApiErrorResponse } from "@/lib/types/common"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"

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

export const BATCH_SEARCH_PAGE_SIZE = 10

/** Batch picker: first 10 newest batches, then the next 10 each time the list is scrolled to the end. */
export const useSearchBatches = (q: string, enabled: boolean) => {
  return useInfiniteQuery<BatchSearchResponse, ApiErrorResponse, InfiniteData<BatchSearchResponse>, string[], number>({
    queryKey: ["batches", "search", q],
    queryFn: ({ pageParam }) => Cable.searchBatches({ q, page: pageParam, limit: BATCH_SEARCH_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled,
    staleTime: 30 * 1000,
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
