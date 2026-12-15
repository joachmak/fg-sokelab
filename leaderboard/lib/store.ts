import { Redis } from "@upstash/redis";
import type { Qrels, Summary } from "./evaluation";
import { mockSubmissions } from "./mock";

// MOCK_DATA=1 (`npm run dev:mock`): ingen Redis, bare et minnelager fylt med mock-data.
const MOCK = process.env.MOCK_DATA === "1";
const memory = globalThis as unknown as { sokelabMock?: { open: boolean; submissions: Submission[] } };
function mock() {
  memory.sokelabMock ??= { open: true, submissions: mockSubmissions() };
  return memory.sokelabMock;
}

// Vercel Marketplace (Upstash) setter KV_REST_API_*; en Upstash-konto direkte gir UPSTASH_REDIS_REST_*.
let client: Redis | null = null;
function redis(): Redis {
  client ??= new Redis({
    url: process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "",
    token: process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "",
  });
  return client;
}

const OPEN_KEY = "sokelab:open";
const SUBMISSIONS_KEY = "sokelab:submissions";

export type Submission = { team: string; mode: string; at: string; summary: Summary };

export async function isOpen(): Promise<boolean> {
  if (MOCK) return mock().open;
  // Klienten deserialiserer automatisk, så "1" kan komme tilbake som tallet 1
  return String(await redis().get(OPEN_KEY)) === "1";
}

export async function setOpen(open: boolean) {
  if (MOCK) return void (mock().open = open);
  await redis().set(OPEN_KEY, open ? "1" : "0");
}

export async function addSubmission(s: Submission) {
  if (MOCK) return void mock().submissions.push(s);
  await redis().rpush(SUBMISSIONS_KEY, JSON.stringify(s));
}

export async function listSubmissions(): Promise<Submission[]> {
  if (MOCK) return mock().submissions;
  const raw = await redis().lrange<Submission | string>(SUBMISSIONS_KEY, 0, -1);
  // @upstash/redis parser JSON automatisk, men tål begge deler
  return raw.map((r) => (typeof r === "string" ? JSON.parse(r) : r));
}

export async function resetSubmissions() {
  if (MOCK) return void (mock().submissions = []);
  await redis().del(SUBMISSIONS_KEY);
}

export function loadQrels(): Qrels {
  const raw = process.env.TEST_QRELS_JSON;
  if (!raw) throw new Error("TEST_QRELS_JSON er ikke satt");
  return JSON.parse(raw);
}
