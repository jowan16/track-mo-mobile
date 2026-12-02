import { doesNotMatch, match } from "node:assert";
import { createEmailContent } from "./email-content.ts";

Deno.test("escapes the category in the budget sentence and normalizes mail text", () => {
  const email = createEmailContent("A&B", "<em>Food</em>\r\nTest", 80, 8, 10, "PHP");
  doesNotMatch(email.html, /<em>Food<\/em>/);
  match(email.html, /Your &lt;em&gt;Food&lt;\/em&gt; Test budget/);
  match(email.html, /Hello A&amp;B/);
  doesNotMatch(email.subject, /[\r\n]/);
  match(email.text, /Category: <em>Food<\/em> Test/);
});
