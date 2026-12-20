import { Type } from 'class-transformer';
import {
  ArrayNotEmpty, IsArray, IsBoolean, IsDefined, IsIn, IsNumber, IsObject, IsOptional, IsString, Max, Min, ValidateNested,
} from 'class-validator';

export class MessageDto {
  @IsIn(['system', 'user', 'assistant', 'tool']) role: 'system' | 'user' | 'assistant' | 'tool';
  @IsDefined() content: string | { type: 'text'; text: string }[];
}

// Extra OpenAI fields (n, user, ...) are accepted and ignored: whitelist strips them.
export class ChatCompletionDto {
  @IsString() model: string;
  @IsArray() @ArrayNotEmpty() @ValidateNested({ each: true }) @Type(() => MessageDto) messages: MessageDto[];
  @IsOptional() @IsBoolean() stream?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(2) temperature?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) top_p?: number;
  @IsOptional() @IsNumber() @Min(1) max_tokens?: number;
  @IsOptional() @IsNumber() seed?: number;
  @IsOptional() stop?: string | string[];
  @IsOptional() @IsObject() response_format?: { type?: string; json_schema?: { schema?: Record<string, unknown> } };
}

export class EmbeddingsDto {
  @IsString() model: string;
  @IsDefined() input: string | string[];
}
