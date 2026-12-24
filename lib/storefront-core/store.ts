import {
  ObjectId,
  type Db,
  type MongoClient,
  type ClientSession,
  type Binary,
} from "mongodb";
import { createHash, randomBytes } from "node:crypto";
import {
  defaultSettings,
  type ShopProduct,
  type ShopSettings,
  type ShopOrder,
  type OrderStatus,
  type PaymentMethod,
  type CartLine,
  type Customer,
  type AdminOrderSummary,
  type AdminOrderDetail,
} from "./types";
import {
  CommerceError,
  checkoutSchema,
  productUpdateSchema,
  productDeleteSchema,
  settingsSchema,
} from "./validation";
import { onlineFields, onlineStatus, type OnlineFields } from "../product-catalog";
import { quoteCart, transitions } from "./quote";

type ProductDoc = OnlineFields & {
  onlineId?: ObjectId | null;
  code: string;
  name: string;
  sellingPrice: number;
  groupName: string;
  isActive: boolean;
  hasCostWarning?: boolean;
  _id: ObjectId;
  storeId: string;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
};
type SettingsDoc = ShopSettings & { _id: string; updatedAt: Date };
type OrderDoc = Omit<
  ShopOrder,
  "id" | "createdAt" | "updatedAt" | "expiresAt" | "hasReceipt" | "paymentMethod"
> & {
  _id: ObjectId;
  storeId: string;
  ownerHash: string;
  idempotencyKey: string;
  requestHash: string;
  paymentMethod?: PaymentMethod;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  receipt?: { data: Binary | Buffer; mime: string; uploadedAt: Date };
};
type OrderStateDoc = Pick<OrderDoc, "_id" | "status">;
const productDto = (product: ProductDoc): ShopProduct => ({
  ...onlineFields(product),
  id: String(product.onlineId ?? product._id),
  name: product.name,
  category: product.category || product.groupName,
  price: product.sellingPrice,
  status: onlineStatus(product),
  revision: product.revision,
});

function publishedIds(ids: ObjectId[]) {
  return {
    $or: [
      { onlineId: { $in: ids } },
      { onlineId: null, _id: { $in: ids } },
    ],
  };
}

const orderDto = (o: OrderDoc): ShopOrder => ({
  id: String(o._id),
  code: o.code,
  status: o.status,
  paymentMethod: o.paymentMethod || (o.payment?.qrImage || o.events.some((event) => event.status === "awaiting_payment" || event.status === "payment_review") ? "bank_transfer" : "cod"),
  quote: o.quote,
  customer: o.customer,
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt.toISOString(),
  expiresAt: o.expiresAt.toISOString(),
  events: o.events,
  hasReceipt: Boolean(o.receipt),
  payment: o.payment,
});
export const ownerHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export class CommerceStore {
  constructor(
    readonly db: Db,
    readonly client: MongoClient,
    readonly storeId: string,
  ) {}
  get products() {
    return this.db.collection<ProductDoc>("products");
  }
  get orders() {
    return this.db.collection<OrderDoc>("storefront_orders");
  }
  async settings(session?: ClientSession): Promise<ShopSettings> {
    const doc = await this.db
      .collection<SettingsDoc>("storefront_settings")
      .findOne<ShopSettings>(
        { _id: this.storeId },
        { session, projection: { _id: 0, updatedAt: 0 } },
      );
    return doc ?? { ...defaultSettings };
  }
  async catalog(admin = false, session?: ClientSession) {
    const products = await this.products
      .find(
        {
          storeId: this.storeId,
          ...(admin ? {} : { isActive: { $ne: false }, status: { $in: ["available", "sold_out"] } }),
        },
        { session },
      )
      .sort({ sortOrder: 1, createdAt: 1 })
      .limit(500)
      .toArray();
    return {
      products: products.map(productDto),
      settings: await this.settings(session),
    };
  }
  async quote(cart: CartLine[], session?: ClientSession) {
    const products = await this.products
      .find(
        {
          storeId: this.storeId,
          ...publishedIds(cart.map((l) => new ObjectId(l.productId))),
        },
        { session },
      )
      .toArray();
    return quoteCart(
      cart,
      products.map(productDto),
      await this.settings(session),
    );
  }
  async saveProduct(input: unknown, id?: string) {
    const { expectedRevision, ...item } = productUpdateSchema.parse(input);
    const product = { ...onlineFields(item), name: item.name, sellingPrice: item.price };
    const now = new Date();
    if (id) {
      if (!ObjectId.isValid(id))
        throw new CommerceError("Mã sản phẩm không hợp lệ.");
      if (expectedRevision === undefined)
        throw new CommerceError("Tải lại sản phẩm trước khi lưu.", 409);
      const result = await this.products.updateOne(
        {
          ...publishedIds([new ObjectId(id)]),
          storeId: this.storeId,
          revision: expectedRevision,
        },
        { $set: { ...product, updatedAt: now }, $inc: { revision: 1 } },
      );
      if (!result.matchedCount)
        throw new CommerceError(
          "Món vừa được sửa. Giữ bản nháp và tải lại menu trước khi lưu.",
          409,
        );
      return { id };
    }
    if ((await this.products.countDocuments({ storeId: this.storeId })) >= 500)
      throw new CommerceError("Menu tối đa 500 sản phẩm.");
    const _id = new ObjectId();
    const result = await this.products.insertOne({
      ...product,
      _id,
      code: `WEB-${_id}`,
      groupName: item.category,
      isActive: true,
      hasCostWarning: true,
      storeId: this.storeId,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    return { id: String(result.insertedId) };
  }
  async deleteProduct(input: unknown, id: string) {
    const { expectedRevision } = productDeleteSchema.parse(input);
    if (!ObjectId.isValid(id))
      throw new CommerceError("Mã sản phẩm không hợp lệ.");
    // A legacy "remove from menu" request must never delete the recipe.
    const result = await this.products.updateOne({
      ...publishedIds([new ObjectId(id)]),
      storeId: this.storeId,
      revision: expectedRevision,
    }, { $set: { status: "hidden", updatedAt: new Date() }, $inc: { revision: 1 } });
    if (!result.matchedCount)
      throw new CommerceError(
        "Món đã được sửa hoặc đã bị xóa. Tải lại menu trước khi xóa.",
        409,
      );
    return { deleted: true };
  }
  async saveSettings(input: unknown) {
    const settings = settingsSchema.parse(input);
    await this.db
      .collection<SettingsDoc>("storefront_settings")
      .updateOne(
        { _id: this.storeId },
        { $set: { ...settings, updatedAt: new Date() } },
        { upsert: true },
      );
    return settings;
  }
  async transaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    const session = this.client.startSession();
    try {
      const result = await session.withTransaction(() => fn(session), {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
      });
      return result as T;
    } finally {
      await session.endSession();
    }
  }
  async expire() {
    const stale = await this.orders
      .find(
        {
          storeId: this.storeId,
          status: "awaiting_payment",
          expiresAt: { $lte: new Date() },
        },
        { projection: { _id: 1 } },
      )
      .limit(100)
      .toArray();
    for (const item of stale) {
      await this.transaction(async (session) => {
        const o = await this.orders.findOne<OrderStateDoc>(
          {
            _id: item._id,
            storeId: this.storeId,
            status: "awaiting_payment",
            expiresAt: { $lte: new Date() },
          },
          { session, projection: { status: 1 } },
        );
        if (!o) return;
        await this.orders.updateOne(
          { _id: o._id, status: "awaiting_payment" },
          {
            $set: { status: "expired", updatedAt: new Date() },
            $push: {
              events: {
                status: "expired",
                at: new Date().toISOString(),
                note: "Quá 30 phút chưa gửi bill. Đơn đã hết hạn thanh toán.",
              },
            },
          },
          { session },
        );
      });
    }
  }
  async checkout(raw: unknown, owner: string) {
    const input = checkoutSchema.parse(raw);
    const requestHash = createHash("sha256")
      .update(
        JSON.stringify({
          cart: input.cart,
          customer: input.customer,
          paymentMethod: input.paymentMethod,
        }),
      )
      .digest("hex");
    await this.expire();
    return this.transaction(async (session) => {
      const existing = await this.orders.findOne(
        {
          storeId: this.storeId,
          ownerHash: owner,
          idempotencyKey: input.idempotencyKey,
        },
        { session },
      );
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new CommerceError(
            "Mã gửi đơn đã dùng cho nội dung khác. Hãy mở lại thanh toán.",
            409,
          );
        return orderDto(existing);
      }
      const settings = await this.settings(session);
      if (!settings.isOpen)
        throw new CommerceError(
          "Tiệm đang tạm nghỉ. Bạn ghé lại sau nhé.",
          409,
        );
      if (input.paymentMethod === "bank_transfer" && !settings.qrImage)
        throw new CommerceError(
          "Tiệm chưa cập nhật QR thanh toán. Vui lòng quay lại sau hoặc chọn thanh toán khi nhận hàng.",
          409,
          "PAYMENT_NOT_CONFIGURED",
        );
      const quote = await this.quote(input.cart, session);
      if (!quote.valid || quote.digest !== input.digest)
        throw new CommerceError(
          "Giá, topping hoặc trạng thái món vừa thay đổi. Vui lòng kiểm tra lại giỏ hàng.",
          409,
          "CART_CHANGED",
        );
      const now = new Date();
      const isCod = input.paymentMethod === "cod";
      const o: OrderDoc = {
        _id: new ObjectId(),
        storeId: this.storeId,
        code: `SUA${now.toISOString().slice(2, 10).replaceAll("-", "")}${randomBytes(4).toString("hex").toUpperCase()}`,
        ownerHash: owner,
        idempotencyKey: input.idempotencyKey,
        requestHash,
        customer: input.customer as Customer,
        paymentMethod: input.paymentMethod,
        payment: isCod
          ? undefined
          : { qrImage: settings.qrImage, note: settings.paymentNote },
        status: isCod ? "preparing" : "awaiting_payment",
        quote,
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(+now + (isCod ? 24 * 3600_000 : 30 * 60_000)),
        events: [
          {
            status: isCod ? "preparing" : "awaiting_payment",
            at: now.toISOString(),
            note: isCod
              ? "Đã nhận đơn (thanh toán khi nhận hàng). Tiệm đang chuẩn bị món."
              : "Đã nhận đơn. Bạn có 30 phút để chuyển khoản và gửi bill.",
          },
        ],
      };
      await this.orders.insertOne(o, { session });
      return orderDto(o);
    });
  }
  async listOrders(
    owner?: string,
    phone?: string,
    before?: string,
    status?: OrderStatus,
    { includeImages = true }: { includeImages?: boolean } = {},
  ) {
    await this.expire();
    const rows = await this.orders
      .find(
        {
          storeId: this.storeId,
          ...(owner ? { ownerHash: owner } : {}),
          ...(phone ? { "customer.phone": phone } : {}),
          ...(status ? { status } : {}),
          ...(before && ObjectId.isValid(before)
            ? { _id: { $lt: new ObjectId(before) } }
            : {}),
        },
        {
          projection: {
            receipt: 0,
            payment: 0,
            ...(!includeImages ? { "quote.lines.imageUrl": 0 } : {}),
          },
        },
      )
      .sort({ _id: -1 })
      .limit(51)
      .toArray();
    return {
      orders: rows
        .slice(0, 50)
        .map((o) => ({
          ...orderDto(o),
          quote: includeImages
            ? o.quote
            : {
                ...o.quote,
                lines: o.quote.lines.map((line) => ({ ...line, imageUrl: "" })),
              },
          hasReceipt:
            o.status !== "awaiting_payment" &&
            o.events.some((e) => e.status === "payment_review"),
        })),
      nextCursor: rows.length > 50 ? String(rows[49]._id) : null,
    };
  }
  async listAdminOrders(phone?: string, before?: string, status?: OrderStatus) {
    await this.expire();
    const rows = await this.orders
      .find<Pick<OrderDoc, "_id" | "code" | "createdAt" | "status"> & {
        customer: AdminOrderSummary["customer"];
        quote: { total: number };
      }>(
        {
          storeId: this.storeId,
          ...(phone ? { "customer.phone": phone } : {}),
          ...(status ? { status } : {}),
          ...(before && ObjectId.isValid(before) ? { _id: { $lt: new ObjectId(before) } } : {}),
        },
        { projection: { code: 1, createdAt: 1, status: 1, "customer.name": 1, "customer.phone": 1, "quote.total": 1 } },
      )
      .sort({ _id: -1 })
      .limit(51)
      .toArray();
    const orders: AdminOrderSummary[] = rows.slice(0, 50).map((o) => ({
      id: String(o._id),
      code: o.code,
      createdAt: o.createdAt.toISOString(),
      status: o.status,
      customer: o.customer,
      total: o.quote.total,
    }));
    return { orders, nextCursor: rows.length > 50 ? String(rows[49]._id) : null };
  }
  async adminOrder(id: string): Promise<AdminOrderDetail> {
    if (!ObjectId.isValid(id)) throw new CommerceError("Không tìm thấy đơn hàng.", 404);
    await this.expire();
    const o = await this.orders.findOne<Omit<OrderDoc, "quote" | "receipt" | "payment"> & {
      quote: AdminOrderDetail["quote"];
      hasReceipt: boolean;
      hasPaymentQr: boolean;
    }>(
      { _id: new ObjectId(id), storeId: this.storeId },
      { projection: {
        code: 1, status: 1, paymentMethod: 1, customer: 1,
        createdAt: 1, updatedAt: 1, expiresAt: 1, events: 1,
        "quote.subtotal": 1, "quote.deliveryFee": 1, "quote.total": 1,
        "quote.lines.key": 1, "quote.lines.name": 1, "quote.lines.quantity": 1,
        "quote.lines.unitPrice": 1, "quote.lines.total": 1, "quote.lines.toppings.name": 1,
        hasReceipt: { $toBool: { $ifNull: ["$receipt", false] } },
        hasPaymentQr: { $ne: [{ $ifNull: ["$payment.qrImage", ""] }, ""] },
      } },
    );
    if (!o) throw new CommerceError("Không tìm thấy đơn hàng.", 404);
    return {
      id: String(o._id), code: o.code, status: o.status,
      paymentMethod: o.paymentMethod || (o.hasPaymentQr || o.events.some((event) => event.status === "awaiting_payment" || event.status === "payment_review") ? "bank_transfer" : "cod"),
      customer: o.customer, quote: o.quote,
      createdAt: o.createdAt.toISOString(), updatedAt: o.updatedAt.toISOString(), expiresAt: o.expiresAt.toISOString(),
      events: o.events, hasReceipt: o.hasReceipt,
    };
  }
  async deleteOrder(id: string) {
    if (!ObjectId.isValid(id)) throw new CommerceError("Không tìm thấy đơn hàng.", 404);
    return this.transaction(async (session) => {
      const o = await this.orders.findOne<OrderStateDoc>(
        { _id: new ObjectId(id), storeId: this.storeId },
        { session, projection: { status: 1 } },
      );
      if (!o) throw new CommerceError("Không tìm thấy đơn hàng.", 404);
      await this.orders.deleteOne({ _id: o._id, storeId: this.storeId }, { session });
      return { deleted: true };
    });
  }
  async getOrder(id: string, owner?: string) {
    if (!ObjectId.isValid(id))
      throw new CommerceError("Không tìm thấy đơn hàng.", 404);
    const order = await this.orders.findOne({
      _id: new ObjectId(id),
      storeId: this.storeId,
      ...(owner ? { ownerHash: owner } : {}),
    });
    if (!order) throw new CommerceError("Không tìm thấy đơn hàng.", 404);
    return order;
  }
  async order(id: string, owner?: string) {
    await this.expire();
    return orderDto(await this.getOrder(id, owner));
  }
  async uploadReceipt(id: string, owner: string, data: Buffer, mime: string) {
    if (!ObjectId.isValid(id))
      throw new CommerceError("Không tìm thấy đơn hàng.", 404);
    const now = new Date();
    const result = await this.orders.updateOne(
      {
        _id: new ObjectId(id),
        storeId: this.storeId,
        ownerHash: owner,
        status: "awaiting_payment",
        expiresAt: { $gt: now },
      },
      {
        $set: {
          receipt: { data, mime, uploadedAt: now },
          status: "payment_review",
          updatedAt: now,
        },
        $push: {
          events: {
            status: "payment_review",
            at: now.toISOString(),
            note: "Tiệm đã nhận bill, đang kiểm tra chuyển khoản.",
          },
        },
      },
    );
    if (!result.matchedCount)
      throw new CommerceError(
        "Đơn đã hết hạn hoặc đã gửi bill. Vui lòng tải lại đơn.",
        409,
      );
    return { saved: true };
  }
  async changeStatus(id: string, status: OrderStatus, note: string) {
    return this.transaction(async (session) => {
      if (!ObjectId.isValid(id))
        throw new CommerceError("Không tìm thấy đơn.", 404);
      const o = await this.orders.findOne<OrderStateDoc>(
        { _id: new ObjectId(id), storeId: this.storeId },
        { session, projection: { status: 1 } },
      );
      if (!o) throw new CommerceError("Không tìm thấy đơn.", 404);
      if (!transitions[o.status].includes(status))
        throw new CommerceError(
          "Không thể chuyển trạng thái này. Hãy tải lại đơn.",
          409,
        );
      if (status === "cancelled" && !note.trim())
        throw new CommerceError("Nhập lý do hủy để khách biết.");
      const now = new Date();
      await this.orders.updateOne(
        { _id: o._id, status: o.status },
        {
          $set: { status, updatedAt: now },
          $push: { events: { status, at: now.toISOString(), note } },
        },
        { session },
      );
      return { saved: true };
    });
  }
}
