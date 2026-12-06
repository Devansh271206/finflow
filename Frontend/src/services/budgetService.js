import { apiGet, apiPost, apiPut, apiDelete } from "../lib/apiClient";

export async function createBudget(budget) {
  try {
    return await apiPost("/budgets", budget);
  } catch (error) {
    return { data: null, error };
  }
}

export async function deleteBudget(id) {
  try {
    return await apiDelete(`/budgets/${id}`);
  } catch (error) {
    return { data: null, error };
  }
}

export async function getBudgets() {
  try {
    const { data: budgetsData, error: budgetsError } = await apiGet("/budgets");

    if (budgetsError) {
      return { data: [], error: budgetsError };
    }

    const budgets = Array.isArray(budgetsData) ? budgetsData : [];

    return {
      data: budgets.map((budget) => ({
        ...budget,
        limit: Number(budget.limit ?? budget.monthly_limit ?? 0),
        spent: Number(budget.spent ?? 0),
        monthly_limit: Number(budget.monthly_limit ?? budget.limit ?? 0),
      })),
      error: null,
    };
  } catch (error) {
    return { data: [], error };
  }
}

export async function updateBudget(id, updates) {
  try {
    const payload = {
      ...(updates.categoryId !== undefined && { categoryId: updates.categoryId }),
      limit: updates.limit ?? updates.monthly_limit,
      ...(updates.month !== undefined && { month: updates.month }),
      ...(updates.year !== undefined && { year: updates.year }),
    };

    return await apiPut(`/budgets/${id}`, payload);
  } catch (error) {
    return { data: null, error };
  }
}