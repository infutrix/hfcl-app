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
  Customer,
  OperatorBatchesResponse,
  OperatorDashboardStats,
  SaveBatchFiberLengthAndIorPayload,
  SaveBatchFiberTestingDataPayload,
  SfgStage,
  UpdateBatchPayload,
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

  /**
   * Creates the batch for the logged-in tester, or opens it if it is theirs or nobody holds it.
   * Rejects with a BatchInUseError when another tester holds it, unless take_over is set.
   */
  static async startBatch(data: { batch_name: string; take_over?: boolean }): Promise<Batch> {
    return await apiCms.post("/batches/start", data)
  }

  static async updateBatch(id: number, data: UpdateBatchPayload): Promise<Batch> {
    return await apiCms.patch(`/batches/${id}`, data)
  }

  static async getAllCustomers(): Promise<Customer[]> {
    return await apiCms.get("/customers")
  }

  /** Only the name is required; the admin can fill in the rest later. */
  static async createCustomer(data: { name: string }): Promise<Customer> {
    return await apiCms.post("/customers", data)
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
    if (payload.ai_response) formData.append("ai_response", payload.ai_response)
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
