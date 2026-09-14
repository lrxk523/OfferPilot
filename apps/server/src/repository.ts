import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  ActionLogSchema,
  ApplicationSchema,
  HRSchema,
  JobSchema,
  LivenessResultSchema,
  MatchResultSchema,
  ReferralSchema,
  ReplySchema,
  ResumeRevisionDraftSchema,
  ResumeProfileSchema,
  ResumeVersionSchema,
  UserIntentSchema,
  type ActionLog,
  type Application,
  type HR,
  type Job,
  type LivenessResult,
  type MatchResult,
  type Referral,
  type Reply,
  type ResumeProfile,
  type ResumeRevisionDraft,
  type ResumeVersion,
  type UserIntent,
} from "@offerpilot/shared";
import { z } from "zod";

const StoreDataSchema = z.object({
  version: z.literal(1).default(1),
  intent: UserIntentSchema.nullable().default(null),
  profile: ResumeProfileSchema.nullable().default(null),
  resumeVersions: z.array(ResumeVersionSchema).default([]),
  jobs: z.array(JobSchema).default([]),
  hrs: z.array(HRSchema).default([]),
  livenessResults: z.array(LivenessResultSchema).default([]),
  matchResults: z.array(MatchResultSchema).default([]),
  revisionDrafts: z.array(ResumeRevisionDraftSchema).default([]),
  applications: z.array(ApplicationSchema).default([]),
  replies: z.array(ReplySchema).default([]),
  referrals: z.array(ReferralSchema).default([]),
  actionLogs: z.array(ActionLogSchema).default([]),
  counters: z.object({ scannedJobs: z.number().int().default(0) }).default({ scannedJobs: 0 }),
});

export type StoreData = z.infer<typeof StoreDataSchema>;

const emptyData = (): StoreData => StoreDataSchema.parse({ version: 1 });

export interface OfferPilotRepository {
  read(): Promise<StoreData>;
  update<T>(mutator: (data: StoreData) => T | Promise<T>): Promise<T>;
}

export class JsonRepository implements OfferPilotRepository {
  private data: StoreData = emptyData();
  private queue: Promise<unknown> = Promise.resolve();
  private readonly absolutePath: string;

  private constructor(dataFile: string, data: StoreData) {
    this.absolutePath = resolve(dataFile);
    this.data = data;
  }

  static async open(dataFile: string): Promise<JsonRepository> {
    const absolutePath = resolve(dataFile);
    try {
      const raw = await readFile(absolutePath, "utf8");
      return new JsonRepository(absolutePath, StoreDataSchema.parse(JSON.parse(raw)));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") throw error;
      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, JSON.stringify(emptyData(), null, 2), "utf8");
      return new JsonRepository(absolutePath, emptyData());
    }
  }

  async read(): Promise<StoreData> {
    await this.queue;
    return structuredClone(this.data);
  }

  async update<T>(mutator: (data: StoreData) => T | Promise<T>): Promise<T> {
    const operation = this.queue.then(async () => {
      const draft = structuredClone(this.data);
      const result = await mutator(draft);
      this.data = StoreDataSchema.parse(draft);
      const temporary = `${this.absolutePath}.tmp`;
      await writeFile(temporary, JSON.stringify(this.data, null, 2), "utf8");
      await rename(temporary, this.absolutePath);
      return result;
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }
}

export class MemoryRepository implements OfferPilotRepository {
  private data: StoreData = emptyData();

  async read(): Promise<StoreData> {
    return structuredClone(this.data);
  }

  async update<T>(mutator: (data: StoreData) => T | Promise<T>): Promise<T> {
    const draft = structuredClone(this.data);
    const result = await mutator(draft);
    this.data = StoreDataSchema.parse(draft);
    return result;
  }
}

export const entityCollections = {
  actionLog: { schema: ActionLogSchema, parse: (value: unknown) => value as ActionLog },
  application: { schema: ApplicationSchema, parse: (value: unknown) => value as Application },
  job: { schema: JobSchema, parse: (value: unknown) => value as Job },
  hr: { schema: HRSchema, parse: (value: unknown) => value as HR },
  liveness: { schema: LivenessResultSchema, parse: (value: unknown) => value as LivenessResult },
  match: { schema: MatchResultSchema, parse: (value: unknown) => value as MatchResult },
  reply: { schema: ReplySchema, parse: (value: unknown) => value as Reply },
  referral: { schema: ReferralSchema, parse: (value: unknown) => value as Referral },
  intent: { schema: UserIntentSchema, parse: (value: unknown) => value as UserIntent },
  profile: { schema: ResumeProfileSchema, parse: (value: unknown) => value as ResumeProfile },
  version: { schema: ResumeVersionSchema, parse: (value: unknown) => value as ResumeVersion },
  revision: { schema: ResumeRevisionDraftSchema, parse: (value: unknown) => value as ResumeRevisionDraft },
} as const;
