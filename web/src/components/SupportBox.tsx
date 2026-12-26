// A box to ask about an order. The API answers, with AI or a template.
// Used by the customer screen.
"use client";

import { useState, type FormEvent } from "react";
import { apiRequest } from "../lib/api";
import { useAction } from "../lib/use-action";

export default function SupportBox({ orderId, token }: { orderId: string; token: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const { error, run } = useAction();

  async function ask(event: FormEvent): Promise<void> {
    // Stops the browser from reloading the page when the form is sent.
    event.preventDefault();
    await run(async () => {
      const reply = await apiRequest<{ answer: string }>("/api/support/ask", token, {
        body: { question, order_id: orderId },
      });
      setAnswer(reply.answer);
    });
  }

  return (
    <form onSubmit={ask} className="support">
      <h3>Need help?</h3>
      <input
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        aria-label="Your question"
        placeholder="Where is my food?"
        maxLength={500}
        required
      />
      <button type="submit">Ask</button>
      {answer && <p>{answer}</p>}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
