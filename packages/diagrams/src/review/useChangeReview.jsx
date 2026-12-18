import { useState } from "react";

/**
 * Reviewing a proposal: the canvas marks its changes in their colours, and
 * what stays the same fades unless the View menu turns fading off. `review`
 * is the proposal's review data, or null outside a proposal.
 */
export function useChangeReview({ review }) {
  const [fade, setFade] = useState(true);
  if (!review) return null;
  return {
    fade,
    /** Whether what stays the same fades, and setting it (the View menu's). */
    setFade,
  };
}
