/** Human approval is decided deterministically by code from the user's own words, never by the model. */
export function classifyReply(message: string): 'yes' | 'confirm' | 'other' {
  const m = message.trim().toLowerCase().replace(/[.!]+$/, '');
  if (m === 'confirm') return 'confirm';
  return /^(yes|yes please|y|haan|ha|yes,? place (the )?order|place (the )?order)$/.test(m)
    ? 'yes'
    : 'other';
}
