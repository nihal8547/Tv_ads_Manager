import type { PayState } from '@/shared/billing';

const WORDS: Record<PayState, [string, string]> = {
  none: ['No price', 'chip off'], free: ['Free', 'chip'], due: ['Payment due', 'chip bad'], soon: ['Ends soon', 'chip soon'], paid: ['Paid', 'chip'],
};
export const PayChip = ({ state }: { state: PayState }) => <span className={WORDS[state][1]}>{WORDS[state][0]}</span>;
