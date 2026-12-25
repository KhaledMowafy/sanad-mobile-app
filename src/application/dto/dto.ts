import type { DraftStatus } from '@/domain/entities/draft';
import type { ArticleStatus } from '@/domain/entities/legal-article';
import type { Template } from '@/domain/entities/template';
import type { LibraryReference } from '@/domain/entities/library-reference';
import type { UsageBreakdown } from '@/domain/entities/profile';
import type { TokenCount, UsageSnapshot, UserPeriodUsage } from '@/domain/entities/usage';
import type { AccountKind } from '@/domain/entities/user';
import type { MessageRole, MessageStatus } from '@/domain/entities/message';
import type { RecencyBucket } from '@/domain/services/group-conversations-by-recency';
import type { Feedback } from '@/domain/value-objects/feedback';

/** Plain, serialisable shapes. These cross into presentation and into the client bundle. */

export interface CitationDto {
  id: string;
  lawName: string;
  lawNumber: number | null;
  lawYear: number | null;
  article: string;
  status: ArticleStatus;
  text: string | null;
  bookLabel: string | null;
}

/** Plain already, so the domain shape crosses as it is. */
export type ReferenceDto = LibraryReference;
export type TokenCountDto = TokenCount;
export type UsageSnapshotDto = UsageSnapshot;

export interface ArticleDto {
  lawName: string;
  lawNumber: number | null;
  lawYear: number | null;
  article: string;
  status: ArticleStatus;
  text: string;
  bookLabel: string | null;
}

export interface AttachmentDto {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface MessageDto {
  id: string;
  role: MessageRole;
  content: string;
  citations: CitationDto[];
  references: ReferenceDto[];
  attachments: AttachmentDto[];
  status: MessageStatus;
  errorCode: string | null;
  createdAt: string;
  feedback: Feedback | null;
  warning: string | null;
  usage: TokenCountDto | null;
  /** The step a streaming answer is at, before its first word. */
  stage?: string | null;
  /** Sentences corrected against the articles' text before the answer was sent. */
  corrected?: number;
  /** Every step the answer went through, with what it found; only on one streamed here. */
  steps?: ProgressStepDto[];
  /** Seconds from the ask to the latest step event; once sent, how long the answer took. */
  elapsedS?: number | null;
  /**
   * The browser's clock (ms) when `elapsedS` arrived, so the running step can be timed between
   * events. Set by the browser store only; never sent by a server.
   */
  elapsedAt?: number;
}

export interface ProgressStepDto {
  key: string;
  text: string;
  startedS: number;
  endedS: number | null;
  found: { text: string; items: string[] } | null;
}

export interface ChatAttachmentDto {
  id: string;
  name: string;
  kind: 'image' | 'pdf' | 'word' | 'text';
  sizeBytes: number;
  state: 'queued' | 'reading' | 'ready' | 'failed';
  extractedText: string;
  failed: boolean;
}

export interface ConversationDto {
  id: string;
  title: string;
  messages: MessageDto[];
  createdAt: string;
  updatedAt: string;
  usage: UsageSnapshotDto | null;
  /** The answer to the last question is still being written; null when the backend does not say. */
  answering: boolean | null;
}

export interface DraftDto {
  id: string;
  conversationId: string | null;
  templateCode: string | null;
  templateName: string | null;
  title: string | null;
  stage: string | null;
  review: string | null;
  corrected: number;
  prompt: string;
  status: DraftStatus;
  error: string | null;
  warning: string | null;
  output: string | null;
  createdAt: string;
  finishedAt: string | null;
  /** Every step it went through, with what each found. */
  steps: ProgressStepDto[];
  /** Seconds from the request, as the backend counts them; its whole time once it ended. */
  elapsedS: number | null;
  /** While it runs: how long drafts like it took lately, or null. */
  typicalS: number | null;
  /** Queued by the contract wizard: its request is already in the conversation as answers. */
  wizard: boolean;
  /** The conversation's files it was asked with. */
  files: AttachmentDto[];
  /** Whether there is a text: a draft can end done with none, the reason in `warning`. */
  written: boolean;
  /** The browser's clock (ms) when `elapsedS` arrived. Set by the browser store only. */
  elapsedAt?: number;
}

export interface ConversationSummaryDto {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ConversationGroupDto {
  bucket: RecencyBucket;
  items: ConversationSummaryDto[];
}

export interface UserDto {
  id: string;
  name: string;
  firstName: string;
  initial: string;
  email: string | null;
  /** E.164, +201XXXXXXXXX. */
  phone: string | null;
  /** A number waiting for its SMS code. */
  pendingPhone: string | null;
  /** Nothing else works until a number is added and confirmed. */
  phoneRequired: boolean;
  accountKind: AccountKind;
  barRegistrationNumber: string | null;
  professionalTitle: string | null;
  usage: UserPeriodUsage | null;
}

export interface ProfileDto {
  user: UserDto;
  role: string | null;
  provider: string | null;
  isVerified: boolean | null;
  isActive: boolean | null;
  createdAt: string | null;
  lastLogin: string | null;
  usage: UsageBreakdown | null;
}

/** Plain already, so the domain shape crosses as it is. */
export type TemplateDto = Template;
