import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export enum CableTypeEnum {
  IBR = 'IBR',
  MULTI_TUBE = 'MULTI_TUBE',
  FLAT_RIBBON = 'FLAT_RIBBON',
}
export type CableType = CableTypeEnum;
export class TestAt {
  @IsBoolean()
  '1310': boolean;

  @IsBoolean()
  '1550': boolean;

  @IsBoolean()
  '1625': boolean;
}
export class RunSkippyMetricsWithImageDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120000)
  timeoutMs?: number;

  @IsObject()
  @ValidateNested()
  @Type(() => TestAt)
  testAt: TestAt;

  @IsEnum(CableTypeEnum)
  cableType: CableType;

  @IsBoolean()
  @IsOptional()
  developerMode?: boolean;

  /** Manual mode: record the losses and the photo without asking the AI server for colours. */
  @IsBoolean()
  @IsOptional()
  skipPrediction?: boolean;
}
