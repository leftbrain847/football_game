/**
 * Help with aiming, read by the client (the rules never look at it). Lessons
 * and levels can turn it up or down like any other layer.
 */
export interface AssistConfig {
  /** Scales how far a touch release reaches to snap onto a catch dot (0 = no snap, 1 = the client's default reach). */
  snap: number;
  /** Scales the catch dots' brightness (0 = hidden, 1 = as the theme draws them). */
  dots: number;
}

export const DEFAULT_ASSIST: AssistConfig = { snap: 1, dots: 1 };
