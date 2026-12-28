import apiCms from "../api/http-client-cms"
import type {
  Batch,
  BatchCablePhysicalParametersPayload,
  BatchCableProfileLinkPayload,
  BatchCableProfileLinkResponse,
  BatchFiberTestingData,
  BatchSearchResponse,
  BatchSearchScope,
  CableProfile,
  OperatorBatchesResponse,
  OperatorDashboardStats,
  SaveBatchFiberLengthAndIorPayload,
  SaveBatchFiberTestingDataPayload,
  SfgStage,
  VernierResponse,
} from "../types/cable"

export default class Cable {
  static async getOperatorDashboardStats(): Promise<OperatorDashboardStats> {
    return await apiCms.get("/operator-dashboard")
  }

  static async getOperatorBatches(): Promise<OperatorBatchesResponse[]> {
    return await apiCms.get("/operator-dashboard/batches")
  }

  static async getAllBatches(): Promise<Batch[]> {
    return await apiCms.get("/batches")
  }

  /** Active batches, newest first, a page at a time; q matches part of the batch number. */
  static async searchBatches(params: {
    q?: string
    page: number
    limit: number
    scope: BatchSearchScope
  }): Promise<BatchSearchResponse> {
    return await apiCms.get("/batches/search", { params: { ...params, q: params.q || undefined } })
  }

  /** Assigns the batch to the logged-in tester; no other tester can test it afterwards. */
  static async pickBatch(id: number): Promise<Batch> {
    return await apiCms.post(`/batches/${id}/pick`)
  }

  static async getBatch(id: number): Promise<Batch> {
    return await apiCms.get(`/batches/${id}`)
  }

  static async getAllSfgStages(): Promise<SfgStage[]> {
    return await apiCms.get("/sfg-stages")
  }

  static async getAllCableProfiles(): Promise<CableProfile[]> {
    return await apiCms.get("/cable-profiles")
  }

  static async saveBatchCableProfileLink(data: BatchCableProfileLinkPayload): Promise<BatchCableProfileLinkResponse> {
    return await apiCms.post("/batch-cable-profiles", data)
  }

  static async saveBatchCablePhysicalParameters(data: Partial<BatchCablePhysicalParametersPayload>): Promise<void> {
    return await apiCms.post("/batch-physical-params", data)
  }

  static async getBatchFiberTestingData(batchCableProfileLinkId: number): Promise<BatchFiberTestingData> {
    return await apiCms.get(`/batch-fiber-testing/saved/${batchCableProfileLinkId}`)
  }

  static async saveBatchFiberTestingData(data: SaveBatchFiberTestingDataPayload): Promise<void> {
    const { fibre_id, image, ...payload } = data
    if (!image) {
      await apiCms.put(`/batch-fiber-testing/${fibre_id}`, payload)
      return
    }
    const formData = new FormData()
    formData.append("fiber_wavelengths", JSON.stringify(payload.fiber_wavelengths))
    formData.append("ai_response", payload.ai_response)
    formData.append("image", image, `fiber-${fibre_id}.${image.type.split("/")[1] || "jpg"}`)
    await apiCms.put(`/batch-fiber-testing/${fibre_id}`, formData)
  }

  static async saveBatchFiberLengthAndIor(data: SaveBatchFiberLengthAndIorPayload): Promise<void> {
    await apiCms.post("/batch-cable-wavelength-testing", data)
  }

  static async getAllVerniers(): Promise<VernierResponse[]> {
    return await apiCms.get("/vernier-nos")
  }
}
