function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP",
    }).format(amount);
  }
}

export function createEmailContent(
  name: string,
  categoryName: string,
  threshold: number,
  spent: number,
  budget: number,
  currency: string,
) {
  const isLimitReached = threshold === 100;
  // Category names and profile names are user-controlled data. Normalize
  // control characters before placing names in mail headers or plain text.
  const safeName = name.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120) || "there";
  const safeCategoryName = categoryName.replace(/[\r\n\t]+/g, " ").trim().slice(0, 100) || "Other";

  const subject = isLimitReached
    ? `Budget Limit Reached - ${safeCategoryName}`
    : `Budget Warning - ${safeCategoryName} is at 80%`;

  const percentage = Math.round((spent / budget) * 1000) / 10;
  const remaining = budget - spent;

  const formattedSpent = formatMoney(spent, currency);
  const formattedBudget = formatMoney(budget, currency);
  const formattedRemaining = formatMoney(Math.abs(remaining), currency);

  const heading = isLimitReached
    ? "Budget Limit Reached!"
    : "Budget Warning!";

  const message = isLimitReached
    ? remaining < 0
      ? `You have exceeded your ${safeCategoryName} budget by ${formattedRemaining}.`
      : `You have reached your ${safeCategoryName} budget limit.`
    : `Your ${safeCategoryName} budget has reached 80% or more of its allocated limit.`;

  const remainingLabel = remaining < 0
    ? `Exceeded by ${formattedRemaining}`
    : formattedRemaining;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtml(subject)}</title>
      </head>

      <body style="
        margin: 0;
        padding: 24px;
        background-color: #f4f4f5;
        font-family: Arial, sans-serif;
      ">
        <div style="
          max-width: 560px;
          margin: auto;
          padding: 28px;
          background-color: #ffffff;
          border-radius: 12px;
        ">
          <h2 style="color: #18181b;">
            ${heading}
          </h2>

          <p style="color: #52525b;">
            Hello ${escapeHtml(safeName)},
          </p>

          <p style="color: #52525b;">
            ${escapeHtml(message)}
          </p>

          <div style="
            margin: 24px 0;
            padding: 20px;
            background-color: #f4f4f5;
            border-radius: 8px;
          ">
            <p>
              <strong>Category:</strong>
              ${escapeHtml(safeCategoryName)}
            </p>

            <p>
              <strong>Amount Spent:</strong>
              ${formattedSpent}
            </p>

            <p>
              <strong>Monthly Budget:</strong>
              ${formattedBudget}
            </p>

            <p>
              <strong>Remaining Balance:</strong>
              ${remainingLabel}
            </p>

            <p>
              <strong>Budget Used:</strong>
              ${percentage}%
            </p>
          </div>

          <p style="color: #52525b;">
            ${
              isLimitReached
                ? "Consider reviewing your expenses and adjusting your spending."
                : "Keep track of your expenses to avoid exceeding your monthly budget."
            }
          </p>

          <p style="
            margin-top: 30px;
            color: #71717a;
            font-size: 13px;
          ">
            Track Mo, Pake Ko!
          </p>
        </div>
      </body>
    </html>
  `;

  const text = [
    heading,
    "",
    `Hello ${safeName},`,
    "",
    message,
    "",
    `Category: ${safeCategoryName}`,
    `Amount Spent: ${formattedSpent}`,
    `Allocated Budget: ${formattedBudget}`,
    `Remaining Balance: ${remainingLabel}`,
    `Budget Used: ${percentage}%`,
    "",
    isLimitReached
      ? "Consider reviewing your expenses and adjusting your spending."
      : "Keep track of your expenses to avoid exceeding your monthly budget.",
    "",
    "Track Mo, Pake Ko!",
  ].join("\n");

  return {
    subject,
    html,
    text,
  };
}
