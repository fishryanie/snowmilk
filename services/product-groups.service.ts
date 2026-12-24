import { z } from "zod";
import { connectMongo } from "@/lib/mongodb";
import { productScope } from "@/lib/product-catalog";
import { normalizeProductGroupName, productGroupBusinessLineCode } from "@/lib/product-groups";
import { Product } from "@/models/Product";
import { ProductGroup } from "@/models/ProductGroup";
import { DomainError, duplicateKey } from "./v2/errors";

const name = z.string().trim().min(1).max(80).transform(normalizeProductGroupName);

export const groupChangeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), name }),
  z.strictObject({ action: z.literal("rename"), name, previous: name }),
  z.strictObject({ action: z.literal("delete"), previous: name }),
]);

export async function changeProductGroup(change: z.input<typeof groupChangeSchema>) {
  const input = groupChangeSchema.parse(change);
  const previous = input.action === "create" ? undefined : input.previous;
  const db = await connectMongo();
  try {
    return await db.connection.transaction(async () => {
      // Older products can supply a group name without a ProductGroup document.
      const products = await Product.find(productScope()).select("groupName").lean();
      const members = products.filter(p => normalizeProductGroupName(p.groupName) === previous);
      const current = previous
        ? await ProductGroup.findOne({ name: previous, isActive: true }).lean()
        : null;
      if (previous && !current && !members.length) {
        throw new DomainError("Nhóm đã thay đổi. Hãy tải lại danh sách.", 409);
      }
      if (input.action === "delete") {
        if (members.length) throw new DomainError("Chuyển hết sản phẩm sang nhóm khác trước khi xóa.", 409);
        await ProductGroup.deleteOne({ _id: current!._id });
        return { affected: 0 };
      }

      const code = productGroupBusinessLineCode(input.name);
      const taken = await ProductGroup.exists({ code, ...(current && { _id: { $ne: current._id } }) });
      if (taken ||
          products.some(p => normalizeProductGroupName(p.groupName) !== previous &&
            productGroupBusinessLineCode(p.groupName) === code)) {
        throw new DomainError("Tên nhóm đã tồn tại hoặc trùng mã với nhóm khác.", 409);
      }
      if (current) {
        await ProductGroup.updateOne({ _id: current._id }, { $set: { name: input.name, code } });
      } else {
        await ProductGroup.create({ name: input.name, code, isActive: true });
      }
      if (members.length) {
        await Product.updateMany(
          { ...productScope(), _id: { $in: members.map(p => p._id) } },
          { $set: { groupName: input.name }, $inc: { revision: 1 } },
        );
      }
      return { affected: members.length };
    });
  } catch (error) {
    if (duplicateKey(error)) throw new DomainError("Tên nhóm đã tồn tại.", 409);
    throw error;
  }
}
