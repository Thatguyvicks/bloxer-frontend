import crypto from 'node:crypto';
import { getEnv, paystackConfigured } from '../config/env.js';
import { ApiError } from '../utils/http.js';

const BASE = 'https://api.paystack.co';

async function paystackRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!paystackConfigured()) {
    throw ApiError.unavailable(
      'Payments are not configured. Set PAYSTACK_SECRET_KEY on the backend to enable wallet top-ups and payouts.',
    );
  }
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${getEnv().PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || !json.status) {
    throw new ApiError(502, json.message || `Paystack request failed (${res.status})`, 'payment_provider_error');
  }
  return json.data as T;
}

export interface PaystackInitData {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export async function initializeTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}): Promise<PaystackInitData> {
  return paystackRequest<PaystackInitData>('/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      reference: input.reference,
      callback_url: input.callbackUrl,
      currency: 'NGN',
      metadata: input.metadata,
    }),
  });
}

export interface PaystackVerifyData {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string;
  channel?: string;
  customer?: { email?: string };
  authorization?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export async function verifyTransaction(reference: string): Promise<PaystackVerifyData> {
  return paystackRequest<PaystackVerifyData>(`/transaction/verify/${encodeURIComponent(reference)}`, {
    method: 'GET',
  });
}

export function verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!signature) return false;
  const secret = getEnv().PAYSTACK_WEBHOOK_SECRET || getEnv().PAYSTACK_SECRET_KEY;
  if (!secret) return false;
  const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

export interface PaystackRecipient {
  recipient_code: string;
  name?: string;
}

export async function createTransferRecipient(input: {
  name: string;
  accountNumber: string;
  bankCode: string;
}): Promise<PaystackRecipient> {
  return paystackRequest<PaystackRecipient>('/transferrecipient', {
    method: 'POST',
    body: JSON.stringify({
      type: 'nuban',
      name: input.name,
      account_number: input.accountNumber,
      bank_code: input.bankCode,
      currency: 'NGN',
    }),
  });
}

export async function listBanks(): Promise<Array<{ name: string; code: string }>> {
  return paystackRequest<Array<{ name: string; code: string }>>('/bank?currency=NGN&perPage=200', {
    method: 'GET',
  });
}

export async function initiateTransfer(input: {
  amountNgn: number;
  recipientCode: string;
  reference: string;
  reason: string;
}): Promise<{ transfer_code: string; status: string }> {
  return paystackRequest<{ transfer_code: string; status: string }>('/transfer', {
    method: 'POST',
    body: JSON.stringify({
      source: 'balance',
      amount: Math.round(input.amountNgn * 100),
      recipient: input.recipientCode,
      reference: input.reference,
      reason: input.reason,
    }),
  });
}
