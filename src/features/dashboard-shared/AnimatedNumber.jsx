import { useEffect, useMemo, useRef, useState } from 'react';
import './AnimatedNumber.css';

// Animate *only the display*. No API payloads, numeric calculations, CSV or
// goal comparisons are changed. Preserves the displayed currency/percent units.
const NUMBER_PATTERN = /-?\d[\d.,]*/g;

export function parseAnimatedText(value) {
  if (value === null || value === undefined) return null;
  const text = String(value);
  const matches = [...text.matchAll(NUMBER_PATTERN)];
  if (!matches.length) return null;
  const match = matches[0];
  const token = match[0].replace(/[.,]$/, '');
  if (!token) return null;

  // Vietnamese price: 59.087.250; percent: 84,41; compact chart: 31,1K.
  let decimals = 0;
  let decimalSeparator = '';
  if (/,[0-9]{1,2}$/.test(token)) {
    decimals = token.split(',').at(-1).length;
    decimalSeparator = ',';
  } else if (/\.[0-9]{1,2}$/.test(token)) {
    decimals = token.split('.').at(-1).length;
    decimalSeparator = '.';
  }
  const numberValue = decimalSeparator
    ? Number(token.slice(0, token.lastIndexOf(decimalSeparator)).replace(/[.,]/g, '') + '.' + token.slice(token.lastIndexOf(decimalSeparator) + 1))
    : Number(token.replace(/[.,]/g, ''));
  if (!Number.isFinite(numberValue)) return null;
  const originalIndex = match.index ?? 0;
  const grouping = /\d[.,]\d{3}(?:[.,]|$)/.test(token);
  const thousandSeparator = token.includes('.') ? '.' : token.includes(',') ? ',' : '.';
  return {
    number: numberValue,
    text,
    prefix: text.slice(0, originalIndex),
    suffix: text.slice(originalIndex + token.length),
    decimals,
    decimalSeparator,
    grouping,
    thousandSeparator,
  };
}

export function formatAnimatedText(numberValue, descriptor) {
  if (!descriptor) return '';
  const { decimals, decimalSeparator, thousandSeparator, grouping, prefix, suffix } = descriptor;
  const safe = Number.isFinite(numberValue) ? numberValue : 0;
  const [integer, fraction] = Math.abs(safe).toFixed(decimals).split('.');
  const grouped = grouping ? integer.replace(/\B(?=(\d{3})+(?!\d))/g, thousandSeparator) : integer;
  const numberText = `${safe < 0 ? '-' : ''}${grouped}${decimals ? decimalSeparator + fraction : ''}`;
  return prefix + numberText + suffix;
}

export function useRevealOnView(resetKey = '') {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    setVisible(false);
    if (!node) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '40px 0px', threshold: 0.04 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [resetKey]);
  return [ref, visible];
}

export function useCountUpNumber(target, { duration = 1250, active = true } = {}) {
  const [display, setDisplay] = useState(0);
  const currentRef = useRef(0);
  const initializedRef = useRef(false);
  useEffect(() => {
    if (!active || !Number.isFinite(target)) return undefined;
    const safeTarget = target;
    const initial = initializedRef.current ? currentRef.current : 0;
    initializedRef.current = true;
    const reduced = typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || initial === safeTarget || typeof requestAnimationFrame !== 'function') {
      currentRef.current = safeTarget;
      setDisplay(safeTarget);
      return undefined;
    }
    let frame;
    let start;
    let lastPaint = -Infinity;
    const tick = (time) => {
      if (start === undefined) start = time;
      const t = Math.min(1, (time - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const next = initial + (safeTarget - initial) * eased;
      if (t >= 1 || time - lastPaint >= 30) {
        lastPaint = time;
        currentRef.current = next;
        setDisplay(next);
      }
      if (t < 1) frame = requestAnimationFrame(tick);
      else {
        currentRef.current = safeTarget;
        setDisplay(safeTarget);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, active]);
  return display;
}

export default function AnimatedNumber({ value, duration = 1250, className = '' }) {
  const descriptor = useMemo(() => parseAnimatedText(value), [value]);
  const [elementRef, visible] = useRevealOnView();
  const display = useCountUpNumber(descriptor?.number ?? NaN, { duration, active: visible });
  // Always mount the visibility ref, including while data is loading ('—').
  // Otherwise the observer never starts when the first valid number arrives.
  if (!descriptor) return <span ref={elementRef} className={className}>{value ?? '—'}</span>;
  // Actual value is still used for screen readers, and for business calculations.
  return <span ref={elementRef} className={`sd-animated-number ${className}`.trim()} aria-label={descriptor.text}>
    <span aria-hidden="true">{formatAnimatedText(display, descriptor)}</span>
  </span>;
}

export function AnimatedProgressFill({ value, color, className = 'sd-progress-fill' }) {
  const percent = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const display = useCountUpNumber(percent, { duration: 1350, active: true });
  return <div className={className} style={{ width: `${display}%`, background: color }} />;
}
