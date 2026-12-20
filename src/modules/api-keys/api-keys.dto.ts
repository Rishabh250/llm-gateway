import { IsArray, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

export class CreateApiKeyDto {
  @IsString() @MinLength(1) name: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) rateLimitPerMin?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) allowedModels?: string[];
}
