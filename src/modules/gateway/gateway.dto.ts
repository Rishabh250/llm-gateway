import { Type } from 'class-transformer';
import {
  ArrayNotEmpty, IsArray, IsBoolean, IsDefined, IsIn, IsNumber, IsObject, IsOptional, IsString, Max, Min, ValidateNested, Validate, ValidatorConstraint, ValidatorConstraintInterface,
} from 'class-validator';

const isPart = (p: any) =>
  p?.type === 'text' ? typeof p.text === 'string' : p?.type === 'image_url' && typeof p.image_url?.url === 'string';
export const isValidContent = (c: unknown) => typeof c === 'string' || (Array.isArray(c) && c.every(isPart));

// Must be @ValidatorConstraint-registered, or class-validator silently skips it.
@ValidatorConstraint({ name: 'messageContent' })
class ContentConstraint implements ValidatorConstraintInterface {
  validate = isValidContent;
  defaultMessage = () => 'content must be a string or an array of text/image_url parts';
}

export class MessageDto {
  @IsIn(['system', 'user', 'assistant', 'tool']) role: 'system' | 'user' | 'assistant' | 'tool';
  @Validate(ContentConstraint)
  content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[];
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
