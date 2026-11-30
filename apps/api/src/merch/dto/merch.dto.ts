import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import { PAYMENT_METHODS, type PaymentMethod } from '../domain/merch';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'must be a day like 2026-12-10';
const MAX_RUPIAH = 100_000_000;
const MAX_QUANTITY = 10_000;

const boolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class VariantDto {
  @ApiProperty({ example: 'L' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: 20, description: 'Opening stock.' })
  @IsInt()
  @Min(0)
  @Max(MAX_QUANTITY)
  stock!: number;
}

/** US-19.1: a product with its variants and opening stock (photos are added afterwards). */
export class CreateProductDto {
  @ApiProperty({ example: 'Hoodie HMTC 2026' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'Hoodie fleece navy dengan bordir logo HMTC.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @ApiProperty({ example: 150000, description: 'Sell price, integer rupiah.' })
  @IsInt()
  @Min(0)
  @Max(MAX_RUPIAH)
  price!: number;

  @ApiProperty({
    example: 90000,
    description: 'Cost price, integer rupiah; only EDD and Sekjen Keu see it.',
  })
  @IsInt()
  @Min(0)
  @Max(MAX_RUPIAH)
  costPrice!: number;

  @ApiProperty({ type: [VariantDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  variants!: VariantDto[];
}

/** US-19.1: name, description and prices; variants have their own endpoint. */
export class UpdateProductDto extends PartialType(OmitType(CreateProductDto, ['variants'])) {}

export class ListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: false, description: 'List archived products instead.' })
  @IsOptional()
  @Transform(boolean)
  @IsIn([true, false])
  archived?: boolean;
}

/** US-19.2: a restock adds items with a note saying where they came from. */
export class RestockDto {
  @ApiProperty({ example: 10 })
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity!: number;

  @ApiProperty({ example: 'Produksi batch 2 dari vendor' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  note!: string;
}

/** US-19.2: one sale; the price defaults to the product's sell price. */
export class CreateSaleDto {
  @ApiProperty()
  @IsUUID()
  variantId!: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity!: number;

  @ApiPropertyOptional({ example: 140000, description: 'Unit price actually charged (discount).' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_RUPIAH)
  unitPrice?: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  method!: PaymentMethod;

  @ApiPropertyOptional({ example: 'Andi 2024' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  buyerName?: string;

  @ApiPropertyOptional({ example: '2026-12-12T10:00:00+07:00', description: 'Defaults to now.' })
  @IsOptional()
  @IsISO8601({ strict: true })
  soldAt?: string;
}

/** WIB days, both inclusive (US-19.4). */
export class DayRangeQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DAY, { message: `from ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `from ${DAY_MESSAGE}` })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DAY, { message: `to ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `to ${DAY_MESSAGE}` })
  to?: string;
}

export class ListSalesQueryDto extends DayRangeQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productId?: string;
}

/** US-19.4: multipart fields next to the required `file` proof. */
export class CreateDepositDto {
  @ApiProperty({ example: '2026-12-15' })
  @Matches(DAY, { message: `depositedOn ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `depositedOn ${DAY_MESSAGE}` })
  depositedOn!: string;

  @ApiProperty({ example: 500000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RUPIAH)
  amount!: number;

  @ApiPropertyOptional({ example: 'Laba penjualan November' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  note?: string;
}
