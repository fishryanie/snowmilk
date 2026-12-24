import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { calculateCapitalRecovery } from "@/lib/calculations/capital-recovery";
import { calculateDivestmentSuggestion } from "@/lib/calculations/divestment-suggestion";
import { calculateBusinessCashBalance } from "@/lib/divestment-claims";
import { buildFinanceReport } from "@/lib/finance-report";
import { listFinanceSources } from "@/services/finance-source.service";
import { Revenue } from "@/models/Revenue";
import { calculateOwnerInvestmentTotal } from "@/lib/investment-total";
import { connectMongo } from "@/lib/mongodb";
import {
  cumulativeSalesPipeline,
  emptyFinanceSummary,
  expenseFacetPipeline,
  investmentFacetPipeline,
  type CumulativeSalesSummary,
  type ExpenseFacet,
  type InvestmentFacet,
} from "@/lib/dashboard-queries";
import { Divestment } from "@/models/Divestment";
import { Expense } from "@/models/Expense";
import { loadSellerEstimator } from "@/services/best-sellers.service";
import { Purchase } from "@/models/Purchase";
import {
  isVietnamDateKey,
  vietnamDateKey,
  vietnamDayBoundary,
} from "@/lib/vietnam-date";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const toParam = url.searchParams.get("to") ?? vietnamDateKey(new Date());
    const fromParam =
      url.searchParams.get("from") ?? `${toParam.slice(0, 7)}-01`;
    if (!isVietnamDateKey(fromParam) || !isVietnamDateKey(toParam)) {
      return apiError("Khoảng ngày báo cáo không hợp lệ", 422);
    }
    const from = vietnamDayBoundary(fromParam);
    const to = vietnamDayBoundary(toParam, true);
    if (from > to) {
      return apiError("Ngày bắt đầu không thể sau ngày kết thúc", 422);
    }
    const dateFilter = { $gte: from, $lte: to };

    await connectMongo();
    const [
      sources,
      revenues,
      purchaseFacets,
      expenseFacets,
      cumulativeSales,
      divestments,
      estimateSellers,
    ] = await Promise.all([
      listFinanceSources(),
      Revenue.find({ saleDate: dateFilter })
        .select("saleDate financeSourceId cashReceived bankTransferReceived -_id").lean(),
      Purchase.aggregate<InvestmentFacet>(investmentFacetPipeline(dateFilter)),
      Expense.aggregate<ExpenseFacet>(expenseFacetPipeline(dateFilter)),
      Revenue.aggregate<CumulativeSalesSummary>(cumulativeSalesPipeline),
      Divestment.find({})
        .select("amount claims.sourceId claims.sourceType claims.amount")
        .lean(),
      loadSellerEstimator(),
    ]);
    const purchases = purchaseFacets[0]?.period ?? [];
    const expenses = expenseFacets[0]?.period ?? [];
    const investmentPurchases = purchaseFacets[0]?.investments ?? [];
    const investmentEquipment = expenseFacets[0]?.investments ?? [];
    const purchaseFinance = purchaseFacets[0]?.summary[0] ?? emptyFinanceSummary;
    const expenseFinance = expenseFacets[0]?.summary[0] ?? emptyFinanceSummary;
    const salesSummary = cumulativeSales[0];

    const report = buildFinanceReport({
      from: fromParam, to: toParam, sources, revenues, purchases, expenses,
    });
    const investmentTotal = calculateOwnerInvestmentTotal({
      purchases: investmentPurchases.map((purchase) => ({
        id: String(purchase._id),
        amount: Number(purchase.totalAmount ?? 0),
        fundingSource: purchase.fundingSource,
      })),
      equipment: investmentEquipment.map((item) => ({
        id: String(item._id),
        amount: Number(item.amount ?? 0),
        fundingSource: item.fundingSource,
      })),
      claims: divestments.flatMap((divestment) =>
        (divestment.claims ?? []).map((claim: {
          sourceId?: unknown;
          sourceType?: unknown;
          amount?: unknown;
        }) => ({
          sourceId: String(claim.sourceId ?? ""),
          sourceType:
            claim.sourceType === "equipment"
              ? ("equipment" as const)
              : ("purchase" as const),
          amount: Number(claim.amount ?? 0),
        })),
      ),
    });
    const withdrawnTotal = divestments.reduce(
      (sum, divestment) => sum + Number(divestment.amount ?? 0),
      0,
    );
    const capitalRecovery = calculateCapitalRecovery(
      investmentTotal,
      withdrawnTotal,
    );
    const remainingCapital = capitalRecovery.remainingCapital;
    const periodDays = Math.ceil((to.getTime() - from.getTime()) / 86400000);
    // Recovery of shop capital uses only the shop's own sales and running costs.
    const milkSales = report.bySource.find((source) => source.id === "milk-shop");
    const salesDays = milkSales?.daily.filter((day) => day.amount > 0).length ?? 0;
    const cumulativeCashIn = salesSummary?.totalRevenue ?? 0;
    const cumulativeCashOut = purchaseFinance.total + expenseFinance.total;
    const businessCash = calculateBusinessCashBalance(
      cumulativeCashIn,
      purchaseFinance.salesFundedTotal,
      expenseFinance.salesFundedTotal,
    );
    const divestmentSuggestion = calculateDivestmentSuggestion({
      cumulativeCashIn,
      cumulativeCashOut,
      withdrawnTotal,
      recordedCashBalance: businessCash.remainingBalance,
      remainingCapital,
      periodRevenue: milkSales?.amount ?? 0,
      periodOperatingCashOut: report.kpis.milkSalesCashOut,
      periodDays,
      salesDays,
    });
    const response = apiSuccess({
      ...report,
      ...estimateSellers(purchases),
      kpis: {
        ...report.kpis,
        businessCashBalance: businessCash.remainingBalance,
        investmentTotal,
        withdrawnTotal: capitalRecovery.withdrawnTotal,
        remainingCapital,
        capitalRecoveryRate: capitalRecovery.recoveryRate,
        capitalRecoveryBalance: -remainingCapital,
        averageDailyCashOut: report.kpis.cashOut / periodDays,
      },
      divestmentSuggestion,
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return apiError(errorMessage(error), 503);
  }
}
