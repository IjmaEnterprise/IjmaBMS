import { useEffect, useState } from 'react';

const toEnglishDigits = (str: string) =>
  str.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

/** Safely evaluate basic arithmetic (+, -, *, /, parentheses) without eval(). */
export function evalMathExpr(raw: string): number | null {
  const cleaned = toEnglishDigits(raw).replace(/\s+/g, '');
  if (!cleaned || !/^[0-9+\-*/().]+$/.test(cleaned)) return null;

  // If it's already a plain number, return it directly
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  let pos = 0;
  const parseExpr = (): number => {
    let left = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/')) {
      const op = cleaned[pos++];
      const right = parseFactor();
      if (op === '/' && right === 0) throw new Error('Division by zero');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  };

  const parseFactor = (): number => {
    if (cleaned[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (cleaned[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (cleaned[pos] !== ')') throw new Error('Mismatched parentheses');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
    if (start === pos) throw new Error('Unexpected token');
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number');
    return num;
  };

  try {
    const result = parseExpr();
    if (pos !== cleaned.length || !Number.isFinite(result)) return null;
    return +result.toFixed(4);
  } catch {
    return null;
  }
}

interface NumInputProps {
  value: number | string;
  onChange: (val: number) => void;
  className?: string;
  placeholder?: string;
  min?: number;
  disabled?: boolean;
}

export default function NumInput({
  value,
  onChange,
  className = '',
  placeholder,
  min,
  disabled,
}: NumInputProps) {
  const [text, setText] = useState(String(value ?? ''));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value ?? ''));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const trimmed = toEnglishDigits(raw).trim();
    if (trimmed === '') {
      const fallback = min !== undefined ? min : 0;
      setText(String(fallback));
      onChange(fallback);
      return;
    }
    const evaluated = evalMathExpr(trimmed);
    if (evaluated !== null) {
      const finalVal = min !== undefined ? Math.max(min, evaluated) : evaluated;
      setText(String(finalVal));
      onChange(finalVal);
    } else {
      setText(String(value ?? ''));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      className={className}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const converted = toEnglishDigits(e.target.value);
        setText(converted);
        if (/^-?\d*(\.\d*)?$/.test(converted) && converted !== '' && converted !== '-' && !converted.endsWith('.')) {
          const n = Number(converted);
          if (Number.isFinite(n)) onChange(min !== undefined ? Math.max(min, n) : n);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit(text);
        }
      }}
    />
  );
}
