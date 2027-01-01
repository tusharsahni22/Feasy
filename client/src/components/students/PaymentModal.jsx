import { useMemo, useState, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { IndianRupee } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import { PaymentsAPI, DiscountsAPI } from '../../api/endpoints.js';
import { PAYMENT_METHODS, PAYMENT_TAGS, PLAN_OPTIONS, PLAN_MONTHS } from '../../lib/constants.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { toDateInput, formatDate, istMonthKey, istToday, feeMonthOptions } from '../../lib/format.js';

/* UTC month-add so the renewal preview matches the IST date on any device. */
function addMonths(date, n, anchorDay) {
  const d = new Date(date);
  const targetDay = anchorDay ?? d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const maxDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(targetDay, maxDay));
  return d;
}

const currentMonthKey = istMonthKey;

export default function PaymentModal({ student, onClose, onSaved }) {
  const { money, labels } = useSettings();
  /* Arrears (last month's fee paid this month): default fee month =
     month owed, Late fee, No extend — extending would make the next
     cycle due immediately. */
  const arrears = (student?.amountDue || 0) > 0;
  const [originalAmount, setOriginalAmount] = useState(student?.amountDue || student?.monthlyFee || 0);
  const [amount, setAmount] = useState(student?.amountDue || student?.monthlyFee || 0);
  const [discountCode, setDiscountCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [validatingDiscount, setValidatingDiscount] = useState(false);
  const [method, setMethod] = useState('cash');
  const [forMonth, setForMonth] = useState(arrears && student?.duesForMonth ? student.duesForMonth : currentMonthKey());
  const [tag, setTag] = useState(arrears ? 'late_fee' : 'on_time');
  const [customTag, setCustomTag] = useState('');
  const [paidAt, setPaidAt] = useState(istToday());
  const [note, setNote] = useState('');
  const [extendMode, setExtendMode] = useState(arrears ? 'none' : 'from_end');
  const [renewUntil, setRenewUntil] = useState('');
  const renew = extendMode !== 'none';
  const freeExtension = tag === 'extension_without_fee';
  const [renewPlan, setRenewPlan] = useState(student?.plan || 'monthly');
  const [useRestartDate, setUseRestartDate] = useState(student?.status === 'paused');
  const [restartDate, setRestartDate] = useState(toDateInput(new Date()));
  const [saving, setSaving] = useState(false);
  const idemRef = useRef('');
  const mintKey = () => { idemRef.current = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`; };
  if (!idemRef.current) mintKey();
  useEffect(() => { mintKey(); }, [amount, method, forMonth, tag, paidAt, extendMode, renewUntil, renewPlan, restartDate, discountCode]);

  async function applyCoupon() {
    if (!discountCode.trim()) return;
    setValidatingDiscount(true);
    try {
      const res = await DiscountsAPI.validate({
        code: discountCode.trim(),
        amount: Number(originalAmount),
      });
      setAppliedDiscount(res);
      setAmount(res.finalAmount);
      toast.success(`Coupon ${res.code} applied! Saved ${money(res.discountAmount)}`);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Invalid coupon');
      setAppliedDiscount(null);
      setAmount(originalAmount);
    } finally {
      setValidatingDiscount(false);
    }
  }

  function removeCoupon() {
    setAppliedDiscount(null);
    setDiscountCode('');
    setAmount(originalAmount);
  }

  const curExpiryStr = student?.subscriptionEnd ? toDateInput(student.subscriptionEnd) : '';
  const previewEndDate = useMemo(() => {
    if (!student) return null;
    const plan = renewPlan || student.plan || 'monthly';
    const months = PLAN_MONTHS[plan] || 1;

    if (extendMode === 'none') {
      return student.subscriptionEnd ? new Date(student.subscriptionEnd) : null;
    }
    if (useRestartDate && restartDate) {
      const r = new Date(`${restartDate}T12:00:00Z`);
      return addMonths(r, months, r.getUTCDate());
    }
    if (extendMode === 'till_date') {
      return renewUntil ? new Date(`${renewUntil}T12:00:00Z`) : null;
    }
    // Mirrors server: from_end = current expiry + duration (today +
    // duration if expired); from_today = today + duration.
    const baseStr = extendMode === 'from_today' || !curExpiryStr || curExpiryStr < istToday()
      ? istToday()
      : curExpiryStr;
    const base = new Date(`${baseStr}T12:00:00Z`);
    return addMonths(base, months, base.getUTCDate());
  }, [student, renewPlan, useRestartDate, restartDate, extendMode, renewUntil, curExpiryStr]);

  async function submit() {
    if (!paidAt || paidAt > istToday()) {
      toast.error('Payment date cannot be in the future');
      return;
    }
    if (extendMode === 'till_date' && !useRestartDate) {
      const floor = curExpiryStr >= istToday() ? curExpiryStr : istToday();
      if (!renewUntil) { toast.error('Pick the date membership should be valid till'); return; }
      if (renewUntil <= floor) { toast.error('Renewed-till date must be after the current expiry'); return; }
    }
    if (tag === 'other' && customTag.trim().length > 40) {
      toast.error('Custom tag must be 40 characters or less');
      return;
    }
    if (!freeExtension && (amount === '' || Number(amount) <= 0)) {
      toast.error('Enter an amount greater than 0');
      return;
    }
    if (freeExtension && !forMonth) {
      toast.error('Pick the fee month being waived');
      return;
    }
    setSaving(true);
    try {
      await PaymentsAPI.create({
        student: student._id,
        amount: freeExtension ? 0 : Number(amount),
        method: freeExtension ? '' : method,
        forMonth,
        tag,
        customTag: tag === 'other' ? customTag.trim() || undefined : undefined,
        paidAt,
        note: note.trim() || undefined,
        renew,
        extendMode: useRestartDate ? undefined : extendMode,
        renewUntil: !useRestartDate && extendMode === 'till_date' ? renewUntil : undefined,
        renewPlan: renew ? renewPlan : undefined,
        restartDate: renew && useRestartDate && restartDate ? restartDate : undefined,
        discountCode: !freeExtension && appliedDiscount ? appliedDiscount.code : undefined,
        discountAmount: !freeExtension && appliedDiscount ? appliedDiscount.discountAmount : 0,
        originalAmount: freeExtension ? 0 : Number(originalAmount),
        idempotencyKey: idemRef.current,
      });
      toast.success(freeExtension
        ? 'Extension without fee recorded — ₹0, dues waived for that fee month'
        : renew ? 'Payment recorded & subscription renewed' : 'Payment recorded');
      onSaved?.();
      onClose?.();
    } catch (e) {
      toast.error(e.message || 'Could not record payment');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`Record payment — ${student?.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" icon={IndianRupee} onClick={submit} disabled={saving}>
            {saving ? 'Saving…' : freeExtension ? 'Save extension without fee (₹0)' : `Save payment (${money(amount)})`}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Original Amount" hint={`Standard fee is ${money(student?.monthlyFee)}`}>
          <input
            type="number"
            className="input"
            value={freeExtension ? 0 : originalAmount}
            disabled={freeExtension}
            min={0}
            onChange={(e) => {
              setOriginalAmount(e.target.value);
              if (!appliedDiscount) setAmount(e.target.value);
            }}
          />
        </Field>

        <Field label="Discount Code / Coupon" hint="Optional promotional code">
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="input"
              style={{ textTransform: 'uppercase' }}
              placeholder="e.g. FESTIVE20"
              value={discountCode}
              disabled={freeExtension || Boolean(appliedDiscount)}
              onChange={(e) => setDiscountCode(e.target.value.toUpperCase())}
            />
            {appliedDiscount ? (
              <Button variant="subtle" size="sm" onClick={removeCoupon}>
                Remove
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={applyCoupon}
                disabled={validatingDiscount || !discountCode.trim()}
              >
                {validatingDiscount ? '...' : 'Apply'}
              </Button>
            )}
          </div>
          {appliedDiscount && (
            <div style={{ fontSize: 12, color: '#34d399', marginTop: 4 }}>
              ✓ Code {appliedDiscount.code} applied (-{money(appliedDiscount.discountAmount)})
            </div>
          )}
        </Field>

        <Field label="Net Payable Amount">
          <input
            type="number"
            className="input"
            style={{ fontWeight: 'bold', color: '#6d7cff' }}
            value={freeExtension ? 0 : amount}
            disabled={freeExtension}
            min={0}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Method" hint={freeExtension ? 'No payment method — no money collected' : undefined}>
          <select className="select" value={freeExtension ? '' : method} disabled={freeExtension}
            onChange={(e) => setMethod(e.target.value)}>
            {freeExtension && <option value="">None</option>}
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Fee for month">
          <select className="select" value={forMonth} onChange={(e) => setForMonth(e.target.value)}>
            {feeMonthOptions().map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Paid on">
          <input
            type="date"
            className="input"
            value={paidAt}
            max={istToday()}
            onChange={(e) => setPaidAt(e.target.value)}
          />
        </Field>
        <Field label="Note (optional)" className="full">
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Paid via UPI / Guardian / Cash counter"
          />
        </Field>
      </div>

      <Field label="Fee tag" style={{ marginTop: 4 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {PAYMENT_TAGS.map((t) => (
            <button key={t.value} type="button" aria-pressed={tag === t.value}
              className={`btn btn-sm ${tag === t.value ? 'btn-primary' : 'btn-subtle'}`}
              style={tag === t.value ? undefined : { borderColor: `${t.color}66`, color: t.color }}
              onClick={() => {
                setTag(t.value);
                if (t.value === 'extension_without_fee') {
                  setAmount(0); setOriginalAmount(0);
                  setAppliedDiscount(null); setDiscountCode('');
                } else if (tag === 'extension_without_fee' && Number(amount) === 0) {
                  setAmount(student?.monthlyFee ?? 0);
                  setOriginalAmount(student?.monthlyFee ?? 0);
                }
              }}>
              {t.label}
            </button>
          ))}
        </div>
        {freeExtension && (
          <div style={{ marginTop: 10, fontSize: 13, color: 'var(--muted)' }}>
            Amount is ₹0. The fee month selected above is waived in full, so this
            member will not appear in dues pending for that cycle.
          </div>
        )}
        {tag === 'other' && (
          <input className="input" style={{ marginTop: 10 }} maxLength={40}
            placeholder="Custom tag (e.g. PT session, Locker fee)"
            value={customTag} onChange={(e) => setCustomTag(e.target.value)} />
        )}
      </Field>

      <Field label={`Extend ${labels.subscriptionLabel.toLowerCase()}`} style={{ marginTop: 4 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
          {[
            ['from_end', 'From end date (recommended)'],
            ['from_today', 'From today'],
            ['till_date', 'Till date'],
            ['none', 'No extend'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`btn ${extendMode === value ? 'btn-primary' : 'btn-subtle'}`}
              style={{ justifyContent: 'center' }}
              onClick={() => {
                setExtendMode(value);
                if (value === 'till_date' && !renewUntil && previewEndDate) {
                  setRenewUntil(toDateInput(previewEndDate));
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>

      {extendMode === 'till_date' && !useRestartDate && (
        <Field label="Renewed till (membership valid till)" style={{ marginTop: 10 }}>
          <input
            type="date"
            className="input"
            value={renewUntil}
            onChange={(e) => setRenewUntil(e.target.value)}
          />
        </Field>
      )}

      {!renew && (
        <div style={{ marginTop: 12, fontSize: 13, color: 'var(--muted)', padding: '8px 12px' }}>
          Current expiry <strong>{formatDate(student?.subscriptionEnd)}</strong>
          {' → '}New expiry <strong>{formatDate(student?.subscriptionEnd)}</strong> (unchanged)
        </div>
      )}

      {renew && (
        <>
          <Field label="Renew for" className="mt-0" style={{ marginTop: 14 }}>
            <select className="select" value={renewPlan} onChange={(e) => setRenewPlan(e.target.value)}>
              {PLAN_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label} ({p.months} mo)
                </option>
              ))}
            </select>
          </Field>

          <label className={`check ${useRestartDate ? 'on' : ''}`} style={{ marginTop: 10 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="checkbox"
                checked={useRestartDate}
                onChange={(e) => setUseRestartDate(e.target.checked)}
                style={{ accentColor: '#6d7cff' }}
              />
              Renew from a new restart date (e.g. after a month leave / break)
            </span>
          </label>

          {useRestartDate && (
            <Field label="Restart date" hint="Sets the new joining / starting date and anchors renewal to this day" style={{ marginTop: 10 }}>
              <input
                type="date"
                className="input"
                value={restartDate}
                onChange={(e) => setRestartDate(e.target.value)}
              />
            </Field>
          )}

          {previewEndDate && (
            <div style={{ marginTop: 12, fontSize: 13, color: '#34d399', background: 'rgba(52,211,153,0.13)', padding: '8px 12px', borderRadius: 'var(--radius-sm)' }}>
              Current expiry <strong>{formatDate(student?.subscriptionEnd)}</strong>
              {' → '}New expiry <strong>{formatDate(previewEndDate)}</strong>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
