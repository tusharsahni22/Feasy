import { paymentTagLabel, paymentTagColor } from '../../lib/constants.js';

/** Small coloured pill naming what kind of fee a payment was.
 *  Untagged (pre-tag) payments say so honestly instead of guessing. */
export default function PaymentTagPill({ payment, style }) {
  const color = paymentTagColor(payment);
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 5,
        padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 700,
        lineHeight: 1.35, whiteSpace: 'nowrap', maxWidth: '100%',
        color, background: `${color}22`, border: `1px solid ${color}55`,
        ...style,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, flex: 'none' }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{paymentTagLabel(payment)}</span>
    </span>
  );
}
