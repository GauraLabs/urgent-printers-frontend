import type {
  Order, OrderCard, OrderItem, OrderListItem,
  OrderPricing, OrderShippingAddress, OrderStatusEvent,
  OrderStatus, ShipmentStatus, CreateOrderRequest, CreatedOrder,
  OrderPreview, OrderPreviewItem,
  ProofInfo, ProofApprovalResult, ItemProofInfo,
} from "@/types";
import { apiFetch, apiFetchPage, API_URL, ApiError, ResponseHandlingError } from "./client";
import { logApiError } from "./logApiError";
import { normalizeUnitLabel } from "@/lib/quantity";

// ─── Backend shapes (camelCase from server, totalAmount as string) ────────────

interface BackendOrderListItem {
  productName: string;
  thumbnailUrl: string | null;
  quantity: number;
  // Pack snapshot; absent on a backend that predates pack selling.
  packSize?: number | null;
  unitLabel?: string | null;
}

interface BackendOrderCard {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  totalAmount: string | number;
  placedAt: string;
  items: BackendOrderListItem[];
  paymentExpiresAt?: string | null;
}

interface BackendOrderItem {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  thumbnailUrl: string | null;
  categoryName?: string;
  // Null means the product has no options in that category — not an error.
  sizeLabel: string | null;
  paperLabel: string | null;
  finishLabel: string | null;
  sides: string | null;
  quantity: number;
  turnaroundLabel: string;
  pricePerUnit: string | number;
  totalPrice: string | number;
  mrpPerUnit?: string | number | null;
  discountPerUnit?: string | number | null;
  lineSavings?: string | number | null;
  artworkFileKey?: string;
  artworkUrl?: string;
  artworkStatus?: string;
  templateData?: Record<string, string>;
  canReview?: boolean;
  packSize?: number | null;
  unitLabel?: string | null;
}

interface BackendPricing {
  subtotal: string | number;
  discountAmount: string | number;
  couponCode?: string;
  couponDescription?: string;
  shippingCost: string | number;
  gstRate: string | number;
  gstAmount: string | number;
  totalAmount: string | number;
  mrpSavings?: string | number | null;
  totalSavings?: string | number | null;
  eligibleItemIds?: (string | number)[] | null;
  eligibleLineIndexes?: number[] | null;
  couponScope?: { productNames?: string[]; categoryNames?: string[]; allItems?: boolean } | null;
}

interface BackendPreviewItem {
  productId: string;
  productName: string;
  quantity: number;
  pricePerUnit: string | number;
  totalPrice: string | number;
  turnaroundLabel: string;
  mrpPerUnit?: string | number | null;
  discountPerUnit?: string | number | null;
  lineSavings?: string | number | null;
  unitLabel?: string | null;
}

export interface BackendPreview {
  pricing: BackendPricing;
  items: BackendPreviewItem[];
  estimatedDelivery?: string;
  codAvailable?: boolean;
  codReason?: string | null;
}

export interface BackendOrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod?: string;   // absent on detail/create — read from payment.method instead
  paymentStatus?: string;   // absent on detail/create — read from payment.status instead
  payment?: {
    method: string;
    status: string;
    amount: string | number;
    razorpayOrderId?: string | null;
    razorpayKeyId?: string | null;
  };
  items: BackendOrderItem[];
  shippingAddress: OrderShippingAddress;
  pricing: BackendPricing;
  totalAmount: string | number;
  notes?: string;
  trackingNumber?: string | null;
  courier?: string | null;
  trackingUrl?: string | null;
  shipmentStatus?: string | null;
  estimatedDelivery?: string;
  statusHistory: { status: string; note?: string; createdBy?: string; timestamp: string }[];
  placedAt: string;
  updatedAt: string;
  paymentExpiresAt?: string | null;
  reused?: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const n = (v: string | number | undefined): number =>
  v === undefined || v === null ? 0 : parseFloat(String(v));

// Optional money field: absent/null from an older backend stays undefined
// instead of collapsing to 0, so "no discount data" is distinguishable.
const nOpt = (v: string | number | null | undefined): number | undefined =>
  v === undefined || v === null ? undefined : parseFloat(String(v));

// Display-only snapshot. packSize is kept only so historical pack lines still
// read "3 packs (150 pcs)"; new lines are always pack_size 1.
function quantitySnapshot(i: { packSize?: number | null; unitLabel?: string | null }): { packSize?: number; unitLabel: string } {
  const unitLabel = normalizeUnitLabel(i.unitLabel);
  return typeof i.packSize === "number" && i.packSize > 1 ? { packSize: i.packSize, unitLabel } : { unitLabel };
}

export const QUANTITY_BELOW_MINIMUM_CODE = "quantity_below_minimum";
export const QUANTITY_ABOVE_MAXIMUM_CODE = "quantity_above_maximum";

export function isQuantityLimitError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 422 &&
    (err.code === QUANTITY_BELOW_MINIMUM_CODE || err.code === QUANTITY_ABOVE_MAXIMUM_CODE)
  );
}

export const PRICE_CHANGED_CODE = "price_changed";

export function isCodUnavailableError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 422 &&
    (err.code === "cod_unavailable" || err.code === "cod_amount_out_of_range")
  );
}

export function isPriceChangedError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && err.code === PRICE_CHANGED_CODE;
}

function mapPricing(p: BackendPricing): OrderPricing {
  return {
    subtotal:          n(p.subtotal),
    discountAmount:    n(p.discountAmount),
    couponCode:        p.couponCode,
    couponDescription: p.couponDescription,
    shippingCost:      n(p.shippingCost),
    gstRate:           n(p.gstRate),
    gstAmount:         n(p.gstAmount),
    totalAmount:       n(p.totalAmount),
    mrpSavings:        nOpt(p.mrpSavings),
    totalSavings:      nOpt(p.totalSavings),
  };
}

// ─── Mappers ──────────────────────────────────────────────────────────────────

function mapOrderCard(b: BackendOrderCard): OrderCard {
  return {
    id: b.id,
    orderNumber: b.orderNumber,
    status: b.status as OrderStatus,
    paymentMethod: b.paymentMethod,
    paymentStatus: b.paymentStatus,
    totalAmount: n(b.totalAmount),
    placedAt: b.placedAt,
    ...(b.paymentExpiresAt !== undefined && { paymentExpiresAt: b.paymentExpiresAt }),
    items: b.items.map((i): OrderListItem => ({
      productName: i.productName,
      thumbnailUrl: i.thumbnailUrl,
      quantity: i.quantity,
      ...quantitySnapshot(i),
    })),
  };
}

export function mapOrderDetail(b: BackendOrderDetail): Order {
  const pricing = mapPricing(b.pricing);


  const items: OrderItem[] = b.items.map((i) => ({
    id:             i.id,
    productId:      i.productId,
    productName:    i.productName,
    productSlug:    i.productSlug,
    thumbnailUrl:   i.thumbnailUrl,
    categoryName:   i.categoryName,
    sizeLabel:      i.sizeLabel ?? undefined,
    paperLabel:     i.paperLabel ?? undefined,
    finishLabel:    i.finishLabel ?? undefined,
    sides:          i.sides ?? undefined,
    quantity:       i.quantity,
    turnaroundLabel: i.turnaroundLabel,
    pricePerUnit:   n(i.pricePerUnit),
    totalPrice:     n(i.totalPrice),
    mrpPerUnit:      nOpt(i.mrpPerUnit),
    discountPerUnit: nOpt(i.discountPerUnit),
    lineSavings:     nOpt(i.lineSavings),
    artworkFileKey: i.artworkFileKey,
    artworkUrl:     i.artworkUrl,
    artworkStatus:  i.artworkStatus,
    templateData:   i.templateData,
    canReview:      i.canReview ?? false,
    ...quantitySnapshot(i),
  }));

  const statusHistory: OrderStatusEvent[] = b.statusHistory.map((s) => ({
    status:    s.status as OrderStatus,
    timestamp: s.timestamp,
    note:      s.note,
    createdBy: s.createdBy,
  }));

  const payment: import("@/types").OrderPayment | undefined = b.payment
    ? {
        method:          b.payment.method,
        status:          b.payment.status,
        amount:          n(b.payment.amount),
        razorpayOrderId: b.payment.razorpayOrderId ?? null,
        razorpayKeyId:   b.payment.razorpayKeyId   ?? null,
      }
    : undefined;

  return {
    id:            b.id,
    orderNumber:   b.orderNumber,
    status:        b.status as OrderStatus,
    paymentMethod: b.payment?.method ?? b.paymentMethod ?? "cod",
    paymentStatus: b.payment?.status ?? b.paymentStatus ?? "pending",
    payment,
    items,
    shippingAddress: b.shippingAddress,
    pricing,
    totalAmount:   n(b.totalAmount),
    notes:         b.notes,
    trackingNumber: b.trackingNumber ?? undefined,
    courier:        b.courier ?? undefined,
    trackingUrl:    b.trackingUrl ?? undefined,
    shipmentStatus: (b.shipmentStatus as ShipmentStatus | null | undefined) ?? undefined,
    estimatedDelivery: b.estimatedDelivery,
    statusHistory,
    placedAt:  b.placedAt,
    updatedAt: b.updatedAt,
    ...(b.paymentExpiresAt !== undefined && { paymentExpiresAt: b.paymentExpiresAt }),
    ...(b.reused && { reused: true }),
  };
}

// ─── API functions ────────────────────────────────────────────────────────────

export async function getOrders(
  _userId: string,
  token: string,
  page = 1
): Promise<{ orders: OrderCard[]; total: number }> {
  // REAL API: GET /api/v1/orders
  try {
    const res = await apiFetchPage<BackendOrderCard>(`/orders?page=${page}&page_size=20`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { orders: res.data.map(mapOrderCard), total: res.meta.total };
  } catch (err) {
    logApiError(`getOrders(page=${page})`, err);
    return { orders: [], total: 0 };
  }
}

export async function getOrderById(orderId: string, token: string): Promise<Order | null> {
  // REAL API: GET /api/v1/orders/{id}
  try {
    const data = await apiFetch<BackendOrderDetail>(`/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return mapOrderDetail(data);
  } catch (err) {
    logApiError(`getOrderById(${orderId})`, err);
    return null;
  }
}

/** One status read for payment checking: "gone" is a definite 404 (nothing to wait for), null is any other failure (try again later). */
export async function getOrderOrGone(orderId: string, token: string): Promise<Order | "gone" | null> {
  try {
    const data = await apiFetch<BackendOrderDetail>(`/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return mapOrderDetail(data);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return "gone";
    logApiError(`getOrderOrGone(${orderId})`, err);
    return null;
  }
}

export async function cancelOrder(orderId: string, token: string): Promise<{ paymentStatus?: string }> {
  // REAL API: POST /api/v1/orders/{id}/cancel
  const data = await apiFetch<{ paymentStatus?: string } | null>(`/orders/${orderId}/cancel`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ reason: "Cancelled by customer" }),
  });
  return { paymentStatus: data?.paymentStatus };
}

export function mapPreview(raw: BackendPreview): OrderPreview {
  const items: OrderPreviewItem[] = raw.items.map((i) => ({
    productId:       i.productId,
    productName:     i.productName,
    quantity:        i.quantity,
    pricePerUnit:    n(i.pricePerUnit),
    totalPrice:      n(i.totalPrice),
    turnaroundLabel: i.turnaroundLabel,
    mrpPerUnit:      nOpt(i.mrpPerUnit),
    discountPerUnit: nOpt(i.discountPerUnit),
    lineSavings:     nOpt(i.lineSavings),
    unitLabel:       normalizeUnitLabel(i.unitLabel),
  }));
  return {
    pricing: mapPricing(raw.pricing),
    items,
    estimatedDelivery: raw.estimatedDelivery,
    ...(typeof raw.codAvailable === "boolean" && { codAvailable: raw.codAvailable, codReason: raw.codReason ?? null }),
    ...(raw.pricing.eligibleItemIds && { eligibleItemIds: raw.pricing.eligibleItemIds.map(String) }),
    ...(raw.pricing.eligibleLineIndexes && { eligibleLineIndexes: raw.pricing.eligibleLineIndexes }),
    ...(raw.pricing.couponScope && {
      couponScope: {
        productNames: raw.pricing.couponScope.productNames ?? [],
        categoryNames: raw.pricing.couponScope.categoryNames ?? [],
        allItems: raw.pricing.couponScope.allItems ?? true,
      },
    }),
  };
}

export async function previewOrder(
  data: CreateOrderRequest,
  token: string
): Promise<OrderPreview> {
  // REAL API: POST /api/v1/orders/preview
  // Identical computation to createOrder — validates coupon, computes all prices — but no DB write.
  const raw = await apiFetch<BackendPreview>(`/orders/preview`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      ...buildOrderBody(data),
      ...(data.clientPricing && { client_pricing: data.clientPricing }),
    }),
  });

  return mapPreview(raw);
}

// ─── Shared request body builder ──────────────────────────────────────────────

export function buildOrderBody(data: CreateOrderRequest) {
  return {
    items: data.items.map((item) => ({
      product_id:       item.productId,
      product_slug:     item.productSlug,
      product_name:     item.productName,
      size_id:          item.sizeId,
      size_label:       item.sizeLabel,
      paper_id:         item.paperId,
      paper_label:      item.paperLabel,
      finish_id:        item.finishId,
      finish_label:     item.finishLabel,
      sides:            item.sides,
      quantity:         item.quantity,
      turnaround_id:    item.turnaroundId,
      turnaround_label: item.turnaroundLabel,
      artwork_file_key: item.artworkFileKey ?? null,
      template_data:    item.templateData ?? null,
    })),
    shipping_address: {
      label:       data.shippingAddress.label,
      full_name:   data.shippingAddress.fullName,
      phone:       data.shippingAddress.phone,
      line1:       data.shippingAddress.line1,
      line2:       data.shippingAddress.line2 ?? null,
      city:        data.shippingAddress.city,
      state:       data.shippingAddress.state,
      postal_code: data.shippingAddress.postalCode,
      country:     data.shippingAddress.country,
    },
    payment_method: data.paymentMethod,
    ...(data.whatsappOptIn && { whatsapp_opt_in: true }),
    ...(data.confirmDuplicate && { confirm_duplicate: true }),
    coupon_code:    data.couponCode ?? null,
    ...(data.expectedTotal !== undefined && { expected_total: data.expectedTotal }),
  };
}

export async function createOrder(
  data: CreateOrderRequest,
  token: string,
  options?: { idempotencyKey?: string }
): Promise<CreatedOrder> {
  // REAL API: POST /api/v1/orders
  // Backend recomputes all prices — never trusts client prices. A 409 with
  // code price_changed (see isPriceChangedError) means data.expectedTotal no
  // longer matches; no order or payment session was created.
  // Idempotency-Key: replaying the same key + body returns the same order
  // (409 idempotency_key_reused if the body differs).
  const raw = await apiFetch<BackendOrderDetail>(`/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options?.idempotencyKey && { "Idempotency-Key": options.idempotencyKey }),
    },
    body: JSON.stringify(buildOrderBody(data)),
  });
  try {
    return mapOrderDetail(raw);
  } catch (err) {
    throw new ResponseHandlingError(undefined, err);
  }
}

export async function verifyPayment(
  orderId: string,
  payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  },
  token: string
): Promise<void> {
  // REAL API: POST /api/v1/orders/{id}/payment/verify
  // Backend verifies HMAC-SHA256 signature; on success marks order as "confirmed" + "paid"
  await apiFetch(`/orders/${orderId}/payment/verify`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function downloadReceipt(orderId: string, token: string): Promise<void> {
  // REAL API: GET /api/v1/orders/{id}/receipt → PDF attachment
  const res = await fetch(`${API_URL}/orders/${orderId}/receipt`, {
    credentials: "include",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    let detail = "";
    try {
      const errJson = await res.json() as { message?: string; detail?: string };
      detail = errJson.message ?? errJson.detail ?? "";
    } catch { /* non-JSON */ }
    throw new Error(detail || `Could not download receipt (${res.status})`);
  }

  const blob = await res.blob();
  const url  = URL.createObjectURL(blob);

  // Derive filename from Content-Disposition if present
  const cd       = res.headers.get("Content-Disposition") ?? "";
  const match    = cd.match(/filename="?([^";\n]+)"?/i);
  const filename = match?.[1] ?? `receipt-${orderId}.pdf`;

  const a = document.createElement("a");
  a.href     = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Legacy stub — not wired
export async function getOrderByNumber(_orderNumber: string): Promise<Order | null> {
  return null;
}

// ─── Proof approval (public — no auth) ────────────────────────────────────────

export async function getProofInfo(token: string): Promise<ProofInfo> {
  // REAL API: GET /proofs/{token} — peek, does not consume token
  return apiFetch<ProofInfo>(`/proofs/${token}`);
}

export async function submitProofDecision(
  token: string,
  decision: "approved" | "rejected",
  rejectionReason?: string
): Promise<ProofApprovalResult> {
  // REAL API: POST /proofs/{token}
  return apiFetch<ProofApprovalResult>(`/proofs/${token}`, {
    method: "POST",
    body: JSON.stringify({
      decision,
      rejection_reason: rejectionReason ?? null,
    }),
  });
}

// ─── Inline proof approval (authenticated — order detail page) ────────────────

export async function getOrderItemProof(
  orderId: string,
  itemId: string,
  token: string
): Promise<ItemProofInfo | null> {
  // REAL API: GET /api/v1/orders/{order_id}/items/{item_id}/current-proof
  try {
    return await apiFetch<ItemProofInfo>(`/orders/${orderId}/items/${itemId}/current-proof`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (err) {
    // 404 = proof not sent yet; any other error = don't surface to customer
    logApiError(`getOrderItemProof(order=${orderId}, item=${itemId})`, err);
    return null;
  }
}

export async function submitOrderItemProofDecision(
  orderId: string,
  itemId: string,
  decision: "approved" | "rejected",
  rejectionReason: string | undefined,
  token: string
): Promise<void> {
  // REAL API: POST /api/v1/orders/{order_id}/items/{item_id}/current-proof/decision
  // 409 = proof not in approvable state — let caller handle
  await apiFetch<{ message: string }>(`/orders/${orderId}/items/${itemId}/current-proof/decision`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      decision,
      rejection_reason: rejectionReason ?? null,
    }),
  });
}

export interface PreviousPaymentInfo {
  /** completed: paid already. pending: the bank is still processing. unknown (503): the server could not tell. */
  kind: "completed" | "pending" | "unknown";
  orderId: string;
  orderNumber: string;
}

function readField(source: unknown, ...names: string[]): string | undefined {
  if (source === null || typeof source !== "object") return undefined;
  for (const name of names) {
    const v = (source as Record<string, unknown>)[name];
    if (typeof v === "string" || typeof v === "number") return String(v);
  }
  return undefined;
}

function readOrderRef(err: ApiError): { orderId?: string; orderNumber?: string } {
  const body = err.body as Record<string, unknown> | undefined;
  const sources = [body, body?.extra, body?.detail, body?.data];
  return {
    orderId: sources.map((s) => readField(s, "order_id", "orderId")).find(Boolean),
    orderNumber: sources.map((s) => readField(s, "order_number", "orderNumber")).find(Boolean),
  };
}

const PREVIOUS_KINDS: Record<string, PreviousPaymentInfo["kind"]> = {
  previous_payment_completed: "completed",
  previous_payment_pending: "pending",
  previous_payment_unknown: "unknown",
};

/** 409 previous_payment_completed / previous_payment_pending and 503 previous_payment_unknown; the order id may sit at the top level or inside extra/detail/data. */
export function getPreviousPaymentInfo(err: unknown): PreviousPaymentInfo | null {
  if (!(err instanceof ApiError) || !err.code || !(err.code in PREVIOUS_KINDS)) return null;
  const { orderId, orderNumber } = readOrderRef(err);
  if (!orderId) return null;
  return { kind: PREVIOUS_KINDS[err.code], orderId, orderNumber: orderNumber ?? orderId };
}

export interface RecentDuplicateInfo {
  orderId: string;
  orderNumber: string;
}

/** 409 recent_duplicate_order: an equivalent order was paid in the last 15 minutes. */
export function getRecentDuplicateInfo(err: unknown): RecentDuplicateInfo | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "recent_duplicate_order") return null;
  const { orderId, orderNumber } = readOrderRef(err);
  return orderId ? { orderId, orderNumber: orderNumber ?? orderId } : null;
}
