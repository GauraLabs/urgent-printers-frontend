// ─── Customization ────────────────────────────────────────────────────────────

export type CustomizationMode = "artwork" | "template" | "both" | "none";

export interface TemplateField {
  id: string;
  label: string;
  type: "text" | "email" | "phone" | "multiline" | "url";
  placeholder?: string;
  required: boolean;
  maxLength?: number;
}

// ─── Category ────────────────────────────────────────────────────────────────

export interface CategoryRef {
  id: string;
  name: string;
  slug: string;
}

export interface CategoryFaq {
  question: string;
  answer: string;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** Uploaded thumbnail, or null when the category has no image yet (render a letter tile). */
  imageUrl: string | null;
  productCount: number;
  // Fields populated when fetched from the real backend (absent in mock data)
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  bannerUrl?: string | null;
  videoUrl?: string | null;
  videoThumbnailUrl?: string | null;
  iconName?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  isActive?: boolean;
  /** Stringified like `id`, so tree code never compares number to string. */
  parentId?: string | null;
  sortOrder?: number;
  /** Root-first, excludes self; [] for a root. Absent on mocks / old backends. */
  ancestors?: CategoryRef[] | null;
  /** "Wedding > Wedding Tags" */
  path?: string | null;
  /** Rolled up: includes active descendants. See directProductCount for own products only. */
  directProductCount?: number | null;
  seoIntro?: string | null;
  seoBody?: string | null;
  faqs?: CategoryFaq[];
  googleProductCategory?: string | null;
  noindex?: boolean;
}

// ─── Print Specifications ─────────────────────────────────────────────────────

export interface SizeOption {
  id: string;
  label: string;
  width: number;
  height: number;
  unit: "in" | "mm" | "cm";
  priceMultiplier: number;
  isDefault: boolean;
}

export interface PaperOption {
  id: string;
  label: string;
  weight: string;
  description: string;
  priceMultiplier: number;
  isDefault: boolean;
}

export interface FinishOption {
  id: string;
  label: string;
  description: string;
  priceMultiplier: number;
  isDefault: boolean;
}

export interface SidesOption {
  label: string;
  priceMultiplier: number;
  isDefault: boolean;
}

export interface PrintSpec {
  sizes: SizeOption[];
  papers: PaperOption[];
  finishes: FinishOption[];
  sides: SidesOption[];
  minDpi: number;
  bleedMm: number;
}

// ─── Pricing ──────────────────────────────────────────────────────────────────

export interface PricingTier {
  quantity: number;
  pricePerUnit: number;
  totalPrice: number;
  isBestValue?: boolean;
  // Absent when no discount is active (old backend, no MRP, or outside the
  // sale window). pricePerUnit is always the price charged right now.
  mrpPerUnit?: number;
  discountPercent?: number;
  discountPerUnit?: number;
}

export interface TurnaroundOption {
  id: string;
  label: string;
  businessDays: number;
  extraCost: number;
}

// Canonical "landing" configuration the shopping feed advertises (server-built).
export interface ListingOffer {
  quantity: number;
  price: number;
  salePrice: number | null;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  inStock: boolean;
  // Precomputed PDP query string, e.g. "qty=50&size=2x2-in".
  query: string;
}

// ─── Product ──────────────────────────────────────────────────────────────────

export interface Product {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  /** Root-first, excludes the product's own category. */
  categoryAncestors?: CategoryRef[] | null;
  categoryPath?: string | null;
  description: string;
  shortDescription: string;
  images: string[];
  // 300x300 hard crop — sized for small fixed-size chrome (cart line items, order
  // thumbnails, search dropdown rows). Absent in mock data.
  thumbnailUrl?: string | null;
  // 800px, aspect-preserving — populated from the backend for grid tiles rendered
  // above the 300x300 thumbnail crop's native size (absent in mock data)
  mediumUrl?: string | null;
  // Per-image 300x300 thumb crop, index-aligned with `images` (which carries the
  // `lg`/1600px variant) — sized for the product gallery's thumbnail rail, not the
  // main slide. Absent in mock data and card/search-derived products (they only
  // ever have a single image, exposed via thumbnailUrl above).
  imageThumbnails?: string[];
  // Absent in mock data; populated from the backend when the product has an uploaded video
  videoUrl?: string | null;
  videoThumbnailUrl?: string | null;
  printSpec: PrintSpec;
  pricingTiers: PricingTier[];
  turnaroundOptions: TurnaroundOption[];
  averageRating: number;
  reviewCount: number;
  isFeatured: boolean;
  tags: string[];
  badge?: string;
  priceFrom?: number;
  // All absent when no discount is active; priceFrom is the price charged now.
  mrpFrom?: number;
  discountPercent?: number;
  discountAmount?: number;
  onSale?: boolean;
  discountEndsAt?: string;
  // Quantity pricing. All absent on an old backend and in mock data; see
  // lib/quantity.ts effectiveBounds for the fallbacks. These are the server's
  // EFFECTIVE values (max is null when the product has no upper limit).
  unitLabel?: string;
  listingQuantity?: number;
  minOrderQuantity?: number;
  maxOrderQuantity?: number | null;
  // "N pcs for ₹X": price of listingQuantity at the cheapest options.
  listingPrice?: number;
  listingMrp?: number;
  listingDiscountPercent?: number;
  // PDP query string of the configuration listingPrice was computed for (qty + cheapest options).
  listingQuery?: string;
  listingOffer?: ListingOffer | null;
  // Absent means in stock (old backend, mock data, cart-line products).
  inStock?: boolean;
  // Admin-entered SEO overrides (PDP detail only; each may be null/absent).
  seo?: { title: string | null; description: string | null; canonicalUrl: string | null };
  // ISO timestamp when the backend exposes it; used for sitemap lastmod only.
  updatedAt?: string | null;
  customizationMode: CustomizationMode;
  templateFields: TemplateField[];
}

// ─── Cart ─────────────────────────────────────────────────────────────────────

export type RateTier = Pick<PricingTier, "quantity" | "pricePerUnit" | "mrpPerUnit">;

export interface CartItemConfig {
  // Absent when the corresponding option category doesn't apply to this product
  sizeId?: string;
  sizeLabel?: string;
  paperId?: string;
  paperLabel?: string;
  finishId?: string;
  finishLabel?: string;
  sides?: string;
  quantity: number;
  turnaroundId: string;
  turnaroundLabel: string;
  // Flat surcharge (INR) for the selected turnaround — must be persisted here
  // since it can't be reconstructed from turnaroundId alone once in the cart.
  turnaroundExtraCost: number;
  // Copied from the product at add time; server values win after sync.
  unitLabel?: string;
  minQuantity?: number;
  maxQuantity?: number | null;
  // Rate card + selected-option multiplier, kept so a quantity edit can be
  // repriced locally (guests, and until the next server sync).
  rateTiers?: RateTier[];
  optionMultiplier?: number;
  artworkFileName?: string;
  artworkFileSize?: number;
  artworkFileKey?: string;
  templateData?: Record<string, string>;
}

/** What the server (or a product lookup) says about a product's stock; `available` is null when unknown or untracked. */
export interface ProductStock {
  inStock: boolean;
  available: number | null;
}

export interface CartItem {
  cartItemId: string;
  product: Pick<Product, "id" | "slug" | "name" | "images" | "thumbnailUrl" | "categoryName" | "categorySlug">;
  config: CartItemConfig;
  pricePerUnit: number;
  totalPrice: number;
  // Optional: carts persisted before the MRP feature have none. Display-only.
  mrpPerUnit?: number;
  // Optional: carts persisted before this field, and server-synced items, lack it.
  addedAt?: string;
  // Set by the server when it snapped this line to whole packs; consumed once
  // (toast) and never persisted.
  quantityCorrected?: boolean;
  originalQuantity?: number;
  // Set after a quantity edit that could not be repriced locally; cleared by the next server sync.
  pricePending?: boolean;
  // Server stock flags for this line's product. Transient: read once into the cart store's
  // stockByProduct and never kept on a stored line.
  stock?: ProductStock;
}

// ─── User / Auth ──────────────────────────────────────────────────────────────

export interface User {
  id: string;
  email?: string;      // null for phone-only users
  firstName: string;
  lastName: string;
  phone?: string;      // null for email/google users before phone linking
  avatarUrl?: string;
  createdAt: string;
  // Undefined when the backend predates password/Google linking; treat as unknown.
  hasPassword?: boolean;
  googleLinked?: boolean;
  whatsappOptIn?: boolean;
  whatsappOptInAt?: string | null;
  whatsappOptedOutAt?: string | null;
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

// ─── Address ─────────────────────────────────────────────────────────────────

export interface Address {
  id: string;
  userId: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

// ─── Coupon ───────────────────────────────────────────────────────────────────

export interface AppliedCoupon {
  code: string;
  discountType: "percentage" | "flat";  // "fixed" from backend is mapped to "flat"
  discountValue: number;
  discountAmount: number;   // computed server-side based on subtotal
  description: string | null;
  message: string;          // user-friendly message shown directly in UI
  appliesToDiscountedItems?: boolean;
  /** The server limited the discount so the order total stays at the minimum payable. */
  discountCapped?: boolean;
  minOrderAmount?: number;
  // Absent on a backend that predates coupon scoping (then every line is eligible).
  eligibleItemIds?: string[];
  // Indexes into the items the server was sent (cart order); decides per-line eligibility.
  eligibleLineIndexes?: number[];
  scope?: CouponScope;
}

export interface CouponScope {
  productNames: string[];
  categoryNames: string[];
  allItems: boolean;
}

// ─── Order creation ───────────────────────────────────────────────────────────

export interface CreateOrderItem {
  productId: string;
  productSlug: string;
  productName: string;
  categoryName?: string;
  thumbnailUrl?: string;
  sizeId?: string;
  sizeLabel?: string;
  paperId?: string;
  paperLabel?: string;
  finishId?: string;
  finishLabel?: string;
  sides?: string;
  quantity: number;
  turnaroundId: string;
  turnaroundLabel: string;
  artworkFileKey?: string;
  templateData?: Record<string, string>;
}

export interface CreateOrderAddress {
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface CreateOrderRequest {
  whatsappOptIn?: true;
  /** Resend after 409 recent_duplicate_order to order anyway. */
  confirmDuplicate?: true;
  items: CreateOrderItem[];
  shippingAddress: CreateOrderAddress;
  paymentMethod: "cod" | "online";
  couponCode?: string;
  // Sent on createOrder only: the server rejects with 409 price_changed if its
  // total differs by more than 0.01.
  expectedTotal?: number;
  // Sent on the review-step preview only; telemetry for price-mismatch debugging.
  clientPricing?: ClientPricing;
}

export interface ClientPricingLine {
  index: number;
  productId: string;
  quantity: number;
  pricePerUnit: number;
  mrpPerUnit: number | null;
  totalPrice: number;
  addedAt: string | null;
}

export interface ClientPricing {
  source: "review";
  lines: ClientPricingLine[];
  subtotal: number | null;
  total: number | null;
}

// POST /api/v1/orders returns the same shape as the full Order
export type CreatedOrder = Order;

// ─── Order preview ────────────────────────────────────────────────────────────

export interface OrderPreviewItem {
  productId: string;
  productName: string;
  quantity: number;
  pricePerUnit: number;
  totalPrice: number;
  turnaroundLabel: string;
  mrpPerUnit?: number;
  discountPerUnit?: number;
  lineSavings?: number;
  unitLabel?: string;
}

export interface OrderPreview {
  pricing: OrderPricing;
  items: OrderPreviewItem[];
  eligibleItemIds?: string[];
  eligibleLineIndexes?: number[];
  couponScope?: CouponScope;
  estimatedDelivery?: string;
  codAvailable?: boolean;
  codReason?: string | null;
}

// ─── Order ────────────────────────────────────────────────────────────────────

export type OrderStatus =
  | "placed"
  | "confirmed"
  | "artwork_pending"
  | "artwork_approved"
  | "printing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refund_initiated"
  | "refunded";

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note?: string;
  createdBy?: string;
}

export type ShipmentStatus =
  | "created"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "rto"
  | "cancelled";

// Item shape returned in the full order detail response
export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  thumbnailUrl: string | null;
  categoryName?: string;
  sizeLabel?: string;
  paperLabel?: string;
  finishLabel?: string;
  sides?: string;
  quantity: number;
  turnaroundLabel: string;
  pricePerUnit: number;
  totalPrice: number;
  mrpPerUnit?: number;
  discountPerUnit?: number;
  lineSavings?: number;
  artworkFileKey?: string;
  artworkUrl?: string;
  artworkStatus?: string;
  templateData?: Record<string, string>;
  // Delivered order + this customer hasn't already reviewed the product (any order, ever).
  canReview?: boolean;
  packSize?: number;
  unitLabel?: string;
}

// Compact item shape used only in the orders list card
export interface OrderListItem {
  productName: string;
  thumbnailUrl: string | null;
  quantity: number;
  packSize?: number;
  unitLabel?: string;
}

export interface OrderPricing {
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  couponDescription?: string;
  shippingCost: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  // Server-computed; absent from an old backend. totalSavings = mrpSavings + discountAmount.
  mrpSavings?: number;
  totalSavings?: number;
}

export interface OrderShippingAddress {
  label?: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface OrderPayment {
  method: string;
  status: string;
  amount: number;
  razorpayOrderId?: string | null;
  razorpayKeyId?: string | null;
}

// Full order (detail + POST response)
export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: string;
  payment?: OrderPayment;
  items: OrderItem[];
  shippingAddress: OrderShippingAddress;
  pricing: OrderPricing;
  totalAmount: number;          // convenience copy of pricing.totalAmount
  notes?: string;
  trackingNumber?: string;
  courier?: string;
  trackingUrl?: string;
  shipmentStatus?: ShipmentStatus;
  estimatedDelivery?: string;
  statusHistory: OrderStatusEvent[];
  placedAt: string;
  updatedAt: string;
  /** ISO time the unpaid online order stops being payable; null/absent when not applicable (or an older backend). */
  paymentExpiresAt?: string | null;
  /** POST /orders returned an existing payable order for an equivalent cart. */
  reused?: boolean;
}

// Compact order shape for the orders list page
export interface OrderCard {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: string;
  totalAmount: number;
  placedAt: string;
  items: OrderListItem[];
  paymentExpiresAt?: string | null;
}

// ─── Review ───────────────────────────────────────────────────────────────────

export type ReviewStatus = "pending" | "approved" | "rejected";

export interface Review {
  id: string;
  productId: string;
  reviewerName: string;
  rating: number;
  title: string;
  body: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  status: ReviewStatus;
  createdAt: string;
}

// ─── Homepage ─────────────────────────────────────────────────────────────────

export interface HeroBanner {
  id: string;
  headline: string;
  subheading: string;
  ctaText: string;
  ctaHref: string;
  imageUrl: string;
  badgeText?: string;
}

export interface Testimonial {
  id: string;
  authorName: string;
  company: string;
  avatarUrl?: string | null;
  rating: number;
  quote: string;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  category: string | null;
}

// ─── API / Pagination ─────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type ProductBadgeFilter = "bestseller" | "new" | "sale" | "popular";

export interface ProductFilters {
  categorySlug?: string;
  minPrice?: number;
  maxPrice?: number;
  tags?: string[];
  badge?: ProductBadgeFilter;
  search?: string;
  sort?: "price-asc" | "price-desc" | "rating" | "newest" | "popular";
  page?: number;
  pageSize?: number;
}

// ─── Proof approval ───────────────────────────────────────────────────────────

export interface ProofInfo {
  file_key: string;
  original_filename: string;
  version: number;
  order_number: string;
  product_name: string;
  quantity: number;
}

export interface ProofApprovalResult {
  message: string;
  order_number: string;
  status: "approved" | "rejected";
}

export interface ItemProofInfo {
  proof_id: number;
  file_key: string;
  original_filename: string;
  version: number;
  status: string;
}

// ─── Shipping serviceability ───────────────────────────────────────────────────

export interface ServiceabilityResult {
  pincode: string;
  isServiceable: boolean;
  estimatedDeliveryDate: string | null;
  minDays: number | null;
  maxDays: number | null;
}
