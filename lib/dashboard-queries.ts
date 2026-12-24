import type { PipelineStage } from "mongoose";
import type { SellerPurchase } from "./calculations/best-sellers";
import { businessExpenseFilter, expenseLogFilter } from "@/lib/finance";
import { assetFilter } from "@/lib/facility-expense";

type DateRange = { $gte: Date; $lte: Date };

export type FinanceSummary = {
  total: number;
  salesFundedTotal: number;
};

export type InvestmentFacet = {
  period: Array<SellerPurchase & { purchaseDate: Date; totalAmount: number }>;
  investments: Array<{
    _id: unknown;
    totalAmount: number;
    fundingSource?: string | null;
  }>;
  summary: FinanceSummary[];
};

export type ExpenseFacet = {
  investments: Array<{ _id: unknown; amount: number; fundingSource?: string | null }>;
  period: Array<{
    expenseDate: Date;
    asset?: { code?: string };
    paidAt?: Date;
    financeScope?: string;
    financeSourceId?: string;
    sourceType?: string;
    amount: number;
    category?: string;
    paymentStatus?: string | null;
    accountingTreatment?: string;
  }>;
  summary: FinanceSummary[];
};

export type CumulativeSalesSummary = {
  totalRevenue: number;
};

export const emptyFinanceSummary: FinanceSummary = {
  total: 0,
  salesFundedTotal: 0,
};

// Null and absent paymentStatus both mean paid for legacy records.
const paidExpense = {
  $eq: [{ $ifNull: ["$paymentStatus", "paid"] }, "paid"],
};

function financeSummary(amount: string, paid: boolean): PipelineStage.FacetPipelineStage[] {
  const amountExpression = paid
    ? { $cond: [paidExpense, { $ifNull: [amount, 0] }, 0] }
    : { $ifNull: [amount, 0] };
  return [{
    $group: {
      _id: null,
      total: { $sum: amountExpression },
      salesFundedTotal: {
        $sum: {
          $cond: [
            { $eq: ["$fundingSource", "sales_revenue"] },
            amountExpression,
            0,
          ],
        },
      },
    },
  }];
}

// One collection scan replaces separate period, total and funding reads.
export function investmentFacetPipeline(dateRange: DateRange): PipelineStage[] {
  return [{
    $facet: {
      period: [
        { $match: { purchaseDate: dateRange } },
        // Reuse the finance rows. Only send the name for unlinked receipts.
        { $project: {
          _id: 0, purchaseDate: 1, totalAmount: 1, ingredientId: 1, itemCode: 1, costUnit: 1,
          itemName: { $cond: [
            { $in: [{ $ifNull: ["$itemCode", ""] }, ["", "MUA-LE"]] }, "$itemName", "$$REMOVE",
          ] },
          quantity: { $cond: [
            { $gt: ["$convertedQuantity", 0] }, "$convertedQuantity",
            { $multiply: ["$packageCount", { $ifNull: ["$packageQuantity", 1] }] },
          ] },
        } },
      ],
      summary: financeSummary("$totalAmount", false),
      investments: [
        // The capital recovery calculation only needs current owner-funded
        // sources. Claims on other/deleted sources retain their snapshot amount.
        { $match: { fundingSource: { $in: ["owner_capital", null] } } },
        { $project: { _id: 1, totalAmount: 1, fundingSource: 1 } },
      ],
    },
  }];
}

export function expenseFacetPipeline(dateRange: DateRange): PipelineStage[] {
  return [{ $match: expenseLogFilter }, {
    $facet: {
      period: [
        { $match: { $or: [{ expenseDate: dateRange }, { paidAt: dateRange }] } },
        { $project: {
          _id: 0, expenseDate: 1, amount: 1, category: 1, paymentStatus: 1, accountingTreatment: 1,
          paidAt: 1, financeScope: 1, financeSourceId: 1, sourceType: 1, "asset.code": 1,
        } },
      ],
      summary: [{ $match: businessExpenseFilter }, ...financeSummary("$amount", true)],
      investments: [
        { $match: { ...assetFilter, fundingSource: { $in: ["owner_capital", null] } } },
        { $project: { _id: 1, amount: 1, fundingSource: 1 } },
      ],
    },
  }];
}

// Revenue is derived when read, never duplicated in daily closing documents.
export const cumulativeSalesPipeline: PipelineStage[] = [{ $match: { financeSourceId: "milk-shop" } }, {
  $group: {
    _id: null,
    totalRevenue: { $sum: { $add: ["$cashReceived", "$bankTransferReceived"] } },
  },
}];
