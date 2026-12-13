export { formatPKR } from '@repo/shared/format';

const STATUS_LABELS: Record<string, string> = {
  in_transit: 'In Transit',
  picked_up: 'Picked Up',
  needs_attention: 'Needs Attention',
};

export const STATUS_LABEL = (status: string): string => STATUS_LABELS[status] ?? status;

export const PAYMENT_LABEL = (method: string | null | undefined): string =>
  method === 'jazzcash' ? 'JazzCash' : 'COD';
