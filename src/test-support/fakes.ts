import type { AppError } from '@/application/errors';
import type { AuthService, SignUpData, SignupMethod } from '@/application/ports/auth';
import type { ChatEvent, ChatGateway, StreamAnswerRequest } from '@/application/ports/chat-gateway';
import type { Clock, IdGenerator } from '@/application/ports/platform';
import type { ConversationRepository, LegalTextRepository } from '@/application/ports/repositories';
import { err, ok, type Result } from '@/application/result';
import type { Conversation } from '@/domain/entities/conversation';
import type { LegalArticle } from '@/domain/entities/legal-article';
import type { User } from '@/domain/entities/user';
import type { ArticleReference } from '@/domain/value-objects/article-reference';
import type { ConversationTitle } from '@/domain/value-objects/conversation-title';
import type { EgyptianPhoneNumber } from '@/domain/value-objects/egyptian-phone-number';
import type { Email } from '@/domain/value-objects/email';
import type { Password } from '@/domain/value-objects/password';
import {
  identifierValue,
  type SignInIdentifier,
} from '@/domain/value-objects/sign-in-identifier';
import type { Feedback } from '@/domain/value-objects/feedback';

export class FixedClock implements Clock {
  constructor(private readonly at = new Date('2026-10-15T10:00:00Z')) {}
  now(): Date {
    return this.at;
  }
}

export class SequentialIds implements IdGenerator {
  private n = 0;
  next(): string {
    this.n += 1;
    return `id-${this.n}`;
  }
}

export class FakeChatGateway implements ChatGateway {
  requests: StreamAnswerRequest[] = [];
  feedback: { conversationId: string; messageId: string; feedback: Feedback | null }[] = [];
  feedbackResult: Result<void, AppError> = ok(undefined);

  constructor(
    private readonly script: (signal?: AbortSignal) => AsyncIterable<ChatEvent> = () =>
      toStream([]),
  ) {}

  streamAnswer(request: StreamAnswerRequest, signal?: AbortSignal): AsyncIterable<ChatEvent> {
    this.requests.push(request);
    return this.script(signal);
  }

  submitFeedback(input: {
    conversationId: string;
    messageId: string;
    feedback: Feedback | null;
  }): Promise<Result<void, AppError>> {
    this.feedback.push(input);
    return Promise.resolve(this.feedbackResult);
  }

  stopped: string[] = [];
  stopResult: Result<boolean, AppError> = ok(true);

  stopAnswer(conversationId: string): Promise<Result<boolean, AppError>> {
    this.stopped.push(conversationId);
    return Promise.resolve(this.stopResult);
  }
}

export async function* toStream(events: ChatEvent[]): AsyncGenerator<ChatEvent> {
  for (const event of events) yield event;
}

export class FakeConversationRepository implements ConversationRepository {
  renamed: { id: string; title: string }[] = [];
  removed: string[] = [];
  searched: string[] = [];
  failWith: AppError | null = null;

  constructor(public conversations: Conversation[] = []) {}

  private fail<T>(): Result<T, AppError> | null {
    return this.failWith ? err(this.failWith) : null;
  }

  list(): Promise<Result<readonly Conversation[], AppError>> {
    return Promise.resolve(this.fail() ?? ok(this.conversations));
  }

  get(id: string): Promise<Result<Conversation, AppError>> {
    const failure = this.fail<Conversation>();
    if (failure) return Promise.resolve(failure);
    const found = this.conversations.find((c) => c.id === id);
    return Promise.resolve(found ? ok(found) : err({ kind: 'not_found' }));
  }

  search(query: string): Promise<Result<readonly Conversation[], AppError>> {
    this.searched.push(query);
    return Promise.resolve(
      this.fail() ?? ok(this.conversations.filter((c) => c.title.includes(query))),
    );
  }

  rename(id: string, title: ConversationTitle): Promise<Result<void, AppError>> {
    this.renamed.push({ id, title: title.value });
    return Promise.resolve(this.fail<void>() ?? ok(undefined));
  }

  created: (string | null)[] = [];

  create(title: ConversationTitle | null): Promise<Result<Conversation, AppError>> {
    this.created.push(title?.value ?? null);
    const conversation: Conversation = {
      id: `new-${this.created.length}`,
      title: title?.value ?? 'محادثة جديدة',
      messages: [],
      createdAt: new Date('2026-10-15T10:00:00Z'),
      updatedAt: new Date('2026-10-15T10:00:00Z'),
    };
    this.conversations = [conversation, ...this.conversations];
    return Promise.resolve(this.fail<Conversation>() ?? ok(conversation));
  }

  remove(id: string): Promise<Result<void, AppError>> {
    this.removed.push(id);
    return Promise.resolve(this.fail<void>() ?? ok(undefined));
  }
}

export class FakeLegalTextRepository implements LegalTextRepository {
  constructor(private readonly articles: LegalArticle[] = []) {}

  getArticle(reference: ArticleReference): Promise<Result<LegalArticle, AppError>> {
    const found = this.articles.find((a) => a.reference.equals(reference));
    return Promise.resolve(found ? ok(found) : err({ kind: 'not_found' }));
  }
}

/** How a fake records a number or an address: its normalised value. */
const idValue = (identifier: SignInIdentifier) => identifierValue(identifier);

export class FakeAuthService implements AuthService {
  signInCalls: { identifier: string; kind: SignInIdentifier['kind']; password: string }[] = [];
  signUpCalls: SignUpData[] = [];
  verifyPhoneCalls: { phone: string; code: string }[] = [];
  verifyEmailCalls: { email: string; code: string }[] = [];
  resendCalls: string[] = [];
  addPhoneCalls: string[] = [];
  confirmPhoneCalls: string[] = [];
  signedOut = 0;
  deleted = 0;
  signUpResult: Result<{ readonly contact: string }, AppError> | null = null;
  method: Result<SignupMethod, AppError> = ok('phone');
  verifyResult: Result<void, AppError> = ok(undefined);
  addPhoneResult: Result<void, AppError> = ok(undefined);
  confirmPhoneResult: Result<User, AppError> | null = null;

  constructor(
    public result: Result<User, AppError>,
    public current: Result<User | null, AppError> = ok(null),
  ) {}

  signIn(identifier: SignInIdentifier, password: string): Promise<Result<User, AppError>> {
    this.signInCalls.push({ identifier: idValue(identifier), kind: identifier.kind, password });
    return Promise.resolve(this.result);
  }

  signupMethod(): Promise<Result<SignupMethod, AppError>> {
    return Promise.resolve(this.method);
  }

  signUp(data: SignUpData): Promise<Result<{ readonly contact: string }, AppError>> {
    this.signUpCalls.push(data);
    return Promise.resolve(this.signUpResult ?? ok({ contact: idValue(data.contact) }));
  }

  verifyPhone(phone: EgyptianPhoneNumber, code: string): Promise<Result<void, AppError>> {
    this.verifyPhoneCalls.push({ phone: phone.e164, code });
    return Promise.resolve(this.verifyResult);
  }

  verifyEmail(email: Email, code: string): Promise<Result<void, AppError>> {
    this.verifyEmailCalls.push({ email: email.value, code });
    return Promise.resolve(this.verifyResult);
  }

  resendVerification(identifier: SignInIdentifier): Promise<Result<void, AppError>> {
    this.resendCalls.push(idValue(identifier));
    return Promise.resolve(ok(undefined));
  }

  resetRequests: string[] = [];
  resetChecks: { identifier: string; code: string }[] = [];
  resetCalls: { identifier: string; code: string; password: string }[] = [];
  resetCheckResult: Result<void, AppError> = ok(undefined);
  resetResult: Result<void, AppError> = ok(undefined);

  requestPasswordReset(identifier: SignInIdentifier): Promise<Result<void, AppError>> {
    this.resetRequests.push(idValue(identifier));
    return Promise.resolve(ok(undefined));
  }

  checkResetCode(identifier: SignInIdentifier, code: string): Promise<Result<void, AppError>> {
    this.resetChecks.push({ identifier: idValue(identifier), code });
    return Promise.resolve(this.resetCheckResult);
  }

  resetPassword(
    identifier: SignInIdentifier,
    code: string,
    password: Password,
  ): Promise<Result<void, AppError>> {
    this.resetCalls.push({ identifier: idValue(identifier), code, password: password.value });
    return Promise.resolve(this.resetResult);
  }

  addPhone(phone: EgyptianPhoneNumber): Promise<Result<void, AppError>> {
    this.addPhoneCalls.push(phone.e164);
    return Promise.resolve(this.addPhoneResult);
  }

  confirmPhone(code: string): Promise<Result<User, AppError>> {
    this.confirmPhoneCalls.push(code);
    return Promise.resolve(this.confirmPhoneResult ?? this.result);
  }

  signOut(): Promise<Result<void, AppError>> {
    this.signedOut += 1;
    return Promise.resolve(ok(undefined));
  }

  deleteAccount(): Promise<Result<void, AppError>> {
    this.deleted += 1;
    return Promise.resolve(ok(undefined));
  }

  currentUser(): Promise<Result<User | null, AppError>> {
    return Promise.resolve(this.current);
  }
}
