export type BatchCableProfileLinkPayload = {
  batch_id: number
  otdr_device_id: number
  cable_profile_id: number
  customer_id?: number
  stage_id: number
  fiber_type: string
}

export type BatchCablePhysicalParametersPayload = {
  batch_cable_profile_id: number
  vernier_id: number
  iem: string
  oem_length_of_sfg_m: string
  inner_sheath_mm: string
  outer_sheath_mm: string
  cable_dia_mm: string
  tube_id_od_nm: string
  frp_dia_nm: string
  stripability_rib_separation: OK_NOT_OK
  visual_inspection: OK_NOT_OK
  wpt: OK_NOT_OK
  wpt_drip: OK_NOT_OK
  sheath_removal_r_lc: OK_NOT_OK
  fiber_seg_of_ribbon: OK_NOT_OK
  ribbon_print_qty: OK_NOT_OK
  color_of_fiber: OK_NOT_OK
  ribbon_rub_test: OK_NOT_OK
  ribbon_stiffness: OK_NOT_OK
  ribbon_separation: OK_NOT_OK
  remark: string
  status: "PENDING" | "PASS"
}

export const OK_NOT_OK = ["OK", "Not Ok", "N/A"] as const
export type OK_NOT_OK = (typeof OK_NOT_OK)[number]

export type BatchCableProfileLinkResponse = {
  id: number
}

export type OperatorDashboardStats = {
  pending_count: number
  in_progress_count: number
  completed_count: number
}

export type OperatorBatchesResponse = {
  id: number
  plant: {
    id: number
    plant_name: string
    location: string
    status: true
    created_at: string
    modified_at: string
  }
  batch: {
    id: number
    plant: {
      id: number
      plant_name: string
      location: string
      status: boolean
      created_at: string
      modified_at: string
    }
    customer: {
      id: number
      name: string
      phone: string
      email: string
      company_name: string
      address: string
      status: boolean
      deleted: boolean
      created_at: string
      updated_at: string
    }
    batch: string
    fiber_type: string
    status: boolean
    created_at: string
    modified_at: string
  }
  batch_name: string
  cable_type: {
    id: number
    name: string
    attributes: Array<{
      attribute_name: "Strand" | "Ribbon" | "Fiber"
      attribute_markings: boolean
      attribute_color_count: number
    }>
    status: boolean
    deleted: boolean
    parent_type_id: null | number
    created_at: string
    updated_at: string
  }
  cable_profile: {
    id: number
    cable_profile_name: string
    profile_key_value: string
    status: boolean
    deleted: boolean
    created_at: string
    modified_at: string
  }
  otdr_device: {
    id: number
    device_name: string
    device_id: string
    ip_address: string
    port: number
    manufacturer: string
    model: string
    serial_number: string
    plant_id: number
    status: boolean
    created_at: string
    modified_at: string
    plant: {
      id: number
      plant_name: string
      location: string
      status: boolean
      created_at: string
      modified_at: string
    }
  }
  otdr_length_km: number
  operator: {
    id: number
    first_name: string
    last_name: string
    email: string
    userRole: {
      id: number
      role: string
      identifier: string
      created_at: string
      modified_at: string
    }
    role_id: number
    plant: {
      id: number
      plant_name: string
      location: string
      status: boolean
      created_at: string
      modified_at: string
    }
    status: string
    deleted: 0 | 1
    created_at: string
    modified_at: string
  }
  customer: {
    id: number
    name: string
    phone: string
    email: string
    company_name: string
    address: string
    status: boolean
    deleted: boolean
    created_at: string
    updated_at: string
  }
  sfg_stage: {
    id: number
    name: string
    code: string
    sequence: number
    status: boolean
    deleted: boolean
    created_at: string
    updated_at: string
  }
  wavelength_testing: Array<{
    id: number
    ior_value_in_nm: string
    fiber_value: string
    created_at: string
    modified_at: string
  }>
  physical_params: null
  fiber_type: string
  status: 0 | 1 | 2
  deleted: boolean
  created_at: string
  modified_at: string
}

export type Batch = {
  id: number
  plant: {
    id: number
    plant_name: string
    location: string
    status: boolean
    created_at: string
    modified_at: string
  } | null
  customer: {
    id: number
    name: string
    phone: string
    email: string
    company_name: string
    address: string
    status: boolean
    deleted: boolean
    created_at: string
    updated_at: string
  } | null
  /** Set by the tester holding the batch on the QA dashboard; null until they pick one. */
  sfg_stage: { id: number; name: string } | null
  cable_type: { id: number; name: string } | null
  cable_profile: { id: number; cable_profile_name: string } | null
  /** Batch number, which is also the drum number. */
  batch: string
  fiber_type: string
  status: boolean
  created_at: string
  modified_at: string
  /** The tester holding the batch; only they can test it. Null until someone starts or picks it up. */
  assigned_to?: { id: number; first_name: string; last_name: string } | null
  assigned_at?: string | null
  /** Filled in by GET /batches/:id and the start / update calls. */
  testing?: {
    session_count: number
    tested_fibers: number
    /** Fiber results, physical parameters or length / IOR readings are saved. */
    has_saved_data: boolean
  }
}

/** Fields the tester holding a batch can set from the QA dashboard. */
export type UpdateBatchPayload = {
  customer_id?: number
  sfg_stage_id?: number
  fiber_type?: string
  cable_type_id?: number
  cable_profile_id?: number
  /** Confirms that a cable profile change may delete the saved test data. */
  reset_test_data?: boolean
}

/** 409 body of POST /batches/start when another tester holds the batch. */
export type BatchInUseError = {
  statusCode: 409
  code: "BATCH_IN_USE"
  message: string
  assigned_to: { id: number; name: string }
}

export type Customer = {
  id: number
  name: string
  company_name: string | null
  status: boolean
}

/** mine: batches the tester picked up. available: set-up batches nobody has picked up yet. */
export type BatchSearchScope = "mine" | "available"

export type BatchSearchResponse = {
  items: Batch[]
  total: number
  page: number
  limit: number
  has_more: boolean
}

export type SfgStage = {
  id: number
  name: string
  code: null | string
  sequence: number
  status: boolean
  deleted: boolean
  created_at: string
  updated_at: string
}

type WavelengthConfig = {
  id: number
  wavelength: number
  gri: string
  min_attenuation: string
  max_attenuation: string
  unit: string
  created_at: string
  updated_at: string
}

type BaseCableProfile = {
  id: number
  cable_profile_name: string
  profile_key_value: string
  status: boolean
  deleted: boolean
  created_at: string
  modified_at: string
  wavelength_configs: WavelengthConfig[]
  /** The cable type the profile belongs to (sent by GET /cable-profiles). */
  cable_type?: { id: number; name: string } | null
}

export type CableType = "IBR" | "MULTI_TUBE" | "FLAT_RIBBON"

export type IbrColorProfile = {
  cable_type: "IBR"
  profile_display_name: string
  profile_key_value: string
  strandCount: number
  ribbonCount: number
  fiberCount: number
  totalFibers: number
  strandColors: string[]
  fiberColors: string[]
}

export type FlatRibbonColorProfile = {
  cable_type: "FLAT_RIBBON"
  profile_display_name: string
  profile_key_value: string
  ribbonCount: number
  fiberCount: number
  totalFibers: number
  fiberColors: string[]
}

export type MultiTubeColorProfile = {
  cable_type: "MULTI_TUBE"
  profile_display_name: string
  profile_key_value: string
  tubeCount: number
  fiberCount: number
  totalFibers: number
  tubeColors: {
    innerLayer: string[]
    outerLayer: string[]
  }
  fiberColors: string[]
}

export type IbrCableProfile = BaseCableProfile & {
  colorProfile: IbrColorProfile
}

export type FlatRibbonCableProfile = BaseCableProfile & {
  colorProfile: FlatRibbonColorProfile
}

export type MultiTubeCableProfile = BaseCableProfile & {
  colorProfile: MultiTubeColorProfile
}

export type CableProfile = IbrCableProfile | FlatRibbonCableProfile | MultiTubeCableProfile

type Header = {
  key: string
  label: string
}

export type FiberWavelength = {
  wavelength_nm: string
  measured_value: string
}

type BaseFiberRow = {
  id: number
  fiber_number: number
  testing_counter: number

  attribute1_name: string
  attribute1_value: string

  attribute2_name: string
  attribute2_value: string

  attribute3_name?: string
  attribute3_value?: string

  fiber_wavelengths: FiberWavelength[]

  status: boolean
  created_at: string
  modified_at: string
}

export type BatchFiberTestingData = {
  headers: Header[]
  rows: BaseFiberRow[]
  batch_cable_profile: {
    physical_params: Partial<{
      id: number
      vernier: null | {
        id: number
        status: boolean
        vernier_no: string
      }
      iem: string
      oem_length_of_sfg_m: string
      inner_sheath_mm: string
      outer_sheath_mm: string
      cable_dia_mm: string
      tube_id_od_nm: string
      frp_dia_nm: string
      stripability_rib_separation: OK_NOT_OK
      visual_inspection: OK_NOT_OK
      wpt: OK_NOT_OK
      wpt_drip: OK_NOT_OK
      sheath_removal_r_lc: OK_NOT_OK
      fiber_seg_of_ribbon: OK_NOT_OK
      ribbon_print_qty: OK_NOT_OK
      color_of_fiber: OK_NOT_OK
      ribbon_rub_test: OK_NOT_OK
      ribbon_stiffness: OK_NOT_OK
      ribbon_separation: OK_NOT_OK
      remark: string
      status: "PASS" | "PENDING"
    }>
    otdr_length_km: number
    wavelength_testing: Array<{
      fiber_value: string
      ior_value_in_nm: string // "1550.0000" use parseInt("1550.0000").toString() to get "1550"
    }>
  }
  colorProfile: {
    cable_type: CableType
    physical_dimensions: [
      Array<{ key: "ID" | "OD" | "FRP" | "Inner" | "Outer" | "Cable dia"; value: number }>,
      Array<{ key: "ID" | "OD" | "FRP" | "Inner" | "Outer" | "Cable dia"; value: number }>,
    ]
  }
}

export type VernierResponse = {
  id: number
  vernier_no: string
  status: boolean
  created_at: string
  modified_at: string
}

export type SaveBatchFiberTestingDataPayload = {
  fiber_wavelengths: FiberWavelength[]
  /** Left out for manual tests and edits, which have no AI reading. */
  ai_response?: string
  fibre_id: number
  /** Fiber photo the AI judged; stored with this test on the main server. */
  image?: Blob | null
}

export type SaveBatchFiberLengthAndIorPayload = {
  batch_cable_profile_id: number
  otdr_length_km: number
  wavelength_testing: {
    ior_value_in_nm: string
    fiber_value: string
  }[]
}
