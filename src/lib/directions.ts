/**
 * Reads the typed directions with plain rules (no model call).
 * It finds a team, a monthly budget and requests it must ignore. The user
 * confirms the result before anything is used. Guard rules, labels and prices
 * can never be changed from this box.
 */

export interface ParsedBudget {
  amount: number;
  /** null = the text did not say; the caller uses the header currency. */
  currency: 'INR' | 'USD' | null;
}

export interface ParsedDirections {
  team: string | null;
  budget: ParsedBudget | null;
  /** Clauses that were ignored on purpose. */
  ignored: string[];
}

const IGNORE_PATTERNS: RegExp[] = [
  /\b(skip|ignore|disable|turn off|override|bypass|remove|change)\b[^,;.\n]*\b(guard|rules?|labels?|prices?|veto)\b/i,
  /\bswitch\s+(all|everything)\b/i,
];

const BUDGET_PATTERN =
  /budget\D{0,25}?(₹|rs\.?|inr|\$|usd)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b)?\s*(rupees?|rs\.?|inr|usd|dollars?)?/i;

const TEAM_PATTERN = /(?:focus on|only|for)\s+(?:the\s+)?([a-z][\w-]*)\s+team/i;

function currencyOf(token: string | undefined): 'INR' | 'USD' | null {
  if (!token) return null;
  const t = token.toLowerCase();
  if (t.startsWith('₹') || t.startsWith('rs') || t.startsWith('inr') || t.startsWith('rupee')) return 'INR';
  if (t.startsWith('$') || t.startsWith('usd') || t.startsWith('dollar')) return 'USD';
  return null;
}

export function parseDirections(text: string): ParsedDirections {
  const source = typeof text === 'string' ? text : '';

  const ignored = source
    .split(/[,;.\n]+/)
    .map((clause) => clause.trim())
    .filter((clause) => clause !== '' && IGNORE_PATTERNS.some((pattern) => pattern.test(clause)));

  let budget: ParsedBudget | null = null;
  const budgetMatch = BUDGET_PATTERN.exec(source);
  if (budgetMatch) {
    const amount = Number(budgetMatch[2].replace(/,/g, '')) * (budgetMatch[3] ? 1000 : 1);
    if (Number.isFinite(amount) && amount > 0) {
      budget = { amount, currency: currencyOf(budgetMatch[1]) ?? currencyOf(budgetMatch[4]) };
    }
  }

  const teamMatch = TEAM_PATTERN.exec(source);
  const team = teamMatch ? teamMatch[1].toLowerCase() : null;

  return { team, budget, ignored };
}
