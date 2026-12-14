import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { calculateCapitalRecovery } from "@/lib/calculations/capital-recovery";
import { calculateDivestmentSuggestion } from "@/lib/calculations/divestment-suggestion";
import { calculateBusinessCashBalance } from "@/lib/divestment-claims";
import { canAccessPersonalExpenses } from "@/lib/auth/finance";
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
import { Equipment } from "@/models/Equipment";
import { Expense } from "@/models/Expense";
import { Purchase } from "@/models/Purchase";
import { Sale } from "@/models/Sale";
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

    const [, includePersonal] = await Promise.all([connectMongo(), canAccessPersonalExpenses(request)]);
    const [
      sources,
      revenues,
      sales,
      purchaseFacets,
      expenseFacets,
      equipmentFacets,
      cumulativeSales,
      divestments,
    ] = await Promise.all([
      listFinanceSources(includePersonal),
      Revenue.find({ revenueDate: dateFilter, ...(includePersonal ? {} : { financeScope: "business" }) })
        .select("revenueDate financeSourceId amount -_id").lean(),
      Sale.find({ saleDate: dateFilter })
        .select(
          "saleDate cashReceived bankTransferReceived -_id",
        )
        .lean(),
      Purchase.aggregate<InvestmentFacet>(investmentFacetPipeline(dateFilter)),
      Expense.aggregate<ExpenseFacet>(expenseFacetPipeline(dateFilter, includePersonal)),
      Equipment.aggregate<InvestmentFacet>(investmentFacetPipeline(dateFilter)),
      Sale.aggregate<CumulativeSalesSummary>(cumulativeSalesPipeline),
      Divestment.find({})
        .select("amount claims.sourceId claims.sourceType claims.amount")
        .lean(),
    ]);
    const purchases = purchaseFacets[0]?.period ?? [];
    const expenses = expenseFacets[0]?.period ?? [];
    const equipment = equipmentFacets[0]?.period ?? [];
    const investmentPurchases = purchaseFacets[0]?.investments ?? [];
    const investmentEquipment = equipmentFacets[0]?.investments ?? [];
    const purchaseFinance = purchaseFacets[0]?.summary[0] ?? emptyFinanceSummary;
    const expenseFinance = expenseFacets[0]?.summary[0] ?? emptyFinanceSummary;
    const equipmentFinance = equipmentFacets[0]?.summary[0] ?? emptyFinanceSummary;
    const salesSummary = cumulativeSales[0];

    const report = buildFinanceReport({
      from: fromParam, to: toParam, sources, revenues, sales, purchases, equipment, expenses,
    });
    const investmentTotal = calculateOwnerInvestmentTotal({
      purchases: investmentPurchases.map((purchase) => ({
        id: String(purchase._id),
        amount: Number(purchase.totalAmount ?? 0),
        fundingSource: purchase.fundingSource,
      })),
      equipment: investmentEquipment.map((item) => ({
        id: String(item._id),
        amount: Number(item.totalAmount ?? 0),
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
    const salesDays = sales.filter((sale) => sale.cashReceived + sale.bankTransferReceived > 0).length;
    const cumulativeCashIn = salesSummary?.totalRevenue ?? 0;
    const cumulativeCashOut = equipmentFinance.total + purchaseFinance.total + expenseFinance.total;
    const businessCash = calculateBusinessCashBalance(
      cumulativeCashIn,
      purchaseFinance.salesFundedTotal,
      expenseFinance.salesFundedTotal,
      equipmentFinance.salesFundedTotal,
    );
    const divestmentSuggestion = calculateDivestmentSuggestion({
      cumulativeCashIn,
      cumulativeCashOut,
      withdrawnTotal,
      recordedCashBalance: businessCash.remainingBalance,
      remainingCapital,
      periodRevenue: report.kpis.cashReceived + report.kpis.bankTransferReceived,
      periodOperatingCashOut: report.kpis.milkSalesCashOut,
      periodDays,
      salesDays,
    });
    const response = apiSuccess({
      ...report,
      includePersonal,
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
